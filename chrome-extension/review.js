const OLLAMA = 'http://127.0.0.1:11434';
const $ = id => document.getElementById(id);
const NOTION = 'https://api.notion.com/v1/';
let session, running = null, picked = [];
const mode = () => document.querySelector('[name=mode]:checked').value;

const say = text => { $('message').textContent = text; };
function refresh() {
  const bad = Rules.problem(session.original, $('edit').value, mode());
  $('hint').textContent = !running && mode() === 'write' && !$('edit').value ? '' : running ? '생성 중입니다. 첫 실행은 모델을 불러오느라 오래 걸릴 수 있습니다.' : bad;
  $('apply').disabled = !!running || !!bad || $('edit').value === session.original;
  $('copy').disabled = !!running;
  $('edit').readOnly = $('note').disabled = $('model').disabled = !!running;
  $('run').disabled = !running && !$('model').value;
  $('search').disabled = !!running;
  document.querySelectorAll('[name=mode], #picked button, #results button').forEach(el => {
    el.disabled = !!running || (el.value === 'polish' && el.name === 'mode' && !session.original);
  });
}

function explain(e) {
  if (e.status === 403) return 'Ollama가 이 확장의 접속을 허용하지 않았습니다.\nPowerShell에서 아래를 실행하고, 작업 표시줄 트레이의 Ollama를 종료한 뒤 다시 켜세요.\n\n' +
    `[Environment]::SetEnvironmentVariable('OLLAMA_ORIGINS','${location.origin}','User')`;
  if (e instanceof TypeError) return 'Ollama에 연결하지 못했습니다. Ollama가 실행 중인지 확인해 주세요.';
  return e.message;
}
async function ask(path, init) {
  const res = await fetch(OLLAMA + path, { ...init, redirect: 'error', credentials: 'omit' });
  if (res.ok) return res;
  const info = await res.json().catch(() => ({}));
  throw Object.assign(new Error('Ollama 오류: ' + (info.error || res.status)), { status: res.status });
}

async function notion(path, body) {
  const { notionToken } = await chrome.storage.local.get('notionToken');
  if (!notionToken) throw new Error('먼저 노션 설정에서 토큰을 저장해 주세요.');
  let res;
  try {
    res = await fetch(NOTION + path, {
      method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), redirect: 'error', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + notionToken, 'Notion-Version': '2026-12-01', 'Content-Type': 'application/json' }
    });
  } catch { throw new Error('노션에 연결하지 못했습니다. 인터넷 연결이나 회사 방화벽을 확인해 주세요.'); }
  if (res.ok) return res.json();
  if (res.status === 401) throw new Error('노션 토큰이 올바르지 않습니다. 노션 설정에서 다시 저장해 주세요.');
  if (res.status === 403 || res.status === 404) throw new Error('이 페이지를 읽을 권한이 없습니다. 노션에서 페이지에 연결을 추가해 주세요.');
  if (res.status === 429) throw new Error('노션 요청이 많아 잠시 제한되었습니다. 잠시 뒤 다시 시도해 주세요.');
  throw new Error('노션 오류: ' + res.status);
}
const titleOf = page => (Object.values(page.properties || {}).find(p => p.type === 'title')?.title || [])
  .map(t => t.plain_text).join('') || '제목 없음';

async function searchNotion() {
  $('search').disabled = true; say('');
  try {
    const query = $('query').value.trim();
    const { results } = await notion('search', {
      ...(query ? { query } : { sort: { timestamp: 'last_edited_time', direction: 'descending' } }),
      filter: { property: 'object', value: 'page' }, page_size: 10
    });
    $('results').replaceChildren(...results.map(page => {
      const li = document.createElement('li'), b = document.createElement('button');
      b.textContent = titleOf(page); b.onclick = () => pick(page, b); li.append(b);
      return li;
    }));
    if (!results.length) say('찾은 페이지가 없습니다. 제목을 바꿔 검색하거나 노션에서 페이지에 연결을 추가했는지 확인해 주세요.');
  } catch (e) { say(e.message); }
  $('search').disabled = false;
}

async function pick(page, button) {
  if (picked.some(p => p.id === page.id)) return;
  if (picked.length >= 3) return say('참고 페이지는 최대 3개까지 고를 수 있습니다.');
  button.disabled = true; say('페이지를 읽는 중입니다.');
  try {
    if (!/^[0-9a-f-]{32,36}$/i.test(page.id)) throw new Error('페이지 주소가 올바르지 않습니다.');
    const doc = await notion(`pages/${page.id}/markdown`);
    const text = Rules.plain(doc.markdown || '');
    if (!text) throw new Error('글 내용이 없는 페이지입니다.');
    if (picked.length < 3 && !picked.some(p => p.id === page.id)) picked.push({ id: page.id, title: titleOf(page), text, partial: doc.truncated });
    say(''); showPicked();
  } catch (e) { say(e.message); }
  button.disabled = !!running;
}
function showPicked() {
  const fitted = Rules.fit(picked, Rules.REF_MAX);
  $('picked').replaceChildren(...picked.map((p, i) => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.textContent = `${p.title} · ${fitted[i].text.length.toLocaleString()}자${fitted[i].cut || p.partial ? ' (일부만)' : ''} ✕`;
    b.title = '누르면 제외합니다'; b.onclick = () => { picked.splice(i, 1); showPicked(); }; li.append(b);
    return li;
  }));
}

