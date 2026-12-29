/* 내려받기 — 엑셀(요청 목록 · 진행 기록 · 산출물) / 워드(표지 + 요청서 한 건씩, 이미지 · 진행 기록 포함)
   rec = Map(요청 id → { rows, sum }) — lib/server/record.js loadRecords */
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import sharp from 'sharp';
import { fileIdsIn, teamsLabel } from '../shared/constants.js';
import { circled, markType, MARK_TYPES } from '../shared/marks.js';
import { fmtMeet, kstToday } from '../shared/dates.js';
import { stageOf, statusLabel, liveText, liveWord, draftOf, chList, assigneeOf } from '../shared/model.js';
import { formOf, heroLine, heroText, aimLabel, copyRows, stampText, typeText, itemName, itemFixed, itemQty, storesText, byStores, PAGE_URL } from '../shared/forms.js';
import { fmtSize } from '../shared/files.js';
import { store } from './storage/index.js';

/* 서버는 UTC 라서 수정·철회 시각은 한국 시간으로 */
const fmtDT = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
};

/* [제목, 너비, 값] — 앞쪽은 누가 · 언제(진행), 뒤쪽은 요청서 내용 */
const XCOLS = [
  ['요청번호', 16, ({ r }) => r.no || ''],
  ['상태', 8, ({ r, rv }) => statusLabel(stageOf(r, rv))],
  ['요청 팀', 14, ({ r }) => teamsLabel(r) || r.team || ''],
  ['요청자', 13, ({ r }) => r.name || ''],
  ['부서', 17, ({ r }) => r.dept || ''],
  ['프로젝트 이름', 36, ({ r }) => r.title || ''],
  ['담당자', 10, ({ r, rv }) => assigneeOf(r, rv)],
  ['요청일', 12, ({ s }) => s.request],
  ['담당 확인', 12, ({ s }) => s.ack],
  ['작업 시작', 12, ({ s }) => s.start],
  ['1차 시안', 13, ({ s }) => s.first],
  ['수정 요청', 10, ({ s }) => (s.revs ? `${s.revs}회` : '')],
  ['마지막 시안', 17, ({ s }) => s.last],
  ['요청자 확정', 12, ({ s }) => s.confirm],
  ['완료', 12, ({ s }) => s.done],
  ['시안 공유일', 12, ({ r, rv }) => draftOf(r, rv) || ''],
  ['라이브 날짜', 12, ({ r, rv }) => liveText(r, rv)],
  ['미팅 일시', 22, ({ rv }) => fmtMeet(rv.meeting || '')],
  ['요청 유형', 18, ({ r }) => typeText(r)],
  ['노출 채널', 24, ({ r }) => chList(r).join(', ')],
  [PAGE_URL.label, 32, ({ r }) => r.url || ''], // 12-10 개발 — 간단 요청 · 개발 요청서
  ['대표 상품', 30, ({ r }) => heroText(r.products, true)], // 예전 대표 상품 줄(12-07 ~ 12-09) — 지금은 기획안 '대표 상품' 칸(기획안 항목)
  ['산출물 요약', 32, ({ r }) => (r.items || []).map((x) => `${itemName(x)} ${itemFixed(x) ? '(전매장)' : itemQty(x)}`).join(', ')],
  ['목표 및 목적', 36, ({ r }) => r.goal || ''],
  ['타깃', 22, ({ r }) => r.target || ''],
  ['기획안 항목', 36, ({ r }) => r.copy || ''], // 12-09 기획안 고정 칸(메인 타이틀: … 한 줄씩) — 예전 '필수 문구 · 카피'
  ['기획안 내용', 60, ({ r }) => r.plan || ''],
  ['담당 메모', 30, ({ rv }) => rv.note || ''],
  ['자료 링크', 32, ({ r }) => r.files || ''],
  ['레퍼런스 설명', 32, ({ r }) => r.ref || ''],
  ['레퍼런스 이미지', 16, ({ r }) => { const n = (r.refImages || []).filter((x) => !r.heroImages?.includes(x)).length; return n ? `${n}장 (워드 파일에서 확인)` : ''; }],
  ['첨부 파일', 32, ({ r }) => (r.refFiles || []).map((f) => f.name).join(', ')],
  ['촉박 사유', 24, ({ r }) => r.urgent || ''],
  ['최종 수정', 14, ({ r }) => (r.editedAt ? fmtDT(r.editedAt) : '')],
  ['철회일', 14, ({ r }) => (r.withdrawnAt ? fmtDT(r.withdrawnAt) : '')],
];
const NO_SUM = { request: '', ack: '', start: '', first: '', revs: 0, last: '', confirm: '', done: '' };
const leftText = (n) => (n == null ? '' : n < 0 ? '지남' : n);

