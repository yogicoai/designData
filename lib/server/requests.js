/* 요청서 검증 · 첨부 파일 정리 · 드롭박스 요청 폴더 관리 */
import crypto from 'node:crypto';
import { DEPTS, LEAD, STATUS_KEYS, MAX_IMG, TEAM_MAP, MAX_TEAMS, fileIdsIn } from '../shared/constants.js';
import { formOf, heroOn } from '../shared/forms.js';
import { josa } from '../shared/josa.js';
import { shopImg } from '../shared/shop.js';
import { cleanMarks, refSrcOk } from '../shared/marks.js';
import { MAX_FILES } from '../shared/files.js';
import { bizDays, kstToday } from '../shared/dates.js';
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
export async function fileInfos(db, refs, { rid = '', uid, isAdmin = false }) {
  if (!refs.length) return [];
  const list = await db.collection('files').find({ _id: { $in: refs.map((x) => x.id) }, uploaded: true }).toArray();
  const ok = new Map(list.filter((f) => (f.requestId ? f.requestId === rid : f.by === uid || isAdmin)).map((f) => [f._id, { id: f._id, name: f.name, size: f.size, type: f.type }]));
  const gone = refs.filter((x) => !ok.has(x.id));
  if (gone.length) throw new Invalid(`첨부 파일을 찾을 수 없어요: ${gone.map((x) => x.name || '이름 없음').slice(0, 3).join(', ')}. 빼고 다시 올려 주세요.`);
  return refs.map((x) => ok.get(x.id));
}

/* 대표 상품 [{ name, color, code }] (12-07) — 빈 줄은 버리고, 이름 없이 색상 · 품번만 적은 줄은 막음.
   값이 아예 없으면(고치기 전에 열어 둔 예전 화면) 원래 것을 그대로 둠 */
function heroRefs(v, orig, max) {
  if (v === undefined) return orig?.products || [];
  const list = (Array.isArray(v) ? v : [])
    .map((x) => {
      const p = { name: str(x?.name, 100), color: str(x?.color, 60), code: str(x?.code, 500) };
      const img = shopImg(x?.img); // 자사몰 상품 사진(12-08) — 자사몰 · Cafe24 그림 주소만, 없으면 칸을 안 둠
      return img ? { ...p, img } : p;
    })
    .filter((x) => x.name || x.color || x.code);
  if (list.some((x) => !x.name)) throw new Invalid('대표 상품 이름이 빠진 줄이 있어요.');
  return list.slice(0, max);
}

/* 요청할 팀: teams(1~2개, 먼저 고른 팀이 주 팀) — 예전 화면처럼 team 하나만 와도 받음 */
function cleanTeams(b) {
  const raw = Array.isArray(b.teams) && b.teams.length ? b.teams : [b.team];
  const list = [...new Set(raw.map((x) => str(x, 20)).filter(Boolean))];
  if (!list.length || list.some((k) => !TEAM_MAP[k])) throw new Invalid('요청할 팀(디자인 · VMD · 개발)을 골라 주세요.');
  if (list.length > MAX_TEAMS) throw new Invalid(`요청할 팀은 ${MAX_TEAMS}팀까지 고를 수 있어요.`);
  return list;
}

