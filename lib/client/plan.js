/* 기획서 글을 상세에서 보기 좋게 — 저장된 글은 그대로 두고 보여 줄 때만 (12-31)
   편집기 글은 줄바꿈(br)으로만 이어진 한 덩어리일 때가 많아서, 줄마다 문단으로 나눠야 간격이 고르게 잡힌다.
   글자는 하나도 빼거나 바꾸지 않는다. */
const BLOCK = new Set(['TABLE', 'HR', 'UL', 'OL', 'H2', 'H3', 'BLOCKQUOTE', 'IMG']);
const BOXED = new Set(['TABLE', 'HR', 'BLOCKQUOTE', 'IMG']); // 스스로 위아래 간격이 있는 것 — 옆의 빈 줄은 뺌

export function tidyPlan(root) {
  const out = []; // 요소, 빈 줄은 null
  let line = null;
  const flush = (br) => {
    if (line && line.textContent.trim()) out.push(line);
    else if (br) out.push(null);
    line = null;
  };
  const walk = (node, wrap) => {
    for (const n of [...node.childNodes]) {
      if (n.nodeType === 3) {
        if (!line) line = document.createElement('p');
        let to = line;
        for (const w of wrap) { const c = w.cloneNode(false); to.append(c); to = c; }
        to.append(n.nodeValue);
      } else if (n.nodeType !== 1) continue;
      else if (n.nodeName === 'BR') flush(true);
      else if (BLOCK.has(n.nodeName)) { flush(); out.push(n); }
      else if (n.nodeName === 'P') { flush(); walk(n, wrap); flush(); }
      else walk(n, [...wrap, n]);
    }
  };
  walk(root, []);
  flush();

  root.replaceChildren();
  let gap = false;
  for (const el of out) {
    if (!el) { gap = true; continue; }
    const prev = root.lastElementChild;
    if (gap && prev && !BOXED.has(prev.nodeName) && !BOXED.has(el.nodeName)) el.classList.add('gap');
    gap = false;
    if (el.nodeName === 'P') {
      const t = el.textContent.trim();
      const em = [...el.querySelectorAll('em')].map((x) => x.textContent).join('').trim();
      if (em === t && t.length <= 20) el.classList.add('d-label'); // '혜택 1'처럼 짧은 기울임 줄 = 작은 제목
      else if (/^[*※]/.test(t)) el.classList.add('d-note');
      else if (/^[-·•]\s/.test(t)) el.classList.add('d-dash');
    }
    if (el.nodeName === 'TABLE' && el.rows.length === 1 && el.rows[0].cells.length === 1) el.classList.add('d-box'); // 한 칸 표 = 자리 표시
    root.append(el);
  }
}
