/* 요청서 검증 · 첨부 파일 정리 · 드롭박스 요청 폴더 관리 */
import crypto from 'node:crypto';
import { DEPTS, STATUS_KEYS, MAX_IMG, TEAM_MAP, MAX_TEAMS, fileIdsIn, teamsOf } from '../shared/constants.js';
import { formOf, cleanRefReqs, sameCopy, typeOk, itemMiss, FIXED_SIZE, copyFields, copyReq, copyMiss, splitMiss, hasDev, needsDev, cleanChips, PAGE_URL, urlQuickReq, urlFormReq } from '../shared/forms.js';
import { josa } from '../shared/josa.js';
import { cleanMarks, refSrcOk } from '../shared/marks.js';
import { MAX_FILES } from '../shared/files.js';
import { bizDays, kstToday } from '../shared/dates.js';
import { sentRound } from '../shared/model.js';
import { isSplit, isCoTrack, trackR } from '../shared/track.js';
import { cleanHtml } from './sanitize.js';
import { store, join, REQ_DIR, OUT_DIR, ROUND_RE, attachName, requestDocName } from './storage/index.js';
import { buildDocx } from './export.js';
import { loadRecords } from './record.js';
import { logEvent } from './events.js';

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v) => (DATE_RE.test(String(v || '')) ? String(v) : '');

class Invalid extends Error {
  constructor(message) { super(message); this.code = 'invalid'; }
}
export const isInvalid = (e) => e?.code === 'invalid';

/* 첨부 파일(이미지 말고) — 화면이 보낸 [{ id, name }]. 이름 · 크기는 fileInfos() 가 files 에서 다시 채움.
   값이 아예 없으면(고치기 전에 열어 둔 예전 화면) 원래 것을 그대로 둠 */
export function fileRefs(v, orig) {
  if (v === undefined) return orig?.refFiles || [];
  const seen = new Set();
  return (Array.isArray(v) ? v : [])
    .map((x) => ({ id: String(x?.id || x || ''), name: str(x?.name, 200) }))
    .filter((x) => /^[a-f0-9]{24}$/.test(x.id) && !seen.has(x.id) && seen.add(x.id))
    .slice(0, MAX_FILES);
}