/* 요청서 본문 검증 — 화면의 검사 규칙과 같음(항목은 팀별 양식). orig 가 있으면 수정 */
export function cleanRequest(body, orig) {
  const b = body || {};
  const teams = cleanTeams(b);
  const cfg = formOf(teams[0]);
  const d = {
    team: teams[0],
    teams,
    place: cfg.place ? str(b.place, 200) : '',
    dept: str(b.dept, 40),
    name: str(b.name, 60),
    title: str(b.title, 200),
    type: str(b.type, 60),
    channels: cfg.chips ? (Array.isArray(b.channels) ? b.channels : []).filter((c) => cfg.chips.options.includes(c)) : [],
    channelEtc: str(b.channelEtc, 100),
    goal: str(b.goal, 3000),
    target: str(b.target, 300),
    plan: str(b.plan, 60000),
    planHtml: cleanHtml(String(b.planHtml || '').slice(0, 2_000_000)),
    copy: cfg.copy ? str(b.copy, 6000) : '',
    items: (cfg.step3 && Array.isArray(b.items) ? b.items : []).slice(0, 50).map((x) => ({
      kind: str(x?.kind, 60),
      size: str(x?.size, 120),
      qty: Math.min(99, Math.max(1, parseInt(x?.qty) || 1)),
      note: str(x?.note, 300),
    })).filter((x) => x.kind),
    refImages: [...new Set((Array.isArray(b.refImages) ? b.refImages : []).filter((x) => /^[a-f0-9]{24}$/.test(x)))].slice(0, MAX_IMG),
    refFiles: fileRefs(b.refFiles, orig), // 그 밖의 파일 — 부르는 쪽이 fileInfos() 로 이름 · 크기를 채움
    draft: date(b.draft),
    live: date(b.live),
    urgent: str(b.urgent, 2000),
    meet: !!b.meet,
    files: str(b.files, 4000),
    ref: str(b.ref, 4000),
  };
  d.marks = cleanMarks(b.marks, refSrcOk(d.refImages)); // 첨부 이미지 위 위치 표시 (12-02)
  d.assignee = TEAM_MAP[d.team].person; // 주 팀의 담당자 — 디자인팀이 처리 화면에서 바꾸면 그쪽이 우선
  if (!DEPTS.includes(d.dept)) throw new Invalid('요청 부서를 선택해 주세요.');
  if (!d.name) throw new Invalid('요청자를 선택해 주세요.');
  if (!d.title) throw new Invalid('프로젝트명을 적어 주세요.');
  if (!cfg.types.includes(d.type)) throw new Invalid('요청 유형을 하나 골라 주세요.');
  if (cfg.place && !d.place) throw new Invalid(`${josa(cfg.place.label, '을')} 적어 주세요.`);
  if (cfg.goal && !d.goal) throw new Invalid(`${josa(cfg.goal.label, '을')} 적어 주세요.`); // 디자인 · VMD 는 칸 없음 (12-08)
  // 대표 상품 — 프로모션 · 이벤트 유형만, 꼭 한 줄 이상 (12-07). 다른 유형이면 비움.
  // 예전 화면(값 없음)이 유형은 그대로 두고 고칠 때만 원래 것 그대로 두고 묻지 않음 — 그 화면엔 칸이 없어서
  const hero = heroOn(cfg, d.type);
  d.products = hero ? heroRefs(b.products, orig, cfg.hero.max) : [];
  const legacy = !!orig && b.products === undefined && orig.type === d.type;
  if (hero && !d.products.length && !legacy) throw new Invalid(`${josa(cfg.hero.label, '을')} 하나 이상 적어 주세요.`);
  if (!d.plan) throw new Invalid(`${josa(cfg.plan.label, '을')} 적어 주세요.`);
  if (cfg.step3 && !d.items.length) throw new Invalid(`${josa(cfg.items.label, '을')} 하나 이상 추가해 주세요.`);
  if (d.items.some((x) => !cfg.kmap[x.kind])) throw new Invalid(`${cfg.items.label} 종류가 올바르지 않아요.`);
  if (d.channels.includes('기타') && !d.channelEtc) throw new Invalid(`기타 ${cfg.chips?.label || ''} 이름을 적어 주세요.`);
  if (!d.channels.includes('기타')) d.channelEtc = '';
  if (!d.live) throw new Invalid(`${josa(cfg.live.label, '을')} 골라 주세요.`);
  const liveChanged = !orig || d.live !== orig.live;
  if (liveChanged && d.live < kstToday()) throw new Invalid(`${cfg.live.short} 날짜는 오늘 이후로 골라 주세요.`);
  if (d.draft && d.draft > d.live) throw new Invalid(`${josa(cfg.draft.label, '은')} ${cfg.live.short} 날짜보다 앞이어야 해요.`);
  const n = bizDays(d.live);
  if (liveChanged && n != null && n >= 0 && n < LEAD && !d.urgent) throw new Invalid('일정이 촉박한 이유를 적어 주세요.');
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
    refImages: [...new Set((Array.isArray(b.refImages) ? b.refImages : []).filter((x) => /^[a-f0-9]{24}$/.test(x)))].slice(0, MAX_IMG),
    refFiles: fileRefs(b.refFiles, orig), // 그 밖의 파일 — 부르는 쪽이 fileInfos() 로 이름 · 크기를 채움
    draft: '',
    live: date(b.live),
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
  if (!d.live) throw new Invalid('완료 요청 날짜를 골라 주세요.');
  if ((!orig || d.live !== orig.live) && d.live < kstToday()) throw new Invalid('완료 요청 날짜는 오늘 이후로 골라 주세요.');
  return d;
}

