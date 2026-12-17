const GROUPWARE = 'https://gw.telcoware.com/';

// 노션 토큰은 확장 자체 화면에서만 읽을 수 있고, 메일 페이지에 주입되는 코드는 읽을 수 없다.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.remove('apiKey'); // 이전 GPT 버전에서 저장한 키 정리
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: 'polish', title: '메일 도우미 (AI 다듬기·쓰기)', contexts: ['editable']
  }));
});
chrome.contextMenus.onClicked.addListener((info, tab) => start(tab, info.frameId));
chrome.action.onClicked.addListener(tab => start(tab));
chrome.commands.onCommand.addListener((name, tab) => { if (name === 'polish') start(tab); });

async function start(tab, frameId) {
  let session;
  try {
    if (!tab || !(tab.url || '').startsWith(GROUPWARE))
      throw new Error('그룹웨어 메일 작성창에서만 사용할 수 있습니다.');
    const target = frameId ? { tabId: tab.id, frameIds: [frameId] } : { tabId: tab.id, allFrames: true };
    await chrome.scripting.executeScript({ target, files: ['page.js'] });
    const token = crypto.randomUUID();
    const found = (await chrome.scripting.executeScript({
      target, args: [token], func: t => globalThis.__draftAssistant.capture(t)
    })).filter(r => r.result);
    const hit = found.find(r => r.result.ok && r.result.focused) || found.find(r => r.result.ok && r.result.text)
      || found.find(r => r.result.ok)
      || found.find(r => r.result.error);
    if (!hit) throw new Error('메일 본문을 클릭하거나 다듬을 문장을 선택한 뒤 실행해 주세요.');
    if (!hit.result.ok) throw new Error(hit.result.error);
    session = { tabId: tab.id, documentId: hit.documentId, token, original: hit.result.text };
  } catch (e) {
    session = { error: e.message };
  }
  // 원문은 디스크가 아닌 메모리(session)에만 잠깐 두고, 검토 창이 읽는 즉시 지운다.
  const id = crypto.randomUUID();
  await chrome.storage.session.set({ [id]: session });
  await chrome.windows.create({
    url: 'review.html?id=' + id, type: 'popup', width: 700, height: session.error ? 260 : 800
  });
}