/* 첨부 파일의 이름 · 크기 · 형식 — 다 올라간 것 중 내가 올린 새 파일이거나 이미 이 요청에 붙은 것만 */
/* 참고 프로젝트 — 지금 있는 요청만 남김 (지운 요청 · 모르는 id 는 조용히 뺌, 순서 그대로) */
export async function refReqsOk(db, ids) {
  if (!ids?.length) return [];
  const have = new Set((await db.collection('requests').find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((x) => x._id));
  return ids.filter((x) => have.has(x));
}

export async function fileInfos(db, refs, { rid = '', uid, isAdmin = false }) {
  if (!refs.length) return [];
  const list = await db.collection('files').find({ _id: { $in: refs.map((x) => x.id) }, uploaded: true }).toArray();
  const ok = new Map(list.filter((f) => (f.requestId ? f.requestId === rid : f.by === uid || isAdmin)).map((f) => [f._id, { id: f._id, name: f.name, size: f.size, type: f.type }]));
  const gone = refs.filter((x) => !ok.has(x.id));
  if (gone.length) throw new Invalid(`첨부 파일을 찾을 수 없어요: ${gone.map((x) => x.name || '이름 없음').slice(0, 3).join(', ')}. 빼고 다시 올려 주세요.`);
  return refs.map((x) => ok.get(x.id));
}

/* 협업 요청 = 팀마다 따로 진행 (12-10, lib/shared/track.js) — 새로 접수하는 두 팀 요청부터 split.
   예전 협업 요청은 그대로(한 줄로 진행). 고치면서 두 팀이 된 요청은 아직 시안을 안 보냈을 때만 나눔 */
export function splitOf(teams, orig) {
  if (teams.length < 2) return !!orig?.split;
  if (!orig) return true;
  return !!orig.split || sentRound(orig) === 0;
}

/* 요청할 팀: teams(1~2개, 먼저 고른 팀이 주 팀) — 예전 화면처럼 team 하나만 와도 받음 */
function cleanTeams(b) {
  const raw = Array.isArray(b.teams) && b.teams.length ? b.teams : [b.team];
  const list = [...new Set(raw.map((x) => str(x, 20)).filter(Boolean))];
  if (!list.length || list.some((k) => !TEAM_MAP[k])) throw new Invalid('요청할 팀(디자인 · VMD · 개발)을 골라 주세요.');
  if (list.length > MAX_TEAMS) throw new Invalid(`요청할 팀은 ${MAX_TEAMS}팀까지 고를 수 있어요.`);
  return list;
}

/* stamp 칸(쿠폰 번호 · 이벤트페이지 노출상품 URL, 12-09 사용자 "필수는 아니고 마지막 추가한 날짜가 표시되게 — 언제 등록되었다고")
   → { couponNo: ISO, urls: ISO }. 새로 적거나 바꾼 칸 = 지금 시각, 그대로인 칸 = 원래 시각(없었으면 없음), 지운 칸 = 뺌.
   띄어쓰기 · 줄바꿈만 다르면 그대로로 봄 */
const same1 = (s) => String(s || '').replace(/\s+/g, ' ').trim();
function copyStamps(cfg, copy, orig) {
  const out = {};
  if (!cfg.copy) return out;
  const now = copyFields(cfg.copy, copy);
  const was = orig ? copyFields(formOf(orig.team).copy, orig.copy) : {};
  const at = new Date().toISOString();
  for (const x of cfg.copy.fields) {
    const v = x.stamp && same1(now[x.k]);
    if (!v) continue;
    if (v !== same1(was[x.k])) out[x.k] = at;
    else if (orig?.copyAt?.[x.k]) out[x.k] = orig.copyAt[x.k];
  }
  return out;
}

/* 산출물 한 줄. 매장별 양식(byStore — VMD)이면 stores = [{ k: 매장, n: 수량, pop? }] 를 받고 qty 는 그 합계.
   전사 프로모션 POP(fixed)는 매장별 고정이라 규격 · 수량을 받지 않음 */
function cleanItem(cfg, x) {
  const kd = cfg.kmap[str(x?.kind, 60)];
  const it = { kind: str(x?.kind, 60), size: str(x?.size, 120), qty: Math.min(9999, Math.max(1, parseInt(x?.qty) || 1)), note: str(x?.note, 300) };
  if (kd?.fixed) return { ...it, size: FIXED_SIZE, qty: 1 };
  if (!cfg.byStore) return it;
  if (kd?.free) it.name = str(x?.name, 60);
  const stores = (Array.isArray(x?.stores) ? x.stores : []).slice(0, 60)
    .map((s) => ({ k: str(s?.k, 40), n: Math.min(9999, Math.max(0, parseInt(s?.n) || 0)), ...(s?.pop ? { pop: true } : {}) }));
  return stores.length ? { ...it, qty: stores.reduce((a, s) => a + s.n, 0), stores } : it;
}

/* 요청서 본문 검증 — 화면의 검사 규칙과 같음(항목은 팀별 양식). orig 가 있으면 수정 */
export function cleanRequest(body, orig) {
  const b = body || {};
  const teams = cleanTeams(b);
  const cfg = formOf(teams[0]);
  const d = {
    team: teams[0],
    teams,
    split: splitOf(teams, orig), // 협업 = 팀마다 따로 진행 (12-10)
    place: cfg.place ? str(b.place, 200) : '',
    dept: str(b.dept, 40),
    name: str(b.name, 60),
    title: str(b.title, 200),
    type: str(b.type, 60),
    // 요청 유형 '기타'가 무엇인지 (VMD). 예전 화면이 안 보내면(고칠 때) 원래 값 그대로
    typeEtc: cfg.typeEtcPh && b.type === '기타' ? str(b.typeEtc === undefined ? orig?.typeEtc : b.typeEtc, 200) : '',
    channels: cleanChips(cfg.chips, b.channels), // 예전 값 · dash 화면 이름도 (12-10)
    channelEtc: str(b.channelEtc, 100),
    // 수정할 페이지 URL (12-10 — 개발 양식). 예전 화면이 안 보내면(고칠 때) 원래 값 그대로
    url: b.url === undefined ? orig?.url || '' : str(b.url, 2000),
    goal: str(b.goal, 3000),
    target: str(b.target, 300),
    plan: str(b.plan, 60000),
    planHtml: cleanHtml(String(b.planHtml || '').slice(0, 2_000_000)),
    copy: cfg.copy ? str(b.copy, 6000) : '',
    items: (cfg.step3 && Array.isArray(b.items) ? b.items : []).slice(0, 50).map((x) => cleanItem(cfg, x)).filter((x) => x.kind),
    refImages: [...new Set((Array.isArray(b.refImages) ? b.refImages : []).filter((x) => /^[a-f0-9]{24}$/.test(x)))].slice(0, MAX_IMG),
    refFiles: fileRefs(b.refFiles, orig), // 그 밖의 파일 — 부르는 쪽이 fileInfos() 로 이름 · 크기를 채움
    draft: date(b.draft),
    live: date(b.live),
    urgent: str(b.urgent, 2000),
    meet: !!b.meet,
    files: str(b.files, 4000),
    ref: str(b.ref, 4000),
    // 참고 프로젝트(12-11) — 양식에 있을 때만. 예전 화면(안 보냄) · 없는 양식이면 원래 값 그대로. 있는 요청인지는 refReqsOk()
    refReqs: cfg.refProjects && b.refReqs !== undefined ? cleanRefReqs(b.refReqs, orig?._id) : orig?.refReqs || [],
  };
  // 시안 공유일을 안 묻는 양식(VMD)은 새로 받지 않고, 예전 요청에 있던 값만 그대로 둠 — 담당이 상세의 '시안' 날짜에 적음
  if (cfg.draft.ask === false) d.draft = orig?.draft && orig.draft <= d.live ? orig.draft : '';
  // 대표 상품 이미지 (12-29) — refImages 가운데 어느 것인지만. 예전 화면이 안 보내면(고칠 때) 원래 값 그대로
  d.heroImages = cfg.heroImages ? d.refImages.filter((x) => (Array.isArray(b.heroImages) ? b.heroImages : orig?.heroImages || []).includes(x)) : [];
  d.marks = cleanMarks(b.marks, refSrcOk(d.refImages)); // 첨부 이미지 위 위치 표시 (12-02)
  d.assignee = TEAM_MAP[d.team].person; // 주 팀의 담당자 — 디자인팀이 처리 화면에서 바꾸면 그쪽이 우선
  if (!DEPTS.includes(d.dept)) throw new Invalid('요청 부서를 선택해 주세요.');
  if (!d.name) throw new Invalid('요청자를 선택해 주세요.');
  if (!d.title) throw new Invalid('프로젝트명을 적어 주세요.');
  if (!typeOk(cfg, d.type, orig)) throw new Invalid('요청 유형을 하나 골라 주세요.'); // 예전 VMD 요청의 유형은 그 요청을 고칠 때만 (12-11)
  if (needsDev(cfg, d.type) && !hasDev(d.teams)) throw new Invalid(`${josa(d.type, '는')} 개발자를 협업에 추가해 주세요.`); // 프로모션 페이지 (12-09)
  if (b.url !== undefined && urlFormReq(cfg, d.type) && !d.url) throw new Invalid(PAGE_URL.miss); // 새 화면이 보낼 때만 — '새 앱·도구 만들기'는 선택 (12-10)
  if (cfg.place && !d.place) throw new Invalid(`${josa(cfg.place.label, '을')} 적어 주세요.`);
  if (cfg.goal && !d.goal) throw new Invalid(`${josa(cfg.goal.label, '을')} 적어 주세요.`); // 디자인 · VMD 는 칸 없음 (12-08)
  // 기획안 필수 칸(메인 타이틀 · 서브 타이틀 · 기간 + 개발이 함께하면 '개발팀에 맡길 일', 12-09)
  // — 새 요청과 기획안 글을 고친 수정만 묻는다. 예전 요청의 날짜만 바꾸는 수정처럼 글을 그대로 두면(같은 양식 — 디자인 ↔ VMD 도 같음) 그대로 받음.
  // 단 원래 요청에선 필수가 아니던 칸(개발을 새로 넣음)은 물음 — 화면(RequestForm cpLoose)과 같은 규칙
  if (cfg.copy) {
    const same = !!orig && sameCopy(formOf(orig.team).copy, cfg.copy) && d.copy === str(orig.copy, 6000);
    const v = copyFields(cfg.copy, d.copy);
    for (const x of cfg.copy.fields) {
      if (!copyReq(x, d.teams, d.type, d.items) || (same && copyReq(x, teamsOf(orig), orig.type, orig.items))) continue;
      const m = copyMiss(x, v[x.k]);
      if (m) throw new Invalid(m);
    }
  }
  for (const m of Object.values(splitMiss(d, orig))) throw new Invalid(m); // 디자인 + 개발 — 대표 상품 · 기획서 · 레퍼런스 (12-29)
  d.copyAt = copyStamps(cfg, d.copy, orig);
  // 예전 대표 상품 줄(12-07 ~ 12-08) — 12-09 화면에서 없앰(기획안 '대표 상품' 칸으로). 보내도 받지 않고, 고치는 요청에 남은 값은 그대로 둠
  d.products = orig?.products || [];
  if (!d.plan && !cfg.plan.optional) throw new Invalid(`${josa(cfg.plan.label, '을')} 적어 주세요.`); // 디자인 · VMD 는 필수 아님 (12-09 기획안 고정 칸)
  if (cfg.step3 && !d.items.length) throw new Invalid(`${josa(cfg.items.label, '을')} 하나 이상 추가해 주세요.`);
  if (d.items.some((x) => !cfg.kmap[x.kind] && !orig?.items?.some((o) => o.kind === x.kind))) throw new Invalid(`${cfg.items.label} 종류가 올바르지 않아요.`);
  for (const x of d.items) { const m = itemMiss(cfg, x, orig?.items); if (m) throw new Invalid(m); } // 매장 · 매장별 수량 (VMD)
  if (d.channels.includes('기타') && !d.channelEtc) throw new Invalid(`기타 ${cfg.chips?.label || ''} 이름을 적어 주세요.`);
  if (!d.channels.includes('기타')) d.channelEtc = '';
  if (!d.live) throw new Invalid(`${josa(cfg.live.label, '을')} 골라 주세요.`);
  const liveChanged = !orig || d.live !== orig.live;
  if (liveChanged && d.live < kstToday()) throw new Invalid(`${cfg.live.short} 날짜는 오늘 이후로 골라 주세요.`);
  if (d.draft && d.draft > d.live) throw new Invalid(`${josa(cfg.draft.label, '은')} ${cfg.live.short} 날짜보다 앞이어야 해요.`);
  const n = bizDays(d.live);
  if (liveChanged && n != null && n >= 0 && n < cfg.lead && !d.urgent) throw new Invalid('일정이 촉박한 이유를 적어 주세요.');
  return d;
}

/* 간단 요청 (2026-12-01) — 사이트 문구 수정·배너 교체·오류 수정처럼 작은 일: 팀 · 할 일(글 + 캡처) · 마감만.
   AI 로 정리했으면 제목 · 어디 · 지금 · 바꿀 것이 같이 옴. 기본 소요 기간(5영업일) 규칙은 적용하지 않음(작업 기간은 이력에 그대로 남음) */
export function cleanQuick(body, orig) {
  const b = body || {};
  const text = str(b.text ?? b.plan, 5000);
  const teams = cleanTeams(b);
  const d = {
    kind: 'quick',
    team: teams[0],
    teams,
    split: splitOf(teams, orig), // 협업 = 팀마다 따로 진행 (12-10)
    place: '',
    dept: str(b.dept, 40),
    name: str(b.name, 60),
    title: str(b.title === undefined ? orig?.title : b.title, 200), // 고칠 때 제목을 안 보내면(예전 화면) 원래 제목 그대로
    type: '간단 요청',
    channels: [], channelEtc: '', goal: '', target: '', copy: '', items: [],
    plan: text,
    planHtml: '',
    where: str(b.where, 300),
    now: str(b.now, 1000),
    change: str(b.change, 2000),
    url: b.url === undefined ? orig?.url || '' : str(b.url, 2000), // 수정할 페이지 URL (12-10 — 개발을 고르면 필수, 예전 화면이 안 보내면 원래 값)
    refImages: [...new Set((Array.isArray(b.refImages) ? b.refImages : []).filter((x) => /^[a-f0-9]{24}$/.test(x)))].slice(0, MAX_IMG),
    refFiles: fileRefs(b.refFiles, orig), // 그 밖의 파일 — 부르는 쪽이 fileInfos() 로 이름 · 크기를 채움
    draft: '',
    live: date(b.live),
    // '작업자 지정'(12-10) — 날짜 없이 담당자에게 맡김. 예전 화면이 liveBy 를 안 보내면(고칠 때) 원래 값 그대로
    liveBy: date(b.live) ? '' : b.liveBy === undefined ? orig?.liveBy || '' : b.liveBy === 'staff' ? 'staff' : '',
    urgent: '', meet: false,
    files: str(b.files, 4000),
    ref: '',
  };
  d.marks = cleanMarks(b.marks, refSrcOk(d.refImages)); // 캡처 위 위치 표시 (12-02)
  d.assignee = TEAM_MAP[d.team].person;
  if (!DEPTS.includes(d.dept)) throw new Invalid('요청 부서를 선택해 주세요.');
  if (!d.name) throw new Invalid('요청자를 선택해 주세요.');
  if (!d.title) throw new Invalid('제목을 적어 주세요.'); // 12-08 동료: 제목은 꼭 (예전엔 비우면 첫 줄)
  if (!text) throw new Invalid('요청 내용을 적어 주세요.');
  if (b.url !== undefined && urlQuickReq(teams) && !d.url) throw new Invalid(PAGE_URL.miss); // 새 화면이 보낼 때만 (12-10)
  if (!d.live && !d.liveBy) throw new Invalid('완료 요청 날짜를 골라 주세요.');
  if (d.live && (!orig || d.live !== orig.live) && d.live < kstToday()) throw new Invalid('완료 요청 날짜는 오늘 이후로 골라 주세요.');
  return d;
}

/* live = 이 요청에서 쓰는 날짜 이름('라이브' · VMD 는 '도착') */
export function cleanReview(b, live = '라이브') {
  const meeting = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(b?.meeting || '')) ? b.meeting : '';
  const d = {
    status: STATUS_KEYS.includes(b?.status) ? b.status : 'review',
    // designer = 담당자 (필드 이름은 원본 그대로)
    designer: str(b?.designer, 40),
    start: date(b?.start),
    draft: date(b?.draft),
    live: date(b?.live),
    meeting,
    note: str(b?.note, 3000),
    // 지금 진행 상황 한 줄 · 진행률(0~100, 비우면 없음) — 12-02 '중간 과정을 알리기'
    now: str(b?.now, 120),
    pct: b?.pct === '' || b?.pct == null ? null : Math.min(100, Math.max(0, Math.round(Number(b.pct) || 0))),
  };
  if (d.draft && d.live && d.draft > d.live) throw new Invalid(`시안일은 ${live} 날짜보다 앞이어야 해요.`);
  if (d.status === 'cancel' && !d.note) throw new Invalid('취소 사유를 메모에 적어 주세요. 요청자에게 보여요.');
  return d;
}