function setMode() {
  const write = mode() === 'write';
  document.body.classList.toggle('write', write);
  $('refs').hidden = !write;
  $('original').hidden = $('originalLabel').hidden = !session.original;
  $('originalLabel').textContent = write ? '메모 (본문 적용 시 이 부분이 초안으로 바뀝니다)' : '원문';
  $('editLabel').firstChild.textContent = write ? '초안 ' : '수정본 ';
  $('noteLabel').textContent = write ? '어떤 메일을 쓸까요?' : '추가 요청';
  $('note').placeholder = write ? '예: 점검 일정을 알리고 참석 여부를 묻는 메일' : '예: 더 짧게, 더 부드럽게';
  $('run').textContent = write ? '초안 쓰기' : '로컬 AI 다듬기';
  $('edit').value = write ? '' : session.original;
  say(''); refresh();
}

async function loadModels() {
  try {
    const { models = [] } = await (await ask('/api/tags')).json();
    // 클라우드 모델은 메일 내용을 외부로 보내므로 목록에서 제외한다.
    const local = models.filter(m => !m.remote_host && !m.remote_model && !/[:-]cloud$/.test(m.name)).map(m => m.name);
    const { model = 'qwen2.5:7b' } = await chrome.storage.local.get('model');
    $('model').replaceChildren(...local.map(n => new Option(n, n, false, n === model)));
    say(local.length ? '' : '설치된 로컬 모델이 없습니다. PowerShell에서 실행해 주세요.\n\nollama pull qwen2.5:7b');
  } catch (e) { say(explain(e)); }
}

async function generate() {
  if (running) return running.abort();
  if (!$('model').value) await loadModels();
  if (!$('model').value) return refresh();
  const write = mode() === 'write';
  if (write && !$('note').value.trim() && !session.original.trim()) return say('어떤 메일을 쓸지 적어 주세요.');
  const prompt = write ? Rules.writePrompt(session.original, $('note').value, Rules.fit(picked, Rules.REF_MAX))
    : Rules.prompt(session.original, $('note').value);
  const num_ctx = write ? Math.min(32768, Math.max(4096, Math.ceil(prompt.length * 1.5) + 2000))
    : Math.min(16384, Math.max(4096, session.original.length * 3));
  const before = $('edit').value;
  running = new AbortController();
  say(''); $('run').textContent = '중지'; $('edit').value = ''; refresh();
  let raw = '', buffer = '', done = false;
  const take = line => {
    if (!line.trim()) return;
    const part = JSON.parse(line);
    if (part.error) throw new Error('Ollama 오류: ' + part.error);
    raw += part.response || ''; done ||= part.done;
  };
  try {
    const res = await ask('/api/generate', {
      method: 'POST', signal: running.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: $('model').value, prompt, stream: true, options: { num_ctx } })
    });
    const decoder = new TextDecoder();
    for (const reader = res.body.getReader(); ;) {
      const chunk = await reader.read();
      buffer += decoder.decode(chunk.value, { stream: !chunk.done });
      const parts = buffer.split('\n');
      buffer = parts.pop();
      parts.forEach(take);
      $('edit').value = Rules.normalize(raw);
      if (chunk.done) break;
    }
    take(buffer);
    if (!done) throw new Error('AI 응답이 중간에 끊겼습니다. 다시 생성해 주세요.');
    const result = Rules.normalize(raw);
    if (!result) throw new Error('AI가 빈 응답을 보냈습니다. 다시 생성해 주세요.');
    $('edit').value = write ? result : Rules.align(session.original, result);
  } catch (e) {
    $('edit').value = before;
    if (e.name !== 'AbortError') say(explain(e));
  }
  running = null; $('run').textContent = '다시 생성'; refresh();
}

async function apply() {
  $('apply').disabled = true;
  try {
    const [r] = await chrome.scripting.executeScript({
      target: { tabId: session.tabId, documentIds: [session.documentId] },
      args: [session.token, $('edit').value, mode()],
      func: (t, p, m) => globalThis.__draftAssistant.apply(t, p, m)
    });
    if (r.result?.ok) return window.close();
    say(r.result?.error || '적용하지 못했습니다. 복사 버튼을 사용해 주세요.');
  } catch { say('메일 작성창을 찾을 수 없습니다. 창이 닫혔거나 새로 고쳐졌습니다. 복사 버튼을 사용해 주세요.'); }
}

(async () => {
  const id = new URLSearchParams(location.search).get('id') || '';
  session = (await chrome.storage.session.get(id))[id];
  await chrome.storage.session.remove(id);
  if (!session || session.error) return say(session?.error || '문장을 다시 선택한 뒤 실행해 주세요.');
  $('original').value = $('edit').value = session.original;
  $('main').hidden = false;
  $('edit').oninput = refresh;
  $('run').onclick = generate;
  $('apply').onclick = apply;
  $('cancel').onclick = () => window.close();
  $('copy').onclick = async () => { await navigator.clipboard.writeText($('edit').value); say('수정본을 복사했습니다.'); };
  $('model').onchange = () => chrome.storage.local.set({ model: $('model').value });
  $('note').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) generate(); };
  $('settings').onclick = () => chrome.runtime.openOptionsPage();
  $('search').onclick = searchNotion;
  $('query').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) searchNotion(); };
  document.querySelectorAll('[name=mode]').forEach(r => { r.onchange = setMode; });
  if (!session.original) document.querySelector('[value=write]').checked = true;
  setMode();
  await loadModels();
  refresh();
  $('run').disabled = false;
})();