export function cleanReview(b) {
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
  if (d.draft && d.live && d.draft > d.live) throw new Invalid('시안일은 라이브 날짜보다 앞이어야 해요.');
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

/* 요청서가 쓰는 파일들을 요청 폴더의 '요청사항'으로 옮기고 이름을 붙임 (기획안_01, 레퍼런스_01, 첨부_01 …).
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
    const role = (r.refImages || []).includes(f._id) ? 'ref' : att.includes(f._id) ? 'att' : 'plan';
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

/* 결과물 목록 (드롭박스 폴더를 그대로 읽음 — 디자이너가 폴더에 직접 넣은 파일도 보임) */
const IMG_EXT = /\.(png|jpe?g|gif|webp)$/i;
export async function listResults(r) {
  if (!r.folder) return { rounds: [], latest: 0 };
  const out = join(r.folder, OUT_DIR);
  const ents = await store().list(out, { recursive: true });
  const groups = new Map();
  const group = (name) => {
    if (!groups.has(name)) { const m = name.match(ROUND_RE); groups.set(name, { name, n: m ? Number(m[1]) : null, files: [] }); }
    return groups.get(name);
  };
  for (const e of ents) {
    const seg = e.rel.split('/');
    if (e.folder) { if (seg.length === 1) group(seg[0]); continue; }
    const g = seg.length === 1 ? group('') : group(seg[0]);
    g.files.push({ p: e.rel, name: seg.length === 1 ? seg[0] : seg.slice(1).join('/'), size: e.size || 0, modified: e.modified || '', image: IMG_EXT.test(e.rel) });
  }
  const rounds = [...groups.values()]
    .map((g) => ({ ...g, files: g.files.sort((a, b) => a.name.localeCompare(b.name, 'ko', { numeric: true })) }))
    .sort((a, b) => (b.n ?? -1) - (a.n ?? -1) || a.name.localeCompare(b.name, 'ko'));
  const latest = Math.max(0, ...rounds.filter((g) => g.n).map((g) => g.n));
  return { rounds, latest };
}

/* 목록에 띄울 요약 (몇 차 완성본까지 올라왔는지) — 바뀌었을 때만 저장.
   완성본이 늘었으면 진행 이력에 남기고 요청자에게 알림 (앱으로 올렸든 드롭박스 폴더에 직접 넣었든, 누가 이 요청을 열어 본 순간 잡힘).
   여럿이 동시에 열어도 한 번만 남도록 '이전 값이 그대로일 때만' 저장. 예전 요청의 첫 집계(results 없음)는 기준만 잡고 알리지 않음.
   늘었으면 { round, added } 를 돌려줌 → 라우트가 응답 뒤에 요청자 알림을 보냄 */
export async function saveResultSummary(db, r, res, session) {
  const withFiles = res.rounds.filter((g) => g.files.length);
  const summary = { round: Math.max(0, ...withFiles.filter((g) => g.n).map((g) => g.n)), count: withFiles.reduce((s, g) => s + g.files.length, 0) };
  // 피드 카드 미리보기: 최신 차수 이미지 4장까지 (12-02 '완성본을 이미지로 바로 확인')
  const latestGroup = withFiles.find((g) => g.n === summary.round) || withFiles[0];
  const imgs = (latestGroup?.files || []).filter((f) => f.image);
  summary.thumbs = imgs.slice(0, 4).map((f) => f.p);
  summary.images = imgs.length;
  const cur = r.results;
  const sameThumbs = cur && JSON.stringify(cur.thumbs || null) === JSON.stringify(summary.thumbs);
  if (cur && cur.round === summary.round && cur.count === summary.count && sameThumbs) return null;
  const now = new Date().toISOString();
  const filter = cur ? { _id: r._id, 'results.round': cur.round, 'results.count': cur.count } : { _id: r._id, results: { $exists: false } };
  const u = await db.collection('requests').updateOne(filter, { $set: { results: { ...summary, at: now }, updatedAt: now } });
  if (!u.modifiedCount || !cur) return null;
  if (!(summary.round > (cur.round || 0) || summary.count > (cur.count || 0))) return null;
  const added = Math.max(0, summary.count - (cur.count || 0));
  // 올린 사람 = 담당 팀이 열었으면 그 사람, 아니면(드롭박스에 직접 넣은 걸 요청자가 열어서 잡힘) 비워 둠
  const ev = await logEvent(db, r._id, 'results', session?.isAdmin ? session : null, { round: summary.round, count: summary.count, added });
  return { round: summary.round, added, eventId: String(ev._id) };
}

/* 화면으로 보낼 때: 작성자 id 대신 '내 요청인지'만 */
export function publicRequest(r, uid) {
  const { _id, by, editedBy, folder, ownerId, ...rest } = r;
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