export function newIds() {
  const now = new Date();
  const id = 'r' + now.getTime().toString(36) + crypto.randomBytes(3).toString('hex').slice(0, 4);
  const t = kstToday();
  const rand = Array.from(crypto.randomBytes(3), (x) => '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'[x % 36]).join('');
  const no = 'DR-' + t.slice(2, 4) + t.slice(5, 7) + t.slice(8, 10) + '-' + rand;
  return { id, no, requestDate: t };
}

/* 요청서가 쓰는 파일들을 요청 폴더의 '요청사항'으로 옮기고 이름을 붙임 (기획안_01, 레퍼런스_01, 대표상품_01, 첨부_01 …).
   옮기기에 실패해도 임시 위치에서 그대로 보이므로 요청 저장은 막지 않는다. */
export async function attachFiles(db, r, { uid, isAdmin }) {
  const att = (r.refFiles || []).map((x) => x.id);
  const order = [...new Set([...fileIdsIn(r.planHtml), ...(r.refImages || []), ...att])];
  if (!order.length || !r.folder) return;
  const st = store();
  const dir = join(r.folder, REQ_DIR);
  const files = (await db.collection('files').find({ _id: { $in: order } }).toArray()).sort((a, b) => order.indexOf(a._id) - order.indexOf(b._id));
  const seq = { plan: 0, ref: 0 };
  for (const f of await db.collection('files').find({ requestId: r._id }, { projection: { role: 1, seq: 1 } }).toArray()) {
    seq[f.role] = Math.max(seq[f.role] || 0, f.seq || 0);
  }
  for (const f of files) {
    if (!f.uploaded) continue;
    if (f.requestId && f.requestId !== r._id) continue;
    if (!f.requestId && f.by !== uid && !isAdmin) continue;
    if (f.requestId === r._id && f.path.startsWith(dir + '/')) continue;
    const role = r.heroImages?.includes(f._id) ? 'hero' : (r.refImages || []).includes(f._id) ? 'ref' : att.includes(f._id) ? 'att' : 'plan';
    const n = (seq[role] = (seq[role] || 0) + 1);
    let p = f.path;
    try { p = await st.move(f.path, join(dir, attachName(role, n, f.name, f.type))); } catch (e) { console.error('[files] 이동 실패', f._id, e?.message); }
    await db.collection('files').updateOne({ _id: f._id }, { $set: { requestId: r._id, role, seq: n, path: p } });
  }
}

