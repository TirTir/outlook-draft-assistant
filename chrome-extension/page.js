// 메일 작성창(프레임)에 주입된다. 선택 영역을 기억했다가 그 부분만 바꾼다.
(() => {
  if (globalThis.__draftAssistant) return;
  const MAX = 8000;
  let saved = null;

  const isBlock = el => !/^(inline|contents|none)/.test(getComputedStyle(el).display);

  // 선택 영역을 화면상의 줄 단위로 나눈다. 글자마다 실제 위치를 함께 기억한다.
  function readLines(range) {
    const lines = [];
    if (range.collapsed) return lines;
    let cur = null;
    const open = () => { if (!cur) lines.push(cur = []); };
    const visit = node => {
      if (!range.intersectsNode(node)) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const s = node === range.startContainer ? range.startOffset : 0;
        const e = node === range.endContainer ? range.endOffset : node.length;
        const pre = /^(pre|break)/.test(getComputedStyle(node.parentElement).whiteSpace);
        const part = node.data.slice(s, e);
        if (!part || (!pre && /^\s*$/.test(part) && /\n/.test(part))) return;
        for (let i = s; i < e; i++) {
          let ch = node.data[i];
          if (/[\u200b\ufeff]/.test(ch)) continue;
          if (pre && ch === '\n') { open(); cur = null; continue; }
          if (/[\s\u00a0]/.test(ch)) ch = ' ';
          open();
          cur.push({ node, i, ch });
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.matches('table,img,a[href],video,iframe,object,svg,canvas,hr,input,select,textarea,button'))
        throw new Error('표, 이미지, 링크를 제외하고 일반 텍스트만 선택해 주세요.');
      if (node.tagName === 'BR') { open(); cur = null; return; }
      const block = isBlock(node);
      if (block) cur = null;
      node.childNodes.forEach(visit);
      if (block) cur = null;
    };
    const root = range.commonAncestorContainer;
    if (root.nodeType === Node.TEXT_NODE) visit(root); else root.childNodes.forEach(visit);
    return lines;
  }
  const toText = lines => lines.map(l => l.map(c => c.ch).join('')).join('\n');

  function read(state) {
    if (state.field) return state.field.value.slice(state.start, state.end);
    return toText(state.lines = readLines(state.range));
  }

  function capture(token) {
    saved = null;
    const focused = document.hasFocus() && document.activeElement?.tagName !== 'IFRAME';
    try {
      const el = document.activeElement;
      let state;
      if (el && el.tagName === 'TEXTAREA' && !el.readOnly) {
        state = { field: el, start: el.selectionStart, end: el.selectionEnd };
      } else {
        const sel = getSelection();
        if (!sel || !sel.rangeCount) return null;
        const range = sel.getRangeAt(0).cloneRange();
        const root = range.commonAncestorContainer;
        const host = root.nodeType === Node.ELEMENT_NODE ? root : root.parentElement;
        if (!host) return null;
        if (!host.isContentEditable && document.designMode !== 'on')
          return range.collapsed ? null : { error: '읽기 화면이 아니라 메일 작성창 안의 문장을 선택해 주세요.', focused };
        if (host.closest('a[href]')) throw new Error('링크를 제외하고 일반 텍스트만 선택해 주세요.');
        state = { range };
      }
      const text = read(state);
      // 빈 문자열은 커서 위치에 새로 쓰는 경우다.
      if (text && !text.trim()) return { error: '다듬을 문장을 선택해 주세요.', focused };
      if (text.length > MAX) return { error: '한 번에 최대 8,000자까지 선택할 수 있습니다.', focused };
      saved = { ...state, token, text };
      return { ok: true, text, focused };
    } catch (e) { return { error: e.message, focused }; }
  }

  // execCommand를 써야 편집기의 실행 취소(Ctrl+Z)와 변경 감지가 그대로 동작한다.
  function insert(text) {
    const done = text ? document.execCommand('insertText', false, text) : document.execCommand('delete');
    if (!done) throw new Error('이 편집기에 적용하지 못했습니다. 복사 버튼을 사용해 주세요.');
  }

  // 새 초안은 줄 수가 달라지므로 선택 영역(또는 커서 위치) 전체를 바꿔 넣는다.
  function writeLines(lines) {
    if (lines[0] || !saved.range.collapsed) insert(lines[0]);
    for (const line of lines.slice(1)) {
      if (!document.execCommand('insertParagraph')) throw new Error('이 편집기에 적용하지 못했습니다. 복사 버튼을 사용해 주세요.');
      if (line) insert(line);
    }
  }

  function apply(token, proposal, mode) {
    try {
      const gone = !saved || saved.token !== token ||
        !(saved.field || saved.range.commonAncestorContainer).isConnected;
      if (gone || read(saved) !== saved.text)
        throw new Error('원문이 변경되었습니다. 문장을 다시 선택해 주세요.');
      const after = proposal.split('\n');
      if (mode !== 'write' && after.length !== saved.text.split('\n').length) throw new Error('원문과 줄 수가 다릅니다.');
      if (saved.field) {
        saved.field.focus();
        saved.field.setSelectionRange(saved.start, saved.end);
        insert(proposal);
      } else {
        const { lines } = saved;
        const root = saved.range.commonAncestorContainer;
        const el = root.nodeType === Node.ELEMENT_NODE ? root : root.parentElement;
        let host = el;
        while (host.parentElement?.isContentEditable) host = host.parentElement;
        window.focus(); host.focus({ preventScroll: true });
        const sel = getSelection();
        if (mode === 'write') {
          sel.removeAllRanges(); sel.addRange(saved.range.cloneRange());
          writeLines(after);
          saved = null;
          return { ok: true };
        }
        // 뒤에서부터, 줄마다 실제로 달라진 부분만 바꿔 서식 손실을 줄인다.
        for (let n = lines.length - 1; n >= 0; n--) {
          const old = lines[n], neu = after[n], before = old.map(c => c.ch).join('');
          if (before === neu) continue;
          let a = 0, z = 0;
          while (a < old.length && a < neu.length && before[a] === neu[a]) a++;
          while (z < old.length - a && z < neu.length - a &&
                 before[before.length - 1 - z] === neu[neu.length - 1 - z]) z++;
          // 바꿀 글자가 없는 순수 삽입은 옆 글자 하나를 포함해 위치를 확정한다.
          if (a + z === old.length) { if (a) a--; else z--; }
          const from = old[a], to = old[old.length - z - 1];
          const r = document.createRange();
          r.setStart(from.node, from.i); r.setEnd(to.node, to.i + 1);
          sel.removeAllRanges(); sel.addRange(r);
          insert(neu.slice(a, neu.length - z));
        }
      }
      saved = null;
      return { ok: true };
    } catch (e) { return { error: e.message }; }
  }

  globalThis.__draftAssistant = { capture, apply };
})();
