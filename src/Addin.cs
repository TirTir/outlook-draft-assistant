using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using System.Net.Http;
using System.Text;
using System.Web.Script.Serialization;

namespace DraftAssistant {
    [ComVisible(true), Guid("B65AD801-ABAF-11D0-BB8B-00A0C90F2744"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    public interface IExtension {
        [DispId(1)] void OnConnection([MarshalAs(UnmanagedType.IDispatch)] object application, int mode,
            [MarshalAs(UnmanagedType.IDispatch)] object addin,
            [MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(2)] void OnDisconnection(int mode, [MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(3)] void OnAddInsUpdate([MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(4)] void OnStartupComplete([MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
        [DispId(5)] void OnBeginShutdown([MarshalAs(UnmanagedType.SafeArray, SafeArraySubType=VarEnum.VT_VARIANT)] ref Array custom);
    }
    [ComVisible(true), Guid("000C0396-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    public interface IRibbon {
        [DispId(1)] string GetCustomUI(string ribbonID);
    }
    [ComVisible(true), Guid("0BA42E7A-2817-455F-8EC5-782DA5B444B3"), ProgId("DraftAssistant.Connect"),
     ClassInterface(ClassInterfaceType.AutoDispatch)]
    public class Connect : IExtension, IRibbon {
        public void OnConnection(object application, int mode, object addin, ref Array custom) {}
        public void OnDisconnection(int mode, ref Array custom) {}
        public void OnAddInsUpdate(ref Array custom) {}
        public void OnStartupComplete(ref Array custom) {}
        public void OnBeginShutdown(ref Array custom) {}
        public string GetCustomUI(string ribbonID) {
            if (ribbonID != "Microsoft.Outlook.Mail.Compose") return null;
            return @"<customUI xmlns='http://schemas.microsoft.com/office/2009/07/customui'>
              <ribbon><tabs><tab idMso='TabNewMailMessage'><group id='DraftTools' label='메일 도우미'>
              <button id='DraftPolish' size='large' imageMso='Spelling' label='AI 다듬기' onAction='Polish'/>
              </group></tab></tabs></ribbon></customUI>";
        }
        private static void CheckRange(dynamic r) {
            if (r.StoryType != 1 || r.Tables.Count > 0 || r.InlineShapes.Count > 0 ||
                r.Fields.Count > 0 || r.Hyperlinks.Count > 0 || r.ContentControls.Count > 0 ||
                r.Document.TrackRevisions || r.Font.Bold == 9999999 || r.Font.Italic == 9999999)
                throw new Exception("표, 이미지, 링크, 혼합 서식 등을 제외하고 일반 텍스트만 선택해 주세요.");
        }
        public void Polish(object control) {
            try {
                dynamic inspector = ((dynamic)control).Context;
                if (inspector.CurrentItem.Sent) return;
                dynamic doc = inspector.WordEditor;
                dynamic range = doc.Windows[1].Selection.Range.Duplicate;
                string original = ((string)range.Text ?? "").TrimEnd('\r');
                if (String.IsNullOrWhiteSpace(original) || original.Length > 8000)
                    throw new Exception("작성창에서 다듬을 문장만 선택하세요. 최대 8,000자입니다.");
                range.End = range.Start + original.Length;
                CheckRange(range);
                using (var review = new Review(original)) {
                    if (review.ShowDialog() != DialogResult.OK) return;
                    CheckRange(range);
                    string clean = Rules.Validate(original, review.Result, (string)range.Text);
                    string[] before = original.Split('\r'), after = clean.Split('\r');
                    int end = range.End;
                    dynamic undo = doc.Application.UndoRecord;
                    undo.StartCustomRecord("메일 다듬기");
                    try {
                        for (int i = before.Length-1; i >= 0; i--) {
                            int start = end - before[i].Length;
                            if (before[i] != after[i]) doc.Range(start,end).Text = after[i];
                            end = start - 1;
                        }
                    } finally { undo.EndCustomRecord(); }
                }
            } catch (Exception e) { MessageBox.Show(e.Message, "메일 도우미"); }
        }
    }
    internal class Review : Form {
        private readonly TextBox edit;
        public string Result { get { return edit.Text; } }
        private static TextBox Box(string text, bool readOnly) {
            return new TextBox { Text=text, Multiline=true, ReadOnly=readOnly, Dock=DockStyle.Fill, ScrollBars=ScrollBars.Vertical };
        }
        public Review(string original) {
            Text="메일 다듬기  ·  선택 영역만 적용";
            Width=720; Height=610; MinimumSize=new System.Drawing.Size(470,420);
            StartPosition=FormStartPosition.CenterScreen;
            var grid = new TableLayoutPanel { Dock=DockStyle.Fill, Padding=new Padding(12), ColumnCount=1, RowCount=7 };
            Controls.Add(grid);
            foreach (int n in new int[]{0,40,0,60,0,0,0})
                grid.RowStyles.Add(n==0 ? new RowStyle(SizeType.AutoSize) : new RowStyle(SizeType.Percent,n));
            string shown = original.Replace("\r","\r\n");
            grid.Controls.Add(new Label {Text="원문",AutoSize=true});
            grid.Controls.Add(Box(shown,true));
            grid.Controls.Add(new Label {Text="수정본  ·  직접 편집 가능",AutoSize=true});
            edit=Box(shown,false);
            grid.Controls.Add(edit);
            grid.Controls.Add(new Label {Text="추가 요청  ·  다시 생성할 때도 원문을 사용합니다",AutoSize=true});
            var note = new TextBox {Dock=DockStyle.Fill};
            note.AccessibleName="추가 요청";
            grid.Controls.Add(note);
            var bar=new FlowLayoutPanel {AutoSize=true,Dock=DockStyle.Fill};
            grid.Controls.Add(bar);
            var run=new Button {Text="로컬 AI 다듬기",AutoSize=true};
            var apply=new Button {Text="본문 적용",AutoSize=true,DialogResult=DialogResult.OK};
            var cancel=new Button {Text="취소",DialogResult=DialogResult.Cancel};
            bar.Controls.AddRange(new Control[]{run,apply,cancel});
            CancelButton=cancel;
            run.Click += async delegate {
                run.Enabled=apply.Enabled=edit.Enabled=note.Enabled=false;
                run.Text="처리 중…";
                try {
                    var json=new JavaScriptSerializer();
                    string body=json.Serialize(new { model=Environment.GetEnvironmentVariable("DRAFT_MODEL") ?? "qwen2.5:7b",
                        prompt=Rules.Prompt(original,note.Text), stream=false, options=new { num_ctx=16384 } });
                    using (var client=new HttpClient(new HttpClientHandler {UseProxy=false, AllowAutoRedirect=false})) {
                        client.Timeout=TimeSpan.FromSeconds(120);
                        using (var response=await client.PostAsync("http://127.0.0.1:11434/api/generate",
                            new StringContent(body,Encoding.UTF8,"application/json"))) {
                            response.EnsureSuccessStatusCode();
                            var data=json.Deserialize<ModelResult>(await response.Content.ReadAsStringAsync());
                            if (IsDisposed) return;
                            if (data != null && data.done_reason == "length")
                                MessageBox.Show("AI 응답이 길이 제한으로 잘려 반영하지 않았습니다. 더 짧게 나누어 선택해 주세요.", "메일 도우미");
                            else if (data != null && !String.IsNullOrWhiteSpace(data.response))
                                edit.Text=Rules.Normalize(data.response).Replace("\r","\r\n");
                        }
                    }
                } catch (Exception e) {
                    if (!IsDisposed) MessageBox.Show("Ollama 실행 상태와 모델을 확인하세요.\n"+e.Message);
                } finally {
                    if (!IsDisposed) {
                        run.Enabled=apply.Enabled=edit.Enabled=note.Enabled=true;
                        run.Text="다시 생성";
                    }
                }
            };
        }
        public class ModelResult { public string response {get;set;} public string done_reason {get;set;} }
    }
}