/* 요청사항 폴더에 요청서(워드)를 최신 내용으로 저장 — 드롭박스 버전 기록에 예전 내용도 남는다 */
export async function writeRequestDoc(db, id) {
  try {
    const r = await db.collection('requests').findOne({ _id: id });
    if (!r?.folder) return;
    const rv = (await db.collection('reviews').findOne({ _id: id })) || {};
    const ids = [...(r.refImages || []), ...fileIdsIn(r.planHtml)];
    const files = new Map((await db.collection('files').find({ _id: { $in: ids }, uploaded: true }).toArray()).map((f) => [f._id, f]));
    const buf = await buildDocx([{ r, rv }], files, null, await loadRecords(db, [{ r, rv }]));
    await store().putBytes(join(r.folder, REQ_DIR, requestDocName(r)), buf);
  } catch (e) {
    console.error('[files] 요청서 저장 실패', id, e?.message);
  }
}

/* 요청 삭제: 첨부 파일·요청서는 지우고, 디자인팀 결과물이 있으면 폴더는 남김 */
export async function removeRequestFiles(db, r) {
  const st = store();
  const files = await db.collection('files').find({ requestId: r._id }).toArray();
  for (const f of files) {
    try { await st.remove(f.path); } catch (e) { console.error('[files] 삭제 실패', f._id, e?.message); }
  }
  await db.collection('files').deleteMany({ requestId: r._id });
  if (!r.folder) return { kept: false };
  try { await st.remove(join(r.folder, REQ_DIR, requestDocName(r))); } catch {}
  const out = join(r.folder, OUT_DIR);
  let kept = false;
  try {
    const ents = await st.list(out, { recursive: true });
    kept = ents.some((e) => !e.folder);
    if (!kept) {
      for (const e of ents.filter((x) => x.folder).sort((a, b) => b.rel.length - a.rel.length)) await st.removeDirIfEmpty(join(out, e.rel));
    }
  } catch {}
  await st.removeDirIfEmpty(out);
  await st.removeDirIfEmpty(join(r.folder, REQ_DIR));
  await st.removeDirIfEmpty(r.folder);
  return { kept };
}