function sheet(wb, name, cols, rows, { wrap = [], freeze = 1 } = {}) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: freeze, ySplit: 1 }] });
  ws.addRow(cols.map(([t]) => t));
  for (const x of rows) ws.addRow(x);
  cols.forEach(([, w], i) => {
    const c = ws.getColumn(i + 1);
    c.width = w;
    c.alignment = { vertical: 'top', ...(wrap.includes(i) ? { wrapText: true } : {}) };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FB' } };
  return ws;
}

export async function buildXlsx(list, rec = new Map()) {
  const wb = new ExcelJS.Workbook();
  sheet(wb, '요청 목록', XCOLS, list.map(({ r, rv }) => XCOLS.map(([, , get]) => get({ r, rv, s: rec.get(r._id)?.sum || NO_SUM }))));
  sheet(wb, '진행 기록', [['요청번호', 16], ['프로젝트 이름', 34], ['날짜', 12], ['시각', 8], ['한 일', 26], ['누가', 14], ['소속', 17], ['내용', 64], ['라이브까지 영업일', 16]],
    list.flatMap(({ r }) => (rec.get(r._id)?.rows || []).map((x) => [r.no || '', r.title || '', x.day, x.time, x.what, x.who, x.dept, x.text, leftText(x.left)])), { wrap: [7] });
  sheet(wb, '산출물', [['요청번호', 16], ['프로젝트 이름', 34], ['종류', 22], ['규격', 28], ['수량', 6], ['비고', 26], ['매장별 수량', 44]],
    list.flatMap(({ r }) => (r.items || []).map((x) => [r.no || '', r.title || '', itemName(x), x.size || '', itemFixed(x) ? '' : Number(x.qty) || 1, x.note || '', itemFixed(x) ? '전매장' : storesText(x)])));
  // 매장마다 무엇을 몇 장 보내는지 (VMD, 12-28) — 매장 수량이 있는 요청이 있을 때만
  const per = list.flatMap(({ r }) => byStores(r.items).flatMap((g) => g.rows.map((x) => [r.no || '', r.title || '', g.name, x.name, x.size, x.n ?? '매장별 고정', x.note])));
  if (per.length) sheet(wb, '매장별', [['요청번호', 16], ['프로젝트 이름', 34], ['매장', 24], ['제작물', 24], ['규격', 20], ['수량', 12], ['비고', 26]], per);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/* ---------- 워드: 요청서 HTML + 이미지를 웹 보관 형식(MHT)으로 묶어 .docx(altChunk) 안에 넣음 → Word 가 열 때 변환 ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl2 = (s) => esc(s).replace(/\n/g, '<br>');
const IMGBASE = 'file:///C:/drq/';

/* 워드에 넣는 그림 — 20MB 까지는 원본 그대로. 그보다 크거나 다 합쳐 80MB 를 넘으면 워드 안에만 줄인 사본(가로 2400px)을 넣음.
   드롭박스에 있는 원본은 손대지 않음. 용량 제한을 없앤(12-02) 뒤 아주 큰 이미지 때문에 워드가 안 만들어지는 걸 막기 위한 것 */
const EMBED_ONE = 20 * 1024 * 1024;
const EMBED_ALL = 80 * 1024 * 1024;
const READ_MAX = 300 * 1024 * 1024;
async function imgPart(f, budget) {
  try {
    if (f.size > READ_MAX) return { skip: true, file: f.path.split('/').pop() };
    let buf = await store().read(f.path);
    let type = f.type;
    let reduced = false;
    let meta = await sharp(buf, { animated: false, limitInputPixels: false }).metadata();
    if (buf.length > EMBED_ONE || budget.used + buf.length > EMBED_ALL) {
      const out = await sharp(buf, { animated: false, limitInputPixels: 1_000_000_000, sequentialRead: true }).rotate().resize({ width: 2400, height: 30000, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
      buf = out.data;
      type = 'image/jpeg';
      meta = { width: out.info.width, height: out.info.height };
      reduced = true;
    } else if (!['image/png', 'image/jpeg', 'image/gif'].includes(type)) {
      buf = await sharp(buf).png().toBuffer();
      type = 'image/png';
    }
    budget.used += buf.length;
    const k = Math.min(1, 560 / (meta.width || 560));
    return { name: f._id + (type === 'image/jpeg' ? '.jpg' : type === 'image/gif' ? '.gif' : '.png'), type, buf, reduced, file: f.path.split('/').pop(), w: Math.round((meta.width || 560) * k), h: Math.round((meta.pageHeight || meta.height || 400) * k) };
  } catch (e) {
    console.error('[export] 이미지 읽기 실패', f._id, e?.message);
    return f.size > EMBED_ONE ? { skip: true, file: f.path.split('/').pop() } : null;
  }
}

function reqHtml(r, rv = {}, imgs, rec) {
  const lab = statusLabel(stageOf(r, rv));
  const s = rec?.sum;
  const img = (aid) => {
    const p = imgs.get(aid);
    if (!p) return '<p class="muted">[이미지를 불러오지 못했어요]</p>';
    if (p.skip) return `<p class="muted">[너무 큰 이미지라 워드에는 넣지 않았어요 — 드롭박스 ‘요청사항’ 폴더의 ${esc(p.file)}]</p>`;
    return `<img src="${IMGBASE}${p.name}" width="${p.w}" height="${p.h}">${p.reduced ? `<p class="muted">큰 이미지라 워드에는 줄인 그림을 넣었어요. 원본은 드롭박스 ‘요청사항’ 폴더의 ${esc(p.file)}</p>` : ''}`;
  };
  const att = r.refFiles || [];
  const row = (k, v) => (v ? `<tr><th>${k}</th><td>${v}</td></tr>` : '');
  let plan = r.planHtml || nl2(r.plan || '');
  plan = plan.replace(/<img[^>]*src="\/api\/files\/([a-f0-9]{24})"[^>]*>/g, (m, aid) => img(aid))
    .replace(/<mark>/g, '<span style="background:#ffe680;mso-highlight:yellow">').replace(/<\/mark>/g, '</span>');
  const sec = (t, body) => (body ? `<h2>${t}</h2>${body}` : '');
  // 기획안 고정 칸 (12-09) — 칸마다 한 줄 표, 그 아래 그 밖의 내용(자유 글)
  const cpRows = r.kind === 'quick' ? [] : copyRows(formOf(r.team).copy, r.copy);
  // 쿠폰 번호 · 이벤트페이지 노출상품 URL 은 등록 시각을 값 아래에 (12-09 — copyAt)
  const cpTable = cpRows.length ? `<table class="info">${cpRows.map(([k, v, key]) => row(esc(k), nl2(v) + (stampText(r.copyAt?.[key]) ? `<br><span class="muted">${esc(stampText(r.copyAt[key]))}</span>` : ''))).join('')}</table>` : '';
  const byStore = (r.items || []).some((x) => itemFixed(x) || x.stores?.length); // VMD — 매장 칸을 더함
  const items = (r.items || []).length
    ? `<table class="grid"><tr><th>종류</th><th>규격</th>${byStore ? '<th>매장별 수량</th>' : ''}<th>${byStore ? '합계' : '수량'}</th><th>비고</th></tr>${r.items.map((x) => `<tr><td>${esc(itemName(x))}</td><td>${esc(itemFixed(x) ? '매장별 고정' : x.size || '')}</td>${byStore ? `<td>${esc(itemFixed(x) ? '전매장' : storesText(x))}</td>` : ''}<td class="c">${esc(itemFixed(x) ? '매장별 고정' : x.qty)}</td><td>${esc(x.note || '')}</td></tr>`).join('')}</table>`
    : '';
  // 매장별로 모아 보기 (VMD, 12-28)
  const per = byStores(r.items);
  const perStore = per.length
    ? `<table class="grid"><tr><th>매장</th><th>제작물</th><th>합계</th></tr>${per.map((g) => `<tr><td>${esc(g.name)}</td><td>${g.rows.map((x) => esc([x.name, x.size, x.n == null ? '' : `${x.n}장`].filter(Boolean).join(' '))).join('<br>')}</td><td class="c">${g.qty == null ? '매장별 고정' : `${g.qty}장`}</td></tr>`).join('')}</table>`
    : '';
  return `<p class="no">${esc(r.no || '')} · <span class="st">${lab}</span>${r.withdrawnAt ? ` · 철회 ${esc(fmtDT(r.withdrawnAt))}` : ''}${r.editedAt ? ` · 최종 수정 ${esc(fmtDT(r.editedAt))}` : ''}</p>
<h1>${esc(r.title)}</h1>
<table class="info">${row('요청 팀', esc(teamsLabel(r) || r.team))}${row('요청자 · 부서', esc([r.name, r.dept].filter(Boolean).join(' · ')))}${row('요청 유형', esc(typeText(r)))}${row(formOf(r.team).place?.label || '설치 장소', esc(r.place))}${row(formOf(r.team).chips?.label || '노출 채널', esc(chList(r).join(', ')))}${row(PAGE_URL.label, nl2(r.url))}${row('대표 상품', (r.products || []).map((p) => esc(heroLine(p, true))).join('<br>'))}${row('담당자', esc(assigneeOf(r, rv) || '미배정'))}${row(aimLabel(r.team, 'goal'), nl2(r.goal))}${row(aimLabel(r.team, 'target'), esc(r.target))}${row('촉박 사유', nl2(r.urgent))}${row('미팅', esc(fmtMeet(rv.meeting || '')))}${row('어디', esc(r.where))}${row('지금', nl2(r.now))}${row('바꿀 것', nl2(r.change))}</table>
<h2>일정</h2><table class="grid"><tr><th>요청일</th><th>작업 시작일</th><th>시안 공유일</th><th>${liveWord(r)}</th></tr><tr><td class="c">${esc(r.requestDate || '')}</td><td class="c">${esc(rv.start || '—')}</td><td class="c">${esc(draftOf(r, rv) || '—')}</td><td class="c"><b>${esc(liveText(r, rv) || '—')}</b></td></tr></table>
${s ? `<h2>진행 상황</h2><table class="grid"><tr><th>담당 확인</th><th>1차 시안</th><th>수정 요청</th><th>마지막 시안</th><th>요청자 확정</th></tr><tr>${[s.ack, s.first, s.revs ? s.revs + '회' : '', s.last, s.confirm].map((x) => `<td class="c">${esc(x || '—')}</td>`).join('')}</tr></table>` : ''}
${sec('산출물', items)}${sec('매장별 수량', perStore)}${sec(r.kind === 'quick' ? '요청 내용' : formOf(r.team).step2.label || '기획안 내용', cpTable + (plan ? `${cpTable ? `<p class="muted">${esc(formOf(r.team).plan.more || '그 밖의 내용')}</p>` : ''}<div class="plan">${plan}</div>` : ''))}
${sec('대표 상품 이미지', (r.heroImages || []).map(img).join(' '))}${sec(formOf(r.team).refs.short, (r.refImages || []).filter((x) => !r.heroImages?.includes(x)).map(img).join(' ') + (r.marks?.length ? `<p>위치 표시 — ${r.marks.map((m, i) => `${circled(i + 1)} ${esc(m.note || MARK_TYPES[markType(m)] + ' 표시')}`).join(' · ')}</p>` : '') + (r.ref ? `<p>${nl2(r.ref)}</p>` : ''))}${sec('첨부 파일', att.length ? `<table class="grid"><tr><th>파일</th><th>크기</th></tr>${att.map((f) => `<tr><td>${esc(f.name)}</td><td class="c">${fmtSize(f.size)}</td></tr>`).join('')}</table><p class="muted">파일은 드롭박스 요청 폴더의 ‘요청사항’에 있어요.</p>` : '')}${sec('자료 링크', r.files ? `<p>${nl2(r.files)}</p>` : '')}${sec('담당 메모', rv.note ? `<p>${nl2(rv.note)}</p>` : '')}
${sec('진행 기록', rec?.rows?.length ? `<table class="grid"><tr><th style="width:17%">날짜</th><th style="width:23%">한 일</th><th style="width:20%">누가</th><th>내용</th></tr>${rec.rows.map((x) => `<tr><td>${esc(`${x.day} ${x.time}`)}</td><td>${esc(x.what)}</td><td>${esc(x.who)}${x.dept ? `<br><span class="muted">${esc(x.dept)}</span>` : ''}</td><td>${nl2(x.text)}</td></tr>`).join('')}</table>` : '')}`;
}

const DOC_CSS = `body{font-family:'Malgun Gothic','맑은 고딕',sans-serif;font-size:10pt;color:#1a1f2b;line-height:1.5}
h1{font-size:17pt;margin:2pt 0 10pt}h2{font-size:12pt;color:#1C7DAA;border-bottom:1pt solid #CDE8F4;padding-bottom:2pt;margin:16pt 0 6pt}
.no{font-size:9pt;color:#5b6578;margin:0}.st{font-weight:bold;color:#1a1f2b}.muted{color:#8a93a6}
table{border-collapse:collapse;width:100%;margin:4pt 0}th,td{border:1pt solid #c4cad6;padding:4pt 6pt;vertical-align:top;text-align:left;font-size:9.5pt}
th{background:#eef2fb;font-weight:bold}table.info th{width:24%}td.c{text-align:center}
.plan p{margin:0 0 3pt}.plan h2{font-size:13pt;color:#1a1f2b;border:0;margin:8pt 0 3pt}.plan h3{font-size:11pt;margin:6pt 0 2pt}
.plan blockquote{border-left:3pt solid #c4cad6;margin:4pt 0;padding-left:8pt;color:#5b6578}mark{background:#ffe680}
font[size="1"]{font-size:8pt}font[size="2"]{font-size:9pt}font[size="3"]{font-size:10pt}font[size="4"]{font-size:12.5pt}font[size="5"]{font-size:16pt}
.cover td,.cover th{font-size:9pt}`;

const b64 = (buf) => Buffer.from(buf).toString('base64').replace(/.{76}/g, '$&\r\n');
function toMht(html, parts) {
  const B = '----=_DRQ_' + Date.now().toString(36);
  let out = `MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="${B}"; type="text/html"\r\n\r\n--${B}\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${IMGBASE}doc.htm\r\n\r\n${b64(Buffer.from(html, 'utf8'))}\r\n`;
  for (const p of parts) out += `--${B}\r\nContent-Type: ${p.type}\r\nContent-Transfer-Encoding: base64\r\nContent-Location: ${IMGBASE}${p.name}\r\n\r\n${b64(p.buf)}\r\n`;
  return out + `--${B}--\r\n`;
}

/* list: [{r, rv}], files: Map(id → files 문서), cover: {title, sub} | null(한 건), rec: 진행 기록 */
export async function buildDocx(list, files, cover, rec = new Map()) {
  const imgs = new Map();
  const budget = { used: 0 };
  for (const { r } of list) {
    for (const aid of [...(r.refImages || []), ...fileIdsIn(r.planHtml)]) {
      if (imgs.has(aid) || !files.has(aid)) continue;
      const p = await imgPart(files.get(aid), budget);
      if (p) imgs.set(aid, p);
    }
  }
  const today = kstToday();
  let body = '';
  if (cover) {
    body += `<h1>${esc(cover.title)}</h1><p class="no">${esc(cover.sub)} · ${list.length}건 · 출력일 ${today}</p>
<table class="grid cover"><tr><th>요청번호</th><th>프로젝트</th><th>요청자 · 부서</th><th>담당</th><th>라이브</th><th>상태</th></tr>${list.map(({ r, rv = {} }) => `<tr><td>${esc(r.no)}</td><td>${esc(r.title)}</td><td>${esc([r.name, r.dept].filter(Boolean).join(' · '))}</td><td>${esc(assigneeOf(r, rv) || '미배정')}</td><td>${esc(liveText(r, rv))}</td><td>${statusLabel(stageOf(r, rv))}</td></tr>`).join('')}</table>`;
  }
  list.forEach(({ r, rv }, i) => {
    body += (cover || i > 0 ? '<br clear="all" style="page-break-before:always">' : '') + reqHtml(r, rv || {}, imgs, rec.get(r._id));
  });
  body += `<p class="no" style="margin-top:18pt">디자인 요청 데스크에서 ${today}에 출력</p>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${DOC_CSS}</style></head><body>${body}</body></html>`;

  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="mht" ContentType="message/rfc822"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="htmlChunk" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/aFChunk" Target="afchunk.mht"/></Relationships>');
  z.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body><w:altChunk r:id="htmlChunk"/><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>');
  z.file('word/afchunk.mht', toMht(html, [...imgs.values()].filter((p) => p.buf)));
  return z.generateAsync({ type: 'nodebuffer' });
}
