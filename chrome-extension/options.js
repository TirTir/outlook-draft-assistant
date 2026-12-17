const $ = id => document.getElementById(id);
const say = text => { $('message').textContent = text; };
async function show() {
  const { notionToken } = await chrome.storage.local.get('notionToken');
  say(notionToken ? `저장된 토큰이 있습니다. (끝 4자리 ${notionToken.slice(-4)})` : '저장된 토큰이 없습니다.');
}
$('form').onsubmit = async e => {
  e.preventDefault();
  const notionToken = $('token').value.trim();
  if (!/^[\w-]{20,}$/.test(notionToken)) return say('토큰 형식이 맞지 않습니다. 토큰 전체를 붙여 넣어 주세요.');
  await chrome.storage.local.set({ notionToken });
  $('token').value = '';
  show();
};
$('remove').onclick = async () => { await chrome.storage.local.remove('notionToken'); show(); };
show();