/* 결과물 목록 (드롭박스 폴더를 그대로 읽음 — 디자이너가 폴더에 직접 넣은 파일도 보임)
   협업 요청(12-10)의 함께하는 팀(tk)은 결과물/<팀>/N차완성본 — p(결과물 안 경로)는 '개발/1차완성본/a.png' 처럼 팀 폴더부터.
   주 팀 목록에서는 함께하는 팀 폴더를 뺌 */
const IMG_EXT = /\.(png|jpe?g|gif|webp)$/i;
export async function listResults(r, tk = '') {
  if (!r.folder) return { rounds: [], latest: 0 };
  const out = join(r.folder, OUT_DIR);
  const co = isSplit(r) ? teamsOf(r).slice(1) : [];
  const all = await store().list(out, { recursive: true });
  const ents = tk
    ? all.filter((e) => e.rel.split('/')[0] === tk && e.rel.includes('/')).map((e) => ({ ...e, full: e.rel, rel: e.rel.slice(tk.length + 1) }))
    : all.filter((e) => !co.includes(e.rel.split('/')[0]));
  const groups = new Map();
  const group = (name) => {
    if (!groups.has(name)) { const m = name.match(ROUND_RE); groups.set(name, { name, n: m ? Number(m[1]) : null, files: [] }); }
    return groups.get(name);
  };
  for (const e of ents) {
    const seg = e.rel.split('/');
    if (e.folder) { if (seg.length === 1) group(seg[0]); continue; }
    const g = seg.length === 1 ? group('') : group(seg[0]);
    g.files.push({ p: e.full || e.rel, name: seg.length === 1 ? seg[0] : seg.slice(1).join('/'), size: e.size || 0, modified: e.modified || '', image: IMG_EXT.test(e.rel) });
  }
  const rounds = [...groups.values()]
    .map((g) => ({ ...g, files: g.files.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })) }))
    .sort((a, b) => (b.n ?? -1) - (a.n ?? -1) || a.name.localeCompare(b.name, 'ko'));
  const latest = Math.max(0, ...rounds.filter((g) => g.n).map((g) => g.n));
  return { rounds, latest };
}

/* 목록에 띄울 요약 (몇 차 완성본까지 올라왔는지) — 바뀌었을 때만 저장.
   파일이 늘었으면 진행 이력에 '파일 올림'(upload) 한 줄 (앱으로 올렸든 드롭박스 폴더에 직접 넣었든, 누가 이 요청을 열어 본 순간 잡힘).
   12-09 부터 올리기만 해서는 요청자에게 안 보이고 알림도 안 감 — 담당 팀이 [보내기] · [수정 완료]를 눌러야 (app/api/requests/[id]/send).
   sent 가 없는 예전 요청은 '올라온 차수까지 보낸 것'으로 봐 왔으니, 처음 바뀔 때 바뀌기 전 값으로 sent 를 만들어 둠(새로 올린 차수는 보내기 전까지 숨음).
   여럿이 동시에 열어도 한 번만 남도록 '이전 값이 그대로일 때만' 저장. 예전 요청의 첫 집계(results 없음)는 기준만 잡음.
   늘었으면 { round, added } 를 돌려줌 */
export async function saveResultSummary(db, r, res, session, tk = '') {
  const P = (k) => (tk ? `tk.${tk}.${k}` : k); // 협업 요청의 함께하는 팀 자리 (12-10)
  const withFiles = res.rounds.filter((g) => g.files.length);
  const summary = { round: Math.max(0, ...withFiles.filter((g) => g.n).map((g) => g.n)), count: withFiles.reduce((s, g) => s + g.files.length, 0) };
  // 피드 카드 미리보기: 최신 차수 이미지 4장까지 (12-02 '완성본을 이미지로 바로 확인')
  const latestGroup = withFiles.find((g) => g.n === summary.round) || withFiles[0];
  const imgs = (latestGroup?.files || []).filter((f) => f.image);
  summary.thumbs = imgs.slice(0, 4).map((f) => f.p);
  summary.images = imgs.length;
  const cur = tk ? r.tk?.[tk]?.results : r.results;
  const sameThumbs = cur && JSON.stringify(cur.thumbs || null) === JSON.stringify(summary.thumbs);
  if (cur && cur.round === summary.round && cur.count === summary.count && sameThumbs) return null;
  const now = new Date().toISOString();
  const filter = cur ? { _id: r._id, [P('results.round')]: cur.round, [P('results.count')]: cur.count } : { _id: r._id, [P('results')]: { $exists: false } };
  const legacySent = !tk && !r.sent && cur ? { sent: { n: sentRound(r), at: cur.at || '', thumbs: cur.thumbs || [], images: cur.images || 0, files: cur.count || 0, legacy: true } } : {};
  const u = await db.collection('requests').updateOne(filter, { $set: { [P('results')]: { ...summary, at: now }, ...legacySent, updatedAt: now } });
  if (!u.modifiedCount || !cur) return null;
  if (!(summary.round > (cur.round || 0) || summary.count > (cur.count || 0))) return null;
  const added = Math.max(0, summary.count - (cur.count || 0));
  // 올린 사람 = 담당 팀이 열었으면 그 사람, 아니면(드롭박스에 직접 넣은 걸 요청자가 열어서 잡힘) 비워 둠
  const ev = await logEvent(db, r._id, 'results', session?.isAdmin ? session : null, { round: summary.round, count: summary.count, added, upload: true, ...(isSplit(r) ? { team: tk || teamsOf(r)[0] } : {}) });
  return { round: summary.round, added, eventId: String(ev._id) };
}

/* 아직 안 보낸 차수의 파일인지 (12-09) — 요청자 · 그 밖의 직원에게는 [보내기] 전 파일을 안 보임. rel = '2차완성본/a.png' */
export function unsentRel(r, rel) {
  const seg = String(rel || '').split('/');
  if (isCoTrack(r, seg[0])) { const m = (seg[1] || '').match(ROUND_RE); return !!m && Number(m[1]) > sentRound(trackR(r, seg[0])); } // 협업 요청의 함께하는 팀 폴더 (12-10)
  const m = seg[0].match(ROUND_RE);
  return !!m && Number(m[1]) > sentRound(r);
}

/* 화면으로 보낼 때: 작성자 id 대신 '내 요청인지'만
   12-09: 담당 팀이 아니면 올려 두고 아직 안 보낸 차수(results)는 빼고 보낸 것(sent)까지만 — [보내기] 전에는 요청자에게 안 보이게 */
export function publicRequest(r, uid, admin = false) {
  const { _id, by, editedBy, folder, ownerId, ...rest } = r;
  if (!admin && r.sent && (r.results?.round || 0) > (r.sent.n || 0)) {
    rest.results = { round: r.sent.n || 0, count: r.sent.files || 0, at: r.sent.at || '', thumbs: r.sent.thumbs || [], images: r.sent.images || 0 };
  }
  // 협업 요청의 함께하는 팀(tk.<팀>)도 같은 방식으로 (12-10)
  if (!admin && r.tk) {
    rest.tk = Object.fromEntries(Object.entries(r.tk).map(([t, x]) => [t, x?.sent && (x.results?.round || 0) > (x.sent.n || 0)
      ? { ...x, results: { round: x.sent.n || 0, count: x.sent.files || 0, at: x.sent.at || '', thumbs: x.sent.thumbs || [], images: x.sent.images || 0 } } : x]));
  }
  // ownerId 는 내려보내지 않고 '내 요청인지'만. 소식 태그 기본값(요청자)을 위해 요청자 계정 id 는 따로 ownerRef 로
  return { id: _id, ...rest, mine: !!uid && ownerId === uid, ownerRef: ownerId || '', hasFolder: !!folder };
}

/* 전달 사항 게시글에 붙인 캡처 · 파일을 요청 폴더 '요청사항'으로 옮김: 전달사항_01.png … (요청서 첨부와 같은 방식). 붙은 id 목록을 돌려줌 */
export async function attachPostFiles(db, r, ids, uid) {
  if (!ids.length || !r.folder) return ids;
  const st = store();
  const dir = join(r.folder, REQ_DIR);
  const last = await db.collection('files').find({ requestId: r._id, role: 'fb' }, { projection: { seq: 1 } }).sort({ seq: -1 }).limit(1).next();
  let n = last?.seq || 0;
  const files = (await db.collection('files').find({ _id: { $in: ids } }).toArray()).sort((a, b) => ids.indexOf(a._id) - ids.indexOf(b._id));
  const ok = [];
  for (const f of files) {
    if (!f.uploaded || f.requestId || f.by !== uid) continue;
    n++;
    let p = f.path;
    try { p = await st.move(f.path, join(dir, attachName('fb', n, f.name, f.type))); } catch (e) { console.error('[files] 이동 실패', f._id, e?.message); }
    await db.collection('files').updateOne({ _id: f._id }, { $set: { requestId: r._id, role: 'fb', seq: n, path: p } });
    ok.push(f._id);
  }
  return ok;
}

/* 제출 전 올렸다가 버려진 파일 정리 (14일 지난 것, 6시간에 한 번) */
const g = globalThis;
export async function cleanupTemp(db) {
  if (g.__drqCleanAt && Date.now() - g.__drqCleanAt < 6 * 3600_000) return;
  g.__drqCleanAt = Date.now();
  const old = new Date(Date.now() - 14 * 86400_000).toISOString();
  const stale = await db.collection('files').find({ requestId: null, createdAt: { $lt: old } }).limit(200).toArray();
  for (const f of stale) {
    try { await store().remove(f.path); } catch {}
    await db.collection('files').deleteOne({ _id: f._id });
  }
  await store().sweepParts();
  if (stale.length) console.log(`[files] 임시 업로드 ${stale.length}건 정리`);
}
