'use client';
/* 프로젝트 요청서 작성 · 수정 — 한 단계씩 넘기며 쓰기 (2026-12-04 피드백: "어렵게 느끼지 않게 step by step 으로")
   팀 → 기본 정보 → 산출물(개발은 없음, 12-09 기획 앞으로) → 기획(+ 참고 자료) → 일정 → 확인. 항목은 팀별 양식(lib/shared/forms.js)을 따른다.
   기획 단계(12-09) = 기획안 고정 칸(메인 타이틀 · 서브 타이틀 · 기간은 필수, 나머지 선택 — copy 글로 저장)
   + 대표 상품 아래 '기획안 · 원본 자료'(피그마 주소 = files 글 · [파일 첨부] = refFiles, 이미지도 파일 줄로) + 그 밖의 내용(자유 글, 선택, 양식 버튼 없음)
   + 참고 자료(레퍼런스 이미지 · 위치 표시 · 설명 — 예전 '자료' 단계를 합침). 개발은 기획안 칸이 없어 링크 · 파일도 예전처럼 참고 자료 안.
   대표 상품은 기획안 칸 하나(이름만, 예전 상품 줄 · 자사몰 읽기는 없앰).
   단계는 모두 그려 두고 하나만 보임 — 쓰던 내용 · 편집기가 그대로 남음. [다음]은 그 단계에서 빠진 칸만 알려 줌.
   고치기는 단계를 골라 다니며 [수정 저장] (확인 단계 없음) */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import RichEditor from './RichEditor';
import { Icon, RefImg } from './ui';
import { api, deleteFile } from '@/lib/client/api';
import { store, DRAFT_KEY, draftKey } from '@/lib/client/store';
import { DEPTS, MAX_IMG, MAX_TEAMS, TEAM_MAP, teamColor, fileIdsIn, teamsOf, dropOldTpl } from '@/lib/shared/constants';
import { MAX_FILES, isImageFile } from '@/lib/shared/files';
import { useAttach, attachOf, droppedFiles, busyText, FileRows } from './Attach';
import TeamPicker from './TeamPicker';
import { RefPicker } from './RefProjects';
import PopItems, { popBody, popLoad } from './PopItems';
import { PeriodCell, ListCell } from './CopyCells';
import MarkEditor, { MarksBlock, replaceMarks, startOf } from './MarkEditor';
import { chList } from '@/lib/shared/model';
import { formOf, sameCopy, typeOk, typeText, itemMiss, itemFixed, itemName, itemQty, storesText, splitStores, showCopy, dayText, heroText, chKind, chEtc, copyFields, copyJoin, COPY_ETC, copyOn, copyReq, copyMiss, splitOn, splitFields, splitMiss, byOf, hasDev, needsDev, chipApps, cleanChips, PAGE_URL, urlForm, urlFormReq } from '@/lib/shared/forms';
import { josa } from '@/lib/shared/josa';
import { bizDays, todayStr, fmt, pad } from '@/lib/shared/dates';

/* copy = 불러온 원래 글(그대로 두면 그대로 보냄) · cp = 기획안 고정 칸 { main, sub, … } (12-09) */
const EMPTY = { team: '', teams: [], place: '', dept: '', name: '', etc: false, title: '', type: '', typeEtc: '', channels: [], channelEtc: '', url: '', goal: '', target: '', copy: '', cp: {}, draft: '', live: '', urgent: '', meet: false, files: '', ref: '', refReqs: [] };
const TEXT_KEYS = ['place', 'title', 'typeEtc', 'channelEtc', 'url', 'goal', 'target', 'copy', 'draft', 'live', 'urgent', 'files', 'ref'];
const personLabel = (p) => `${p.name} ${p.title}`;
/* 임시저장에 적은 게 있는지 — 팀 · 요청 유형 · 노출 채널(대상 시스템)만 골라 두고 닫은 건 다음에 열 때 안 이어 씀
   (12-10 사용자: 처음 열었는데 부서가 골라져 있을 때가 있다 · 개발은 유형이 골라져 있었다). 고른 것은 적은 게 있을 때 같이 저장 · 되살림.
   요청자(부서 · 이름)는 저절로 채워지는 칸이라 안 셈 */
const DRAFT_TEXT = ['title', 'url', 'goal', 'target', 'copy', 'plan', 'live', 'draft', 'urgent', 'files', 'ref', 'place', 'channelEtc', 'typeEtc'];
// 기획 글은 planHtml 에만 남을 때가 있음(예전 양식을 걷어 낸 임시저장은 plan 을 비움) — 그 글자도 셈
const htmlText = (h) => String(h || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').trim();
const draftFilled = (d) => !!d && (DRAFT_TEXT.some((k) => String(d[k] || '').trim()) || !!htmlText(d.planHtml) || /<img/i.test(d.planHtml || '') || !!(d.items?.length || d.refImages?.length || d.refFiles?.length || d.refReqs?.length || d.products?.length));
let keySeq = 0;
const nextKey = () => 'k' + ++keySeq;
/* 기획안 필수 칸(디자인 메인 타이틀 · 서브 타이틀 · 기간 / VMD 행사 기간 · 최대 할인율) — 칸 id = 'cp-' + 칸 key */
const CP_REQ = [...new Set(['디자인', 'VMD'].flatMap((t) => formOf(t).copy.fields.filter((x) => x.req).map((x) => 'cp-' + x.k)))];
/* 빠진 칸 → 그 칸이 있는 단계 (순서 = 먼저 알려 줄 순서) */
const STEP_OF = { 'f-team': 'team', 'f-dept': 'base', 'f-name': 'base', 'f-title': 'base', 'f-type': 'base', 'f-place': 'base', 'f-channel-etc': 'base', 'f-url': 'base', items: 'items', 'f-goal': 'plan', 'cp-main': 'plan', 'cp-sub': 'plan', 'cp-period': 'plan', 'cp-hero': 'plan', 'f-plan': 'plan', 'f-ref': 'plan', ...Object.fromEntries(CP_REQ.map((k) => [k, 'plan'])), 'f-draft': 'date', 'f-live': 'date', 'f-urgent': 'date', 'f-agree': 'check' };
const ERR_ORDER = Object.keys(STEP_OF);

const stepsOf = (cfg, editing, split) => [
  { k: 'team', label: '팀', title: '어느 팀에 요청할까요?', hint: '두 팀이 같이 해야 하면 두 팀을 골라 주세요.\n먼저 고른 팀이 주 담당이고, 그 팀 양식으로 적어요.' },
  { k: 'base', label: '기본 정보', title: cfg.step1?.title || '어떤 작업인가요?', hint: cfg.intro },
  ...(cfg.step3 ? [{ k: 'items', label: cfg.items.label, title: cfg.step3.title, hint: cfg.step3.sub }] : []), // 12-09 사용자: 기본 정보 다음에 산출물
  { k: 'plan', label: cfg.step2.label || '기획', title: cfg.step2.title, hint: split ? cfg.split.sub : cfg.step2.sub },
  { k: 'date', label: '일정', title: cfg.step4.title || '언제까지 필요한가요?', hint: cfg.step4.sub }, // 12-09 '자료' 단계는 기획 단계 아래 '참고 자료'로 합침
  ...(editing ? [] : [{ k: 'check', label: '확인', title: '이대로 보낼까요?', hint: '고칠 곳이 있으면 [고치기]를 눌러 주세요.' }]),
];

/* 빠지거나 잘못된 칸 { 칸 id: 안내 } */
function problems({ f, items, cp, cpLoose, hasPlan, cfg, showEtc, orig, teams, agree, body }) {
  const t = (k) => String(f[k] || '').trim();
  const bad = {};
  if (!teamsOf(f).length) bad['f-team'] = '요청할 팀을 골라 주세요.';
  if (!f.dept) bad['f-dept'] = '부서를 골라 주세요.';
  if (!t('name')) bad['f-name'] = showEtc ? '이름과 직급을 적어 주세요.' : '요청자를 골라 주세요.';
  if (!t('title')) bad['f-title'] = '프로젝트 이름을 적어 주세요.';
  if (!f.type || !typeOk(cfg, f.type, orig)) bad['f-type'] = '요청 유형을 하나 골라 주세요.';
  else if (needsDev(cfg, f.type) && !hasDev(teams)) bad['f-type'] = '개발자를 협업에 추가해 주세요.'; // 프로모션 페이지 (12-09)
  if (cfg.place && !t('place')) bad['f-place'] = `${josa(cfg.place.label, '을')} 적어 주세요.`;
  if (cfg.chips && f.channels.includes('기타') && !t('channelEtc')) bad['f-channel-etc'] = `기타 ${cfg.chips.label} 이름을 적어 주세요.`;
  if (urlFormReq(cfg, f.type) && !t('url')) bad['f-url'] = PAGE_URL.miss; // 수정할 페이지 URL (12-10 개발 — '새 앱·도구 만들기'만 선택)
  if (cfg.goal && !t('goal')) bad['f-goal'] = `${josa(cfg.goal.label, '을')} 적어 주세요.`; // 디자인 · VMD 는 칸 없음 (12-08)
  // 기획안 필수 칸 (12-09 메인 타이틀 · 서브 타이틀 · 기간 + 개발이 함께하면 '개발팀에 맡길 일' — 쿠폰 번호 · 이벤트페이지 노출상품 URL 은 선택, 등록 시각만 남음).
  // 고치기에서 기획안 칸을 안 건드렸으면 원래도 필수였던 칸은 묻지 않음 — 예전 요청의 날짜만 바꾸는 수정 등.
  // 개발을 새로 넣었으면 새로 필수가 된 칸은 물음 (서버와 같은 규칙)
  if (cfg.copy) for (const x of cfg.copy.fields) {
    if (!copyReq(x, teams, f.type, items) || (cpLoose && copyReq(x, teamsOf(orig), orig?.type, orig?.items))) continue;
    const m = copyMiss(x, cp[x.k]);
    if (m) bad['cp-' + x.k] = m;
  }
  Object.assign(bad, splitMiss({ ...body, team: teams[0], teams }, orig)); // 디자인 + 개발 — 대표 상품 · 기획서 · 레퍼런스 (12-29)
  if (!hasPlan && !cfg.plan.optional) bad['f-plan'] = `${josa(cfg.plan.label, '을')} 적어 주세요.`; // 디자인 · VMD 는 필수 아님 (12-09)
  if (cfg.byStore) { // VMD — 제작물마다 매장 · 매장별 수량
    const m = items.length ? items.map((x) => itemMiss(cfg, popBody(x), orig?.items)).find(Boolean) : '제작물 종류를 하나 이상 골라 주세요.';
    if (m) bad.items = m;
  } else if (cfg.step3 && !items.length) bad.items = `${josa(cfg.items.label, '을')} 하나 이상 넣어 주세요.`;
  else if (cfg.step3 && items.some((x) => !x.kind)) bad.items = '종류를 고르지 않은 줄이 있어요.';
  const moved = !orig || f.live !== orig.live; // 날짜를 그대로 둔 수정은 지난 날짜여도 됨
  if (!f.live) bad['f-live'] = `${josa(cfg.live.label, '을')} 골라 주세요.`;
  else if (moved && f.live < todayStr()) bad['f-live'] = '오늘 이후 날짜를 골라 주세요.';
  if (cfg.draft.ask !== false && f.draft && f.live && f.draft > f.live) bad['f-draft'] = `${josa(cfg.draft.label, '은')} ${cfg.live.short} 날짜보다 앞이어야 해요.`;
  const bn = bizDays(f.live);
  if (moved && bn != null && bn >= 0 && bn < cfg.lead && !t('urgent')) bad['f-urgent'] = '촉박한 이유를 적어 주세요.';
  if (cfg.agree && !orig && !agree) bad['f-agree'] = '내용을 확인하고 체크해 주세요.';
  return bad;
}

/* 요청자 칸 = 로그인한 본인 (2026-12-01). 담당 팀은 다른 사람으로 바꿔 '대신 등록'할 수 있어서, 이미 고른 사람이 있으면 그대로 둠 */
function withMe(f, me) {
  if (!me?.label || !DEPTS.includes(me.dept)) return f;
  if (me.isAdmin && f.name) return f;
  return { ...f, dept: me.dept, name: me.label, etc: false };
}

function fromData(d) {
  const f = { ...EMPTY };
  if (DEPTS.includes(d.dept)) f.dept = d.dept;
  f.name = d.name || '';
  for (const k of TEXT_KEYS) if (d[k] != null) f[k] = String(d[k]);
  f.teams = teamsOf(d); // 두 팀까지 — 먼저 고른 팀(주 팀)의 양식
  f.team = f.teams[0] || '';
  const cfg = formOf(f.team);
  f.type = cfg.types.includes(d.type) || cfg.typesOld?.includes(d.type) ? d.type : ''; // 예전 VMD 유형 — 그 요청을 고칠 때만 칩으로 보임 (12-11)
  f.channels = cleanChips(cfg.chips, d.channels); // 예전 값(legacy) · dash 화면 이름도 그대로 (12-10)
  f.meet = !!d.meet;
  f.refReqs = Array.isArray(d.refReqs) ? d.refReqs.filter((x) => typeof x === 'string') : []; // 참고 프로젝트 (12-11)
  f.cp = copyFields(cfg.copy, f.copy); // 저장된 글 → 기획안 고정 칸 (12-09)
  return f;
}

/* 기획안 칸 높이 = 글 길이만큼 (field-sizing 을 모르는 브라우저만) */
const fitTa = (el) => {
  if (!el || el.offsetParent === null || (typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content'))) return;
  el.style.height = 'auto';
  el.style.height = Math.min(360, el.scrollHeight + el.offsetHeight - el.clientHeight) + 'px';
};

export default function RequestForm({ active, openN, me, roster, rows, rowMap, editing, seed, onBack, onHas, onCancelEdit, onEditSaved, onSent, onToQuick, toast, onZoom }) {
  const dkey = useMemo(() => draftKey(DRAFT_KEY, me.uid), [me.uid]); // 사람마다 (12-10)
  const [f, setF] = useState(EMPTY);
  const [items, setItems] = useState([]);
  const at = useAttach({ role: 'ref', toast }); // 첨부 = 이미지(썸네일 · 위치 표시) + 그 밖의 파일(줄)
  const [hasPlan, setHasPlan] = useState(false); // 기획안에 글이 있는지 (편집기는 state 밖이라 따로 셈)
  const [planImg, setPlanImg] = useState(false); // 글 없이 이미지만 넣은 기획서도 받음 (디자인 + 개발, 12-29)
  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState(0); // 지금까지 가 본 단계 — 여기까지만 눌러서 건너뛸 수 있음
  const [dir, setDir] = useState(''); // 화면이 넘어가는 방향 '' | 'back'
  const [errs, setErrs] = useState({});
  const [msg, setMsg] = useState(''); // 보내지 못한 까닭
  const [busy, setBusy] = useState(false);
  const edRef = useRef(null);
  const ready = useRef(false);
  /* 지금 칸에 들어 있는 내용이 누구 것인지: undefined=아직 안 채움, null=새 요청서, 'r..'=그 요청 수정 중.
     수정 저장 직후 editing 이 null 로 바뀌는 순간에도 수정 내용이 새 요청 임시저장을 덮지 않게 한다. */
  const formFor = useRef(undefined);
  const bodyRef = useRef(null);
  const fileRef = useRef(null);
  const [over, setOver] = useState(false);
  const heroRef = useRef(null); // '대표 상품' 칸의 [상품 이미지 첨부]
  const srcRef = useRef(null); // '기획안 · 원본 자료' 칸의 [파일 첨부]
  const [srcOver, setSrcOver] = useState(''); // 파일을 끌고 온 줄 — 'src'(기획안 · 원본 자료) · 'hero'(대표 상품)
  const [marks, setMarks] = useState([]); // 첨부 이미지 위 '이 부분' 표시 (12-02)
  const [marking, setMarking] = useState(null);
  const [agree, setAgree] = useState(false); // 보내기 전 확인 체크 (VMD — 임시저장엔 안 남김)
  const [shops, setShops] = useState([]); // 운영 매장 이름 (VMD 매장 고르기, /api/stores)
  const stores = useMemo(() => splitStores(shops), [shops]);

  const cfg = formOf(f.team);
  /* 기획안 고정 칸 (12-09) — 예전 자유 글(COPY_ETC)은 불러온 글에 있을 때만 한 줄 더.
     예전 화면 상태(고치는 중 코드가 바뀐 7200)엔 cp 가 없고 copy 에 쓰던 글이 있음 → 그 글을 칸으로 나눠 씀(쓰던 글이 안 사라지게) */
  const cpInit = copyFields(cfg.copy, f.copy);
  const cp = f.cp || cpInit;
  const cpShown = cfg.copy ? [...cfg.copy.fields.filter((x) => copyOn(x, teamsOf(f), cp, f.type, items)), ...(cp.etc || cpInit.etc ? [COPY_ETC] : [])] : []; // '개발팀에 맡길 일'은 개발이 함께할 때만 · 쿠폰 번호 · 이벤트페이지 노출상품 URL 은 프로모션 페이지일 때만
  const cpHas = Object.values(cp).some((v) => String(v || '').trim());
  const cpSame = copyJoin(cfg.copy, cp) === copyJoin(cfg.copy, cpInit); // 기획안 칸을 안 건드림(불러온 그대로)
  const cpLoose = !!editing && sameCopy(formOf(editing.orig.team).copy, cfg.copy) && cpSame; // 고치기 · 같은 양식 · 칸 그대로일 때만 필수 칸을 안 물음
  const heroImgs = cfg.heroImages ? at.imgs.filter((x) => x.hero) : []; // 대표 상품 이미지 (12-29) — 나머지가 레퍼런스
  const refImgs = cfg.heroImages ? at.imgs.filter((x) => !x.hero) : at.imgs;
  const src = (cfg.copy && cfg.source) || null; // 기획안 · 원본 자료 칸(디자인 · VMD, 12-09) — 개발은 예전처럼 참고 자료 안에 링크 · 파일
  // 고른 팀 목록 — 예전 임시저장·화면 상태엔 teams 가 없을 수 있어 team 으로 채움 (12-02: 고치는 중 열려 있던 화면이 멈춘 적 있음)
  const fTeams = teamsOf(f);
  const deptList = roster.filter((p) => p.team === f.dept);
  const inList = deptList.some((p) => personLabel(p) === f.name);
  const showEtc = !!f.dept && (f.etc || (!!f.name && !inList));
  const nameSelVal = showEtc ? '__etc' : inList ? f.name : '';

  const split = splitOn(cfg, fTeams); // 디자인 + 개발 — 기획 단계를 팀별로 나눔 (12-29)
  const steps = stepsOf(cfg, !!editing, split);
  const cur = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;
  const all = problems({ f, items, cp, cpLoose, hasPlan, cfg, showEtc, orig: editing?.orig, teams: fTeams, agree,
    body: { copy: copyJoin(cfg.copy, cp), plan: hasPlan || planImg ? '글' : '', files: f.files, refFiles: at.files, ref: f.ref || (refImgs.length ? '이미지' : '') } });
  const badStep = (k) => Object.keys(all).some((x) => STEP_OF[x] === k);
  const firstBad = steps.findIndex((s) => badStep(s.k));
  const reach = firstBad < 0 ? steps.length - 1 : firstBad; // 빠진 칸 없이 채운 데까지
  // 적은 게 있는지 — 팀 · 요청 유형 · 노출 채널(대상 시스템)만 고른 건 안 셈(12-10). 고른 것은 적은 게 있을 때 같이 저장됨
  const dirty = !!(f.title.trim() || (f.url || '').trim() || f.goal.trim() || f.target.trim() || cpHas || f.live || f.draft || f.files.trim() || f.ref.trim() || f.typeEtc?.trim() || f.channelEtc?.trim() || f.place?.trim() || items.length || at.imgs.length || at.files.length || (f.refReqs || []).length || hasPlan);

  /* 입력값 → 저장할 요청서 본문 */
  const readForm = useCallback(() => {
    const ed = edRef.current;
    // 기획안 칸 → 글. 칸을 안 건드렸으면 원래 글 그대로(예전 글 모양을 지키고, 진행 기록에 '수정'이 안 남게)
    const copy = !cfg.copy ? '' : cpSame ? f.copy.trim() : copyJoin(cfg.copy, cp);
    return {
      team: f.team, teams: fTeams, place: cfg.place ? f.place.trim() : '', dept: f.dept, name: f.name.trim(), title: f.title.trim(), type: f.type, typeEtc: cfg.typeEtcPh && f.type === '기타' ? (f.typeEtc || '').trim() : '',
      channels: cfg.chips ? f.channels : [], channelEtc: cfg.chips ? f.channelEtc.trim() : '', url: (f.url || '').trim(),
      goal: f.goal.trim(), target: f.target.trim(), plan: ed ? ed.getText() : '', planHtml: ed ? ed.getHtml() : '', copy,
      items: cfg.byStore ? items.map(popBody) : cfg.step3 ? items.map((x) => ({ kind: x.kind, size: (x.size || '').trim(), qty: Number(x.qty) || 1, note: (x.note || '').trim() })) : [],
      // 예전 대표 상품 줄(products)은 안 보냄 — 서버가 고치는 요청의 원래 값을 그대로 둠 (12-09)
      refImages: at.imgs.filter((x) => x.id).map((x) => x.id),
      refFiles: at.files.filter((x) => x.id).map(({ id, name, size }) => ({ id, name, size })),
      ...(cfg.heroImages ? { heroImages: heroImgs.filter((x) => x.id).map((x) => x.id) } : {}),
      marks: marks.filter((m) => at.imgs.some((x) => x.id && '/api/files/' + x.id === m.src)),
      draft: f.draft, live: f.live, urgent: f.urgent.trim(), meet: f.meet, files: f.files.trim(), ref: f.ref.trim(),
      ...(cfg.refProjects ? { refReqs: f.refReqs || [] } : {}), // 참고 프로젝트 — 양식에 있을 때만 보냄(안 보내면 서버가 원래 값 그대로, 12-11)
    };
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [f, items, at.imgs, at.files, marks, cfg]);

  const saveDraft = useCallback(() => {
    if (!ready.current || formFor.current !== null || !dkey) return;
    if (!dirty) store.del(dkey);
    else store.set(dkey, readForm());
  }, [readForm, dirty, dkey]);

  useEffect(() => { saveDraft(); }, [saveDraft]);

  const planNow = () => { setHasPlan(!!edRef.current?.getText()); setPlanImg(!!fileIdsIn(edRef.current?.getHtml()).length); };
  function fill(d) {
    setF(fromData(d));
    const c = formOf(teamsOf(d)[0]);
    // 매장별 양식(VMD)이면 임시저장에 남은 예전 양식 종류는 뺌 — 고치는 요청에 있던 줄은 그대로 보여 줌
    setItems((d.items || []).filter((x) => editing || !c.byStore || c.kmap[x.kind]).map((x) => ({ ...(c.byStore || x.stores ? popLoad(x) : x), _k: nextKey() })));
    at.set(attachOf(d));
    setMarks(Array.isArray(d.marks) ? d.marks.map((m) => ({ ...m })) : []);
    const ed = edRef.current;
    if (d.planHtml) ed.setHtml(d.planHtml);
    else if (d.plan) ed.setPlain(d.plan);
    else ed.clear();
    planNow();
  }
  function clearAll() {
    setF(EMPTY); setItems([]); at.clear(); setMarks([]); setErrs({}); setMsg(''); setAgree(false);
    edRef.current?.clear();
    setHasPlan(false);
    setPlanImg(false);
  }

  /* 처음 열 때 · 수정 시작/끝날 때 */
  useEffect(() => {
    ready.current = false;
    clearAll();
    if (editing) {
      fill(editing.orig);
      formFor.current = editing.id;
      setStep(1); // 팀은 잘 안 바뀌니 기본 정보부터
      setSeen(99); // 고치기는 모든 단계를 바로 골라 다님
    } else {
      const s0 = dkey ? store.get(dkey) : null;
      // 예전 [기획안 양식 넣기]로 넣고 손대지 않은 양식 글은 빼고 엶 (12-09 — 버튼을 없앰)
      const tidy = s0?.planHtml ? dropOldTpl(s0.planHtml) : null;
      const s = tidy != null && tidy !== s0.planHtml ? { ...s0, planHtml: tidy, plan: '' } : s0;
      if (draftFilled(s)) {
        fill(s);
        const f0 = withMe(fromData(s), me);
        // 예전 화면(12-07 ~ 12-08)의 대표 상품 줄이 임시저장에 남아 있으면 기획안 '대표 상품' 칸으로 (상품명 · 색상만)
        const old = heroText(Array.isArray(s.products) ? s.products.filter((x) => x?.name) : []);
        if (old && !f0.cp.hero) f0.cp = { ...f0.cp, hero: old };
        setF(f0);
      } else setF(withMe(EMPTY, me));
      formFor.current = null;
      setStep(0);
      setSeen(0);
    }
    const t = setTimeout(() => { ready.current = true; }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  /* 고르는 화면에서 들어올 때 — 쓰던 내용이 있으면 아직 안 채운 단계부터 */
  useEffect(() => {
    if (active) { setMsg(''); setErrs({}); }
    if (active && !editing) { setDir(''); setStep(dirty ? reach : 0); setSeen((v) => (dirty ? Math.max(v, reach) : 0)); }
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [active]);

  /* 매장 고르기(VMD) = 지금 운영 중인 매장 (12-11) — 창을 열 때마다 서버에 물어봄(서버가 10분 기억). 못 받으면 forms.js 이름 그대로 */
  useEffect(() => {
    if (!active) return;
    let off = false;
    api('/api/stores').then((j) => { if (!off && j?.stores?.length) setShops(j.stores); }).catch(() => {});
    return () => { off = true; };
  }, [active]);

  /* 간단 요청에서 옮겨 온 내용 */
  useEffect(() => {
    if (!seed) return;
    if (seed.teams?.length) changeTeams(seed.teams);
    if (seed.title) setF((c) => ({ ...c, title: c.title || seed.title }));
    if (seed.url) setF((c) => ({ ...c, url: c.url || seed.url })); // 간단 요청에 적은 수정할 페이지 URL (12-10)
    const ed = edRef.current;
    if (seed.text && ed && !ed.getText()) { ed.setPlain(seed.text); planNow(); }
    setStep(seed.teams?.length ? 1 : 0);
    setSeen(seed.teams?.length ? 1 : 0);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [seed?.n]);

  useEffect(() => { if (!editing) onHas?.(dirty); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dirty, editing]);
  /* 팝업을 새로 열 때 · 닫을 때 — 팀 · 유형 · 채널만 골라 두고 닫았으면 그것도 비우고 첫 단계부터 (처음엔 늘 아무것도 안 골라진 채로) */
  useEffect(() => {
    if (editing || dirty) return;
    if (teamsOf(f).length || f.type || f.channels?.length) setF((c) => ({ ...c, team: '', teams: [], type: '', channels: [] }));
    setStep(0);
    setSeen(0);
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [openN]);

  const set = (k, v) => { setF((c) => ({ ...c, [k]: v })); if (Object.keys(errs).length) setErrs({}); };
  const setCp = (k, v) => {
    setF((c) => ({ ...c, cp: { ...(c.cp || copyFields(formOf(c.team).copy, c.copy)), [k]: v } }));
    if (errs['cp-' + k]) setErrs((e) => { const n = { ...e }; delete n['cp-' + k]; return n; });
  };
  /* 파일 · 이미지를 넣으면 기획서 · 레퍼런스 빠짐 안내를 지움 (12-29) */
  useEffect(() => {
    setErrs((e) => { if (!e['f-plan'] && !e['f-ref']) return e; const n = { ...e }; delete n['f-plan']; delete n['f-ref']; return n; });
  }, [at.imgs.length, at.files.length]);
  /* 기획 단계가 보일 때 · 칸을 채워 넣었을 때(고치기 · 임시저장) 칸 높이 맞춤 */
  useEffect(() => {
    if (cur.k === 'plan') bodyRef.current?.querySelectorAll('.cp-row textarea').forEach(fitTa);
  }, [cur.k, f.cp]);


  /* ---------- 단계 넘기기 ---------- */
  function move(i, d) {
    setDir(d || (i < step ? 'back' : ''));
    setStep(i);
    setSeen((v) => Math.max(v, i));
    setMsg('');
    setTimeout(() => {
      bodyRef.current?.scrollTo({ top: 0 });
      document.getElementById('wz-h-' + steps[i]?.k)?.focus({ preventScroll: true });
    }, 0);
  }
  function showErr(bad) {
    setErrs(bad);
    const k = ERR_ORDER.find((x) => bad[x]);
    setTimeout(() => { const el = document.getElementById(k); el?.scrollIntoView({ block: 'center' }); el?.focus?.({ preventScroll: true }); }, 30);
  }
  function next() {
    const bad = Object.fromEntries(Object.entries(all).filter(([k]) => STEP_OF[k] === cur.k));
    if (Object.keys(bad).length) { showErr(bad); return; }
    setErrs({});
    move(step + 1);
  }
  function prev() {
    setErrs({});
    if (step > 0) move(step - 1); else if (!editing) onBack();
  }

  /* 팀을 바꾸면(주 팀 = 먼저 고른 팀) 그 팀 양식으로 — 새 팀에 없는 유형·채널은 비우고, 산출물은 종류만 다시 고르게 */
  function changeTeams(teams) {
    const team = teams[0] || '';
    if (!team || team === f.team) { setF((c) => ({ ...c, team, teams })); setErrs({}); return; } // 함께하는 팀만 바뀜 · 팀을 잠깐 비움 — 적은 건 그대로
    const nx = formOf(team);
    setF((c) => ({
      ...c, team, teams,
      type: nx.types.includes(c.type) ? c.type : '',
      channels: nx.chips?.options.length ? cleanChips(nx.chips, c.channels) : [],
    }));
    // 매장별 양식(VMD)의 제작물(stores 가 있음)과 다른 팀 산출물은 모양이 달라서 서로 안 옮김
    const keep = nx.step3 ? items.filter((x) => !!x.stores === !!nx.byStore) : items;
    const bad = nx.step3 && !nx.byStore ? keep.filter((x) => x.kind && !nx.kmap[x.kind]) : [];
    if (keep.length < items.length) {
      setItems(keep);
      toast('팀마다 산출물이 달라요. 산출물을 다시 골라 주세요.');
    } else if (bad.length) {
      setItems((c) => c.map((x) => (x.kind && !nx.kmap[x.kind] ? { ...x, kind: '' } : x)));
      toast(`팀마다 ${nx.items.label} 종류가 달라요. 비워진 줄은 종류를 다시 골라 주세요.`);
    }
    setErrs({});
  }

  /* 프로모션 페이지 [개발 함께 요청하기] — 두 팀이 다 찼으면 '팀' 단계로 (12-09) */
  function addDev() {
    const cur = teamsOf(f);
    if (hasDev(cur)) return;
    if (cur.length >= MAX_TEAMS) { toast('두 팀까지 고를 수 있어요.\n한 팀을 빼고 ‘개발’을 골라 주세요.'); move(0); return; }
    changeTeams([...cur, '개발']);
  }

  /* ---------- 산출물 ---------- */
  /* focus: 'qty' 수량 · 'note' 비고(직접 입력 — 무엇인지 적게) · false 옮기지 않음(여러 개를 연달아 고를 때) */
  function addItem(k, { note = '', focus = 'qty' } = {}) {
    const key = nextKey();
    setItems((c) => [...c, { _k: key, kind: k, size: cfg.kmap[k]?.size || '', qty: 1, note }]);
    setErrs({});
    const id = !k ? 'it-kind-' : focus === 'note' ? 'it-note-' : focus ? 'it-qty-' : '';
    if (id) setTimeout(() => document.getElementById(id + key)?.focus(), 0);
  }
  /* 이름이 있는 산출물 버튼 = 고르기 · 다시 누르면 빼기 (12-09) */
  const picked = (k) => items.some((x) => x.kind === k);
  function toggleItem(k) {
    if (picked(k)) { setItems((c) => c.filter((x) => x.kind !== k)); setErrs({}); }
    else addItem(k, { focus: false });
  }
  const pickBtn = (k, label) => {
    const on = picked(k);
    return <button key={k} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => toggleItem(k)}>{on ? '✓ ' : '+ '}{label}</button>;
  };
  /* 노출 채널별 줄 — 기본 정보에서 고른 순서가 아니라 채널 목록 순서로 */
  const pickChs = cfg.byChannel && cfg.chips ? cfg.chips.options.filter((c) => f.channels.includes(c)) : [];
  /* 대상 시스템 → dash 화면 · 앱 (개발, 12-10) — 사내 도구 · 앱 개발을 골랐을 때만 */
  const appList = chipApps(cfg.chips);
  const appsOn = !!cfg.chips?.apps && f.channels.some((c) => cfg.chips.apps.for.includes(c));
  const appNow = f.channels.find((c) => appList.includes(c)) || '';
  const chName = (c) => (c === '기타' && f.channelEtc.trim() ? `기타 (${f.channelEtc.trim()})` : c);
  /* 종류 고르기 목록 — 채널별로 묶어서 */
  const kindGroups = [];
  for (const x of cfg.kinds) {
    const g = x.ch || '그 밖의 산출물';
    const last = kindGroups[kindGroups.length - 1];
    if (last && last[0] === g) last[1].push(x); else kindGroups.push([g, [x]]);
  }
  const setItem = (key, patch) => setItems((c) => c.map((x) => (x._k === key ? { ...x, ...patch } : x)));
  const total = items.reduce((s, x) => s + (Number(x.qty) || 0), 0);
  const sendWord = cfg.send && fTeams.length === 1 ? cfg.send : '요청서 보내기';

  /* ---------- 첨부 ---------- */
  function removeImg(x) {
    at.removeImg(x, !editing);
    if (x.id) setMarks((c) => c.filter((m) => m.src !== '/api/files/' + x.id));
  }
  /* 참고 자료 칸에 놓은 것 — 디자인 · VMD 는 이미지가 아닌 파일이 위 '기획안 · 원본 자료' 칸 줄로 감 (같은 첨부 목록) */
  function addRef(list) {
    const arr = [...(list || [])];
    at.add(arr);
    if (src && arr.some((x) => !isImageFile(x))) toast(`이미지가 아닌 파일은 위 ‘${src.label}’에 넣었어요.`);
  }

  /* '대표 상품' 칸에 놓거나 붙인 것 — 이미지 = 상품 이미지, 그 밖의 파일 = '기획안 · 원본 자료' 줄 (12-29) */
  function addHero(list) {
    const arr = [...(list || [])];
    const rest = arr.filter((x) => !isImageFile(x));
    at.add(arr.filter(isImageFile), { hero: true });
    if (!rest.length) return;
    at.add(rest, { asFile: true });
    toast(`이미지가 아닌 파일은 ‘${src.label}’에 넣었어요.`);
  }

  /* 화면 캡처 붙여 넣기 (편집기 밖) — 어느 단계에서 붙여도 기획 단계에 들어감: 이미지 = '참고 자료', 그 밖의 파일 = '기획안 · 원본 자료'(개발은 모두 참고 자료) */
  useEffect(() => {
    if (!active || marking) return;
    const onPaste = (e) => {
      if (e.defaultPrevented) return;
      const files = [...(e.clipboardData?.files || [])];
      if (!files.length) return;
      e.preventDefault();
      if (cfg.heroImages && e.target?.id === 'cp-hero') { addHero(files); return; }
      at.add(files);
      const ref = split ? '‘레퍼런스 이미지’' : '‘참고 자료’';
      const where = !src || files.every(isImageFile) ? ref : files.some(isImageFile) ? `${ref} · ‘${src.label}’` : `‘${src.label}’`;
      toast(cur.k === 'plan' ? `붙인 파일은 ${where}에 넣었어요.` : `붙인 파일은 ‘기획’ 단계의 ${where}에 넣었어요.`);
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  });

  /* ---------- 일정 안내 ---------- */
  const n = bizDays(f.live);
  const LEAD = cfg.lead; // 기본 작업 기간 — VMD 10영업일 (12-11)
  const tight = n != null && n < LEAD;
  const L = cfg.live.short;
  const leadText = n == null
    ? `${L} 날짜를 고르면 남은 영업일을 알려 드려요.\n기본 작업 기간은 영업일 ${LEAD}일이에요.`
    : n < 0 ? `${L} 날짜가 이미 지났어요.\n날짜를 다시 확인해 주세요.`
    : tight ? `${L}까지 영업일 ${n}일 남았어요.\n기본 작업 기간(${LEAD}일)보다 짧아서 일정을 조율할 수 있어요.\n촉박한 이유를 적어 주세요.`
    : `${L}까지 영업일 ${n}일 남았어요.\n기본 작업 기간(${LEAD}일)이 충분해요.`;

  /* ---------- 보내기 · 저장 ---------- */
  async function send() {
    if (Object.keys(all).length) {
      const k = ERR_ORDER.find((x) => all[x]);
      const i = steps.findIndex((s) => s.k === STEP_OF[k]);
      if (i >= 0 && i !== step) move(i);
      showErr(all);
      return;
    }
    if (at.busy || edRef.current?.busy()) { toast('파일을 올리는 중이에요. 다 올라가면 다시 눌러 주세요.'); return; }
    const d = readForm();
    if (!d.channels.includes('기타')) d.channelEtc = '';
    d.items = d.items.filter((x) => x.kind);
    setBusy(true);
    setMsg('');
    try {
      if (editing) {
        await api(`/api/requests/${editing.id}`, { method: 'PATCH', body: { action: 'edit', data: d } });
        toast('저장했어요. 바뀐 항목은 진행 기록에 남았어요.');
        onEditSaved(editing.id);
      } else {
        const { request } = await api('/api/requests', { method: 'POST', body: d });
        if (dkey) store.del(dkey);
        ready.current = false;
        clearAll();
        setF(withMe(EMPTY, me));
        setStep(0);
        setSeen(0);
        setTimeout(() => { ready.current = true; }, 0);
        onSent(request);
      }
    } catch (err) {
      if (['invalid', 'forbidden', 'no_db'].includes(err?.code)) setMsg(err.message);
      else setMsg(editing ? '저장하지 못했어요. 잠시 후 다시 눌러 주세요.\n고친 내용은 화면에 그대로 있어요.' : '보내지 못했어요. 잠시 후 다시 눌러 주세요.\n쓴 내용은 그대로 있어요.');
    } finally {
      setBusy(false);
    }
  }
  const onSubmit = (e) => { e.preventDefault(); if (editing || last) send(); else next(); };

  function resetForm() {
    if (!window.confirm('쓰던 내용을 모두 지울까요?')) return;
    [...at.imgs.map((x) => x.id), ...at.files.map((x) => x.id), ...fileIdsIn(edRef.current?.getHtml())].forEach((id) => id && deleteFile(id));
    if (dkey) store.del(dkey);
    clearAll();
    setF(withMe(EMPTY, me));
    move(0, 'back');
    setSeen(0);
  }

  const okAt = (i) => i < reach && i < Math.max(seen, step); // 다 채우고 지나온 단계
  // noErr = 안내 글을 칸 안에서 따로 보여 줌(프로모션 페이지 '개발자를 협업에 추가' 상자가 빨개짐 — 같은 말이 두 번 안 나오게)
  const F = ({ id, cls = '', noErr = false, children }) => <div className={'f' + (cls ? ' ' + cls : '') + (errs[id] ? ' invalid' : '')}>{children}{errs[id] && !noErr && <span className="err">{errs[id]}</span>}</div>;
  /* 단계 한 화면 = 큰 질문 + 설명 + 칸 */
  const Pane = (k, body) => {
    const s = steps.find((x) => x.k === k);
    return (
      <section key={k} className={'wz-pane' + (dir === 'back' ? ' back' : '')} hidden={cur.k !== k} aria-labelledby={s ? 'wz-h-' + k : undefined}>
        {s && <header className="wz-head"><h3 id={'wz-h-' + k} tabIndex={-1}>{s.title}</h3>{s.hint && <p className="hint-long">{s.hint}</p>}</header>}
        {body}
      </section>
    );
  };

  /* 확인 단계에 보일 요약 */
  const chs = chList({ team: f.team, channels: f.channels, channelEtc: f.channelEtc }).join(', '); // 상세 · 엑셀과 같은 글 (dash 화면 '›', 12-10)
  const planText = cur.k === 'check' ? edRef.current?.getText() || '' : '';
  const planImgs = cur.k === 'check' ? fileIdsIn(edRef.current?.getHtml()).length : 0;
  const proxied = me.isAdmin && f.name && f.name !== me.label;
  const parts = split ? splitFields(cfg, cpShown) : null;
  const cpDone = (split ? [...parts.first, ...parts.rest, ...parts.dev] : cpShown).filter((x) => String(cp[x.k] || '').trim()); // 적은 기획안 칸
  const srcSum = src ? [at.files.length && `파일 ${at.files.length}개`, f.files.trim() && '링크 있음'].filter(Boolean).join(' · ') : ''; // 기획안 · 원본 자료
  /* VMD 확인 요약 (12-24 순서도 6단계) — 제작 · 발주에 필요한 것을 칸마다 한 줄. [고치기]는 단계마다 첫 줄에만('' = 버튼 없음) */
  const popSum = () => {
    const pop = items.map(popBody);
    const text = (x) => showCopy(x, String(cp[x.k]).trim());
    const cell = {
      hang: (x) => ['행잉 배너', <b>{`최대 할인율 ${text(x)}`}</b>],
      foot: (x) => [x.label, <b>{`${text(x).split('\n').filter((s) => s.trim()).length}줄`}</b>],
      when: (x) => [x.label, <b>{text(x)}</b>],
    };
    const etc = [srcSum && `${src.label} ${srcSum}`, refImgs.length && `이미지 ${refImgs.length}장`, marks.length && `위치 표시 ${marks.length}곳`, f.refReqs?.length && `참고 프로젝트 ${f.refReqs.length}개`, (planText || planImgs > 0) && `${cfg.plan.more} ${planText.length}자`].filter(Boolean);
    return [
      ['team', '팀', <><b>{fTeams.join(' + ')}</b><span>{fTeams.map((t) => TEAM_MAP[t].person).join(' · ')}</span></>],
      ['base', '프로젝트', <><b>{f.title}</b>{proxied && <span>{`요청자 ${f.name} (${f.dept})`}</span>}</>],
      ['type', '요청 유형', <b>{typeText({ type: f.type, typeEtc: f.type === '기타' ? f.typeEtc : '' })}</b>, ''],
      ...pop.flatMap((x, i) => [
        ['it' + i, pop.length > 1 ? `제작물 ${i + 1}` : '제작물', <><b>{itemName(x)}</b>{x.note && <span>{x.note}</span>}</>, i ? '' : 'items'],
        ['st' + i, '매장 · 규격 · 수량', itemFixed(x) ? <b>전매장 · 매장별 고정</b> : <><b>{`${x.size || '규격 미정'} · 합계 ${itemQty(x)}`}</b><span>{storesText(x)}</span></>, ''],
      ]),
      ...cpDone.map((x, i) => [x.k, ...(cell[x.k]?.(x) || [x.label, <span className="pre">{text(x)}</span>]), i ? '' : 'plan']),
      ...(etc.length ? [['etc', '첨부 · 참고', <span>{etc.join(' · ')}</span>, '']] : []),
      ['date', cfg.live.label, <div className={tight ? 'late' : ''}><b>{[dayText(f.live), n != null && n >= 0 && `영업일 ${n}일${tight ? ' (촉박)' : ''}`].filter(Boolean).join(' · ')}</b>{tight && f.urgent.trim() && <span>{` ${f.urgent.trim()}`}</span>}{f.meet && <span> · 미팅 희망</span>}</div>],
    ];
  };
  const sum = cur.k !== 'check' ? [] : cfg.byStore ? popSum() : [
    ['team', '팀', <><b>{fTeams.join(' + ')}</b><span>{fTeams.map((t) => TEAM_MAP[t].person).join(' · ')}</span></>],
    ['base', '작업', <><b>{f.title}</b><span>{[f.type, cfg.place && f.place, chs].filter(Boolean).join(' · ')}</span>{!!(f.url || '').trim() && <span className="clamp">{`${PAGE_URL.short}: ${f.url.trim().replace(/\s*\n\s*/g, ' ')}`}</span>}{proxied && <span>{`요청자 ${f.name} (${f.dept})`}</span>}</>],
    ...(cfg.step3 ? [['items', cfg.items.label, <><b>{`${items.length}종 · 총 ${total}개`}</b><span>{items.map((x) => `${x.kind} ${Number(x.qty) || 1}`).join(' · ')}</span></>]] : []),
    ['plan', '기획', <>
      {cfg.goal && <span className="clamp">{f.goal}</span>}
      {cpDone.length > 0 && <span className="clamp">{cpDone.map((x) => `${x.label}: ${showCopy(x, String(cp[x.k]).trim()).split('\n')[0]}`).join(' / ')}</span>}
      {heroImgs.length > 0 && <span>{`대표 상품 이미지 ${heroImgs.length}장`}</span>}
      {srcSum && <span>{`${src.label}: ${srcSum}`}</span>}
      {(planText || planImgs > 0 || !cfg.plan.optional) && <span>{[`${(split && cfg.split.plan) || (cfg.copy && cfg.plan.more) || cfg.plan.label} ${planText.length}자`, planImgs && `본문 이미지 ${planImgs}장`].filter(Boolean).join(' · ')}</span>}
      {!cfg.goal && !cpDone.length && !heroImgs.length && !srcSum && !planText && !planImgs && <span>적은 내용 없음</span>}
    </>],
    ['date', '일정', <><b>{`${cfg.live.short} ${fmt(f.live)}`}</b><span>{[f.draft && `${cfg.draft.short} ${fmt(f.draft)}`, n != null && n >= 0 && `영업일 ${n}일 남음`, f.meet && '미팅 희망'].filter(Boolean).join(' · ')}</span>{tight && f.urgent.trim() && <span>{`촉박한 이유: ${f.urgent.trim()}`}</span>}</>],
    // 참고 자료는 기획 단계 안에 있음 (12-09) — [고치기]는 기획 단계로
    // 디자인 · VMD 의 파일 · 링크는 위 '기획' 줄(기획안 · 원본 자료)에서 셈
    ['ref', '자료', <span>{[refImgs.length && `이미지 ${refImgs.length}장`, !src && at.files.length && `파일 ${at.files.length}개`, marks.length && `위치 표시 ${marks.length}곳`, !src && f.files.trim() && '링크 있음', f.ref.trim() && '설명 있음', cfg.refProjects && f.refReqs?.length && `참고 프로젝트 ${f.refReqs.length}개`].filter(Boolean).join(' · ') || '없음'}</span>, 'plan'],
  ];

  /* 기획 단계 아래쪽 — 자유 글 편집기 · 참고 자료.
     디자인 · VMD = 기획안 칸 → 참고 자료 → 그 밖의 내용 (12-09 사용자: "참고 자료를 그 밖의 내용 위에"), 개발 = 요구사항 → 참고 자료 */
  /* 팀 딱지 — 디자인 + 개발 요청에서만 (12-29) */
  const who = (list) => split && <span className="cp-by">{list.map((t) => <i key={t} style={{ '--tc': teamColor(t) }}>{t}</i>)}</span>;
  const partHead = (t) => <div className="cp-part" key={'part-' + t} style={{ '--tc': teamColor(t) }}><h4>{cfg.split.parts[t].title}</h4><p>{cfg.split.parts[t].sub}</p></div>;
  const planEd = (
    <Fragment key="ed">
      {/* 디자인 · VMD = 참고 자료 다음이라 '참고 자료'처럼 머리줄로 나눔 (참고 자료 안 칸처럼 안 보이게) */}
      {cfg.copy && split && <div className="cp-sub"><h4 id="plan-lbl">{cfg.split.plan}<span className="req">*</span>{who(['디자인'])}</h4><p>{cfg.split.planHint}</p></div>}
      {cfg.copy && !split && <div className="wz-part"><h4 id="plan-lbl">{cfg.plan.more}{cfg.plan.optional ? <small className="opt">선택</small> : <span className="req">*</span>}</h4></div>}
      <div className={'f full' + (errs['f-plan'] ? ' invalid' : '')}>
        {!cfg.copy && (
          <div className="f-row"><span className="lbl" id="plan-lbl">{cfg.plan.label}{cfg.plan.optional ? <small className="opt">선택</small> : <span className="req">*</span>}</span>
            {cfg.plan.tplBtn && <button type="button" className="linkbtn" onClick={() => edRef.current?.appendTemplate(cfg.plan.tpl)}>{cfg.plan.tplBtn}</button>}</div>
        )}
        <RichEditor
          ref={edRef}
          toast={toast}
          onZoom={onZoom}
          onChange={() => { saveDraft(); planNow(); if (errs['f-plan']) setErrs({}); }}
          placeholder={split ? cfg.split.planPh : cfg.plan.ph}
        />
        {errs['f-plan'] && <span className="err">{errs['f-plan']}</span>}
      </div>
    </Fragment>
  );
  const refsPart = (
    <Fragment key="refs">
      {/* 참고 자료 (12-09 사용자: "기획 다음에 자료로 넣지 말고 하나로 합쳐서" — 예전 '자료' 단계) */}
      <div className={split ? 'cp-sub' : 'wz-part'}>
        <h4>{split ? <>레퍼런스 이미지 · 링크<span className="req">*</span>{who(['디자인'])}</> : '참고 자료'}</h4>
        <p className="hint-long">{`${cfg.step5.sub}\n${split ? '이미지나 링크 가운데 하나만 있어도 돼요.' : '없으면 비워 두세요.'}`}</p>
      </div>
      <div className="f full"><span className="lbl">{src ? cfg.refs.label : `${cfg.refs.label} · 파일`}</span>
        {cfg.refs.note && <p className="refs-note hint-long" id="refs-note">{cfg.refs.note}</p>}
        <div
          className={'drop' + (over ? ' over' : '')}
          id="drop"
          tabIndex={0}
          role="button"
          aria-label={`${cfg.refs.label} · 파일 첨부`}
          aria-describedby={cfg.refs.note ? 'refs-note' : undefined}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); addRef(droppedFiles(e.dataTransfer, toast)); }}
        >
          {/* 디자인 · VMD 는 파일(PDF · 엑셀 …)을 위 '기획안 · 원본 자료' 칸에서 올림 — 여기는 참고 이미지 */}
          <b>{src ? '이미지를 끌어다 놓거나 눌러서 고르기' : '파일을 끌어다 놓거나 눌러서 고르기'}</b><br />
          {src ? `캡처는 Ctrl+V · 이미지 ${MAX_IMG}장까지` : `캡처는 Ctrl+V · 이미지 ${MAX_IMG}장, 파일 ${MAX_FILES}개까지`}
          {!src && <span className="hint-long"><br />PPT · PSD · AI · 영상 · ZIP 등 어떤 파일이든 되고, 용량 제한이 없어요.</span>}
        </div>
        <input type="file" ref={fileRef} multiple hidden accept={src ? 'image/*' : undefined} onChange={(e) => { addRef([...e.target.files]); e.target.value = ''; }} />
        <div className="thumbs">
          {refImgs.map((x) => {
            const src = '/api/files/' + x.id;
            const nm = x.id ? marks.filter((m) => m.src === src).length : 0;
            return (
              <div className="thumb" key={x.k}>
                <RefImg src={x.local || src} onZoom={onZoom} />
                {x.busy && <span className="busy">{busyText(x)}</span>}
                <button type="button" className="x" aria-label={x.busy ? '올리기 취소' : '이미지 빼기'} onClick={() => removeImg(x)}>✕</button>
                {x.id && <button type="button" className="mark-btn" onClick={() => setMarking({ src, name: cfg.refs.short || '첨부 이미지' })}>{nm ? `${nm}곳 표시함` : '위치 표시'}</button>}
              </div>
            );
          })}
        </div>
        {!src && <FileRows files={at.files} onRemove={(x) => at.removeFile(x, !editing)} />}
        {marks.length > 0 && <MarksBlock marks={marks} onZoom={onZoom} />}
        {marking && <MarkEditor src={marking.src} name={marking.name} marks={marks.filter((m) => m.src === marking.src)} start={startOf(marks, marking.src)} onClose={() => setMarking(null)} onDone={(list) => { setMarks((c) => replaceMarks(c, marking.src, list)); setMarking(null); }} />}
        {refImgs.some((x) => x.id) && !marks.length && <span className="hint hint-long">이미지의 [위치 표시]를 누르면 고칠 곳을 그려 넣을 수 있어요.</span>}
      </div>
      <div className={'f full' + (errs['f-ref'] ? ' invalid' : '')}><label htmlFor="f-ref">{cfg.refs.desc}</label>
        <textarea id="f-ref" style={{ minHeight: 64 }} placeholder={cfg.refPh} value={f.ref} onChange={(e) => set('ref', e.target.value)} />
        {errs['f-ref'] && <span className="err">{errs['f-ref']}</span>}</div>
      {/* 참고 프로젝트 (12-11) — 진행했던 요청을 링크로. 파일은 복사하지 않음 */}
      {cfg.refProjects && <div className="f full" id="f-refreqs"><span className="lbl">참고 프로젝트<small className="opt">선택</small></span>
        <p className="hint hint-long">예전에 진행한 요청을 골라 두면, 담당자가 눌러서 그 요청과 시안을 바로 볼 수 있어요.</p>
        <RefPicker value={f.refReqs || []} onChange={(v) => set('refReqs', v)} rows={rows || []} rowMap={rowMap} selfId={editing?.id || ''} /></div>}
      {!src && <div className="f full"><label htmlFor="f-files">기획안 · 원본 자료 링크</label>
        <textarea id="f-files" style={{ minHeight: 64 }} placeholder={cfg.filesPhBy?.[f.type] || cfg.filesPh} value={f.files} onChange={(e) => set('files', e.target.value)} /></div>}
    </Fragment>
  );

  /* 파일을 끌어다 놓는 줄 */
  const dropRow = (k, add) => ({
    onDragOver: (e) => { e.preventDefault(); setSrcOver(k); },
    onDragLeave: () => setSrcOver(''),
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setSrcOver(''); add(droppedFiles(e.dataTransfer, toast)); },
  });
  /* 기획안 칸 한 줄 · 기획안 · 원본 자료 줄 · 칸 묶음 */
  const cpRow = (x) => {
    const id = 'cp-' + x.k;
    const need = copyReq(x, fTeams, f.type, items) || (split && x.k === 'hero');
    const pic = x.k === 'hero' && cfg.heroImages; // 상품 이미지도 받는 칸
    return (
      <div className={'cp-row' + (x.k === COPY_ETC.k ? ' etc' : '') + (errs[id] ? ' invalid' : '') + (pic && srcOver === 'hero' ? ' over' : '')} key={x.k} {...(pic ? dropRow('hero', addHero) : {})}>
        <label htmlFor={id}>{x.label}{need && <span className="req">*</span>}{who(byOf(x))}</label>
        <div className="cp-in">
          {x.ui === 'period' ? <PeriodCell id={id} value={cp[x.k]} invalid={!!errs[id]} marks={x.marks} onChange={(v) => setCp(x.k, v)} />
            : x.ui === 'list' ? <ListCell id={id} label={x.label} ph={x.ph} value={cp[x.k]} onChange={(v) => setCp(x.k, v)} />
            : x.ui === 'short' ? <input type="text" id={id} className="cp-short" placeholder={x.ph} value={cp[x.k] || ''} aria-invalid={errs[id] ? true : undefined} onChange={(e) => setCp(x.k, e.target.value)} />
            : <textarea id={id} rows={1} placeholder={x.ph} value={cp[x.k] || ''} aria-required={need || undefined} aria-invalid={errs[id] ? true : undefined} onChange={(e) => { setCp(x.k, e.target.value); fitTa(e.target); }} />}
          {x.hint && <span className="hint">{x.hint}</span>}
          {pic && (<>
            <div className="cp-att"><button type="button" className="btn sm att-btn" onClick={() => heroRef.current?.click()}><Icon name="clip" size={16} />상품 이미지 첨부</button>
              <span className="hint hint-long">이 칸에 캡처를 붙여 넣어도(Ctrl+V) 돼요.</span></div>
            <input type="file" id="hero-file" ref={heroRef} multiple hidden accept="image/*" onChange={(e) => { addHero(e.target.files); e.target.value = ''; }} />
            {heroImgs.length > 0 && <div className="thumbs sm">{heroImgs.map((y) => (
              <div className="thumb" key={y.k}><RefImg src={y.local || '/api/files/' + y.id} onZoom={onZoom} />{y.busy && <span className="busy">{busyText(y)}</span>}
                <button type="button" className="x" aria-label={y.busy ? '올리기 취소' : '상품 이미지 빼기'} onClick={() => removeImg(y)}>✕</button></div>
            ))}</div>}
          </>)}
          {errs[id] && <span className="err">{errs[id]}</span>}
        </div>
      </div>
    );
  };
  /* 피그마 주소 + [파일 첨부](PDF · 엑셀 · JPG 등, 이미지도 파일 줄로) */
  const srcRow = () => src && (
    <div className={'cp-row src' + (srcOver === 'src' ? ' over' : '')} {...dropRow('src', (list) => at.add(list, { asFile: true }))}>
      <label htmlFor="f-files">{src.label}{who(['디자인'])}</label>
      <div className="cp-in">
        <textarea id="f-files" rows={1} placeholder={src.ph} value={f.files} onChange={(e) => { set('files', e.target.value); fitTa(e.target); }} />
        <div className="cp-att">
          <button type="button" className="btn sm att-btn" onClick={() => srcRef.current?.click()}><Icon name="clip" size={16} />파일 첨부</button>
          <span className="hint hint-long">{src.note}</span>
        </div>
        <input type="file" ref={srcRef} multiple hidden onChange={(e) => { at.add([...e.target.files], { asFile: true }); e.target.value = ''; }} />
        <FileRows files={at.files} onRemove={(y) => at.removeFile(y, !editing)} />
      </div>
    </div>
  );
  const cpBox = (key, rows, { head, withSrc, hint } = {}) => (
    <div className="f full" id={key === 'cp' ? 'cp-field' : key} key={key}>
      {/* * 안내 (12-09 사용자: "* 들어간 건 필수 항목이다라는 것도") — 설명 글 보기를 꺼도 늘 보임 */}
      {head && <div className="f-row"><span className="lbl" id="cp-lbl">{cfg.plan.label}</span>
        {/* 필수 칸이 없으면(VMD — 12-11) 안 보임 */}
        {cpShown.some((x) => copyReq(x, fTeams, f.type, items)) && <span className="cp-reqnote"><span className="req">*</span> 표시는 필수 항목이에요</span>}</div>}
      <div className="cp-list" role="group" aria-label={head ? undefined : '기획안 내용'} aria-labelledby={head ? 'cp-lbl' : undefined}>
        {rows.map(cpRow)}
        {withSrc && srcRow()}
      </div>
      {hint && <span className="hint hint-long">{cfg.copy.hint}</span>}
    </div>
  );

  return (
    <form className="wz" noValidate onSubmit={onSubmit}>
      <ol className="wz-steps" aria-label="작성 단계">
        {steps.map((s, i) => (
          <li key={s.k} className={i === step ? 'now' : okAt(i) ? 'ok' : ''}>
            <button type="button" disabled={i !== step && (i > reach || i > seen)} aria-current={i === step ? 'step' : undefined} onClick={() => { setErrs({}); move(i); }}>
              <i>{i !== step && okAt(i) ? <Icon name="tick" size={16} /> : i + 1}</i><span>{s.label}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="wz-body" ref={bodyRef}>
        {Pane('team', (
          <div className="fields">
            {F({ id: 'f-team', cls: 'full', children: <TeamPicker id="f-team" value={fTeams} onChange={changeTeams} roster={roster} toast={toast} /> })}
            {fTeams.length > 1 && <p className="wz-note">{`${fTeams[0]}팀이 주 담당이고, ${fTeams[1]}팀이 함께해요.\n두 팀 모두에게 알림이 가요.`}</p>}
            {fTeams.map((t) => formOf(t).away).filter(Boolean).map((a) => (
              <div className="away" key={a.title} role="note" aria-label={a.title}>
                <b>{a.title}</b>
                <ul>
                  {a.rows.map((x) => <li key={x.what}><span>{x.what}</span>{x.quick && !editing ? <button type="button" className="linkbtn" onClick={() => onToQuick(fTeams)}>{x.to}<Icon name="right" size={16} /></button> : <b>{x.to}</b>}</li>)}
                </ul>
              </div>
            ))}
          </div>
        ))}

        {Pane('base', (
          <div className="fields">
            {!me.isAdmin ? (
              <div className="f full">
                <span className="lbl">요청자</span>
                <div className="who-fixed"><b>{editing ? editing.orig.name : me.label}</b><span>{editing ? editing.orig.dept : me.dept}</span></div>
              </div>
            ) : (<>
              {F({ id: 'f-dept', children: (<>
                <label htmlFor="f-dept">요청 부서<span className="req">*</span></label>
                <select id="f-dept" value={f.dept} onChange={(e) => {
                  const dept = e.target.value;
                  setF((c) => {
                    const list = roster.filter((p) => p.team === dept);
                    const keep = c.etc || list.some((p) => personLabel(p) === c.name) || (c.name && !roster.some((p) => personLabel(p) === c.name));
                    return { ...c, dept, name: keep ? c.name : '', etc: keep ? c.etc : false };
                  });
                  setErrs({});
                }}>
                  <option value="">선택</option>
                  {DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </>) })}
              {F({ id: 'f-name', children: (<>
                <label htmlFor="f-name">요청자<span className="req">*</span></label>
                <select id="f-name" value={nameSelVal} disabled={!f.dept} onChange={(e) => {
                  const v = e.target.value;
                  if (v === '__etc') { setF((c) => ({ ...c, etc: true, name: inList ? '' : c.name })); setTimeout(() => document.getElementById('f-name-etc')?.focus(), 0); }
                  else setF((c) => ({ ...c, etc: false, name: v }));
                  setErrs({});
                }}>
                  <option value="">{f.dept ? '이름 선택' : '부서를 먼저 골라 주세요'}</option>
                  {deptList.map((p) => <option key={personLabel(p)} value={personLabel(p)}>{personLabel(p)}</option>)}
                  {f.dept && <option value="__etc">목록에 없음 (직접 입력)</option>}
                </select>
                <input type="text" id="f-name-etc" placeholder="이름 직급 — 예) 홍길동 대리" hidden={!showEtc} value={showEtc ? f.name : ''} onChange={(e) => setF((c) => ({ ...c, etc: true, name: e.target.value }))} />
              </>) })}
              {!editing && proxied && (
                <p className="proxy-note">{`${f.name}의 요청을 대신 등록해요.\n접수 기록에 ‘${me.label} 대신 등록’으로 남고, 알림은 요청자에게 가요.`}</p>
              )}
            </>)}
            {F({ id: 'f-title', cls: 'full', children: (<>
              <label htmlFor="f-title">프로젝트 이름<span className="req">*</span></label>
              <input type="text" id="f-title" placeholder={cfg.titlePh} value={f.title} onChange={(e) => set('title', e.target.value)} />
            </>) })}
            {F({ id: 'f-type', cls: 'full', noErr: needsDev(cfg, f.type) && !hasDev(fTeams), children: (<>
              <span className="lbl">요청 유형<span className="req">*</span></span>
              <div className={'chips' + (cfg.typeDesc ? ' desc' : '')} id="f-type" role="radiogroup" aria-label="요청 유형" tabIndex={-1}>
                {[...cfg.types, ...(f.type && !cfg.types.includes(f.type) && editing?.orig?.type === f.type ? [f.type] : [])].map((t, i) => (
                  <label key={t}><input type="radio" name="type" value={t} id={'f-type-' + i} checked={f.type === t} onChange={() => set('type', t)} /><span>{t}{cfg.typeDesc?.[t] && <small>{cfg.typeDesc[t]}</small>}</span></label>
                ))}
              </div>
              {cfg.typeEtcPh && f.type === '기타' && <input type="text" id="f-type-etc" maxLength={200} aria-label="기타 — 어떤 작업인지" placeholder={cfg.typeEtcPh} value={f.typeEtc || ''} onChange={(e) => set('typeEtc', e.target.value)} />}
              {/* 프로모션 페이지 = 개발이 꼭 함께 (12-09 사용자: "팀에 개발자 추가해 달라는 문구 · 개발 서브 필수" → "짧게, 친절하게 넣을 필요 없음") */}
              {needsDev(cfg, f.type) && !hasDev(fTeams) && (
                <div className={'dev-need' + (errs['f-type'] ? ' bad' : '')} role={errs['f-type'] ? 'alert' : 'note'}><span>{cfg.needDev.note}</span><button type="button" className="btn sm" onClick={addDev}>개발 추가</button></div>
              )}
            </>) })}
            {cfg.place && F({ id: 'f-place', cls: 'full', children: (<>
              <label htmlFor="f-place">{cfg.place.label}<span className="req">*</span></label>
              <input type="text" id="f-place" placeholder={cfg.place.ph} value={f.place} onChange={(e) => set('place', e.target.value)} />
            </>) })}
            {cfg.chips?.options.length > 0 && F({ id: 'f-channel-etc', cls: 'full', children: (<>
              <span className="lbl">{cfg.chips.label}</span>
              <div className="chips" id="f-channel" aria-label={cfg.chips.label}>
                {/* 예전 값(legacy — 12-10 뺀 '스마트스토어·외부몰' 등)은 고른 요청에서만 보임 */}
                {[...cfg.chips.options, ...(cfg.chips.legacy || []).filter((t) => f.channels.includes(t))].map((t, i) => (
                  <label key={t}><input type="checkbox" name="channel" value={t} id={'f-ch-' + i} checked={f.channels.includes(t)} onChange={(e) => {
                    const on = e.target.checked;
                    setF((c) => ({ ...c, channels: cleanChips(cfg.chips, on ? [...c.channels, t] : c.channels.filter((x) => x !== t)) }));
                    setErrs({});
                    if (t === '기타' && on) setTimeout(() => document.getElementById('f-channel-etc')?.focus(), 0);
                  }} /><span>{t}</span></label>
                ))}
              </div>
              {appsOn && (
                <div className="ch-app">
                  <label htmlFor="f-ch-app">{cfg.chips.apps.label}<span className="opt">선택</span></label>
                  <select id="f-ch-app" value={appNow} onChange={(e) => { const v = e.target.value; setF((c) => ({ ...c, channels: [...c.channels.filter((x) => !appList.includes(x)), ...(v ? [v] : [])] })); }}>
                    <option value="">{cfg.chips.apps.none}</option>
                    {cfg.chips.apps.list.map((g) => (
                      <optgroup key={g.group} label={g.group}>{g.items.map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>
                    ))}
                  </select>
                  <span className="hint hint-long">사내 대시보드(dash)에 있는 화면 · 앱이면 골라 주세요.</span>
                </div>
              )}
              <input type="text" id="f-channel-etc" placeholder={cfg.chips.etcPh} hidden={!f.channels.includes('기타')} value={f.channelEtc} onChange={(e) => set('channelEtc', e.target.value)} />
              {cfg.byChannel && cfg.step3 && <span className="hint">{`고른 채널마다 다음 ‘${cfg.items.label}’ 단계에서 만들 것을 골라요.`}</span>}
            </>) })}
            {(urlForm(cfg) || !!(f.url || '').trim()) && F({ id: 'f-url', cls: 'full', children: (<>
              <label htmlFor="f-url">{PAGE_URL.label}{urlFormReq(cfg, f.type) ? <span className="req">*</span> : <small className="opt">선택</small>}</label>
              <textarea id="f-url" className="url-ta" placeholder={PAGE_URL.ph} value={f.url || ''} onChange={(e) => set('url', e.target.value)} />
              {!errs['f-url'] && <span className="hint">{PAGE_URL.hint}</span>}
            </>) })}
          </div>
        ))}

        {Pane('items', cfg.byStore ? (
          <div className="fields">
            <PopItems cfg={cfg} items={items} setItems={setItems} err={errs.items} was={editing?.orig.items} type={f.type} stores={stores} onTouch={() => { if (Object.keys(errs).length) setErrs({}); }} />
          </div>
        ) : cfg.step3 && (
          <div className="fields">
            {pickChs.length > 0 ? (
              <div className="f full"><span className="lbl" id="ch-picks-lbl">노출 채널별로 고르기</span>
                <div className="ch-picks" aria-labelledby="ch-picks-lbl">
                  {pickChs.map((c) => (
                    <div className="ch-pick" key={c} role="group" aria-label={`${chName(c)} ${cfg.items.label}`}>
                      <b className="ch-name">{chName(c)}</b>
                      <div className="quick">
                        {(cfg.byChannel[c] || []).map((x) => pickBtn(chKind(c, x.k), x.k))}
                        <button type="button" onClick={() => addItem(chEtc(c), { note: c === '기타' ? f.channelEtc.trim() : '', focus: 'note' })}>+ 직접 입력</button>
                      </div>
                    </div>
                  ))}
                  <div className="ch-pick etc" role="group" aria-label={`채널과 상관없는 ${cfg.items.label}`}>
                    <b className="ch-name">채널과 상관없이</b>
                    <div className="quick">
                      {(cfg.quickEtc || cfg.quick).map((k) => pickBtn(k, k))}
                      <button type="button" onClick={() => addItem('')}>+ 직접 입력</button>
                    </div>
                  </div>
                </div></div>
            ) : (
              <div className="f full"><span className="lbl">눌러서 추가</span>
                {cfg.byChannel && cfg.chips && (
                  <p className="ch-none">{`기본 정보에서 ‘${cfg.chips.label}’을 고르면 채널별 ${cfg.items.label}이 여기에 나와요.`}
                    <button type="button" className="linkbtn" onClick={() => { move(steps.findIndex((s) => s.k === 'base')); setTimeout(() => document.getElementById('f-ch-0')?.focus(), 350); }}>{`${cfg.chips.label} 고르기`}</button></p>
                )}
                <div className="quick">
                  {cfg.quick.map((k) => pickBtn(k, k))}
                  <button type="button" onClick={() => addItem('')}>+ 직접 입력</button>
                </div></div>
            )}
            <div className={'f full' + (errs.items ? ' invalid' : '')} id="items-field">
              <div className="f-row"><span className="lbl">{cfg.items.label}<span className="req">*</span></span>
                <span className="items-sum">{items.length ? `${items.length}종 · 총 ${total}개` : ''}</span></div>
              <div className="items" id="items" tabIndex={-1}>
                {!items.length ? (
                  <div className="items-empty">{cfg.items.empty}</div>
                ) : (
                  <>
                    <div className="it head"><span>#</span><span>종류</span><span>{cfg.items.size}</span><span>수량</span><span>비고</span><span /></div>
                    {items.map((it, i) => (
                      <div className="it" key={it._k}>
                        <span className="idx">{pad(i + 1)}</span>
                        <select id={'it-kind-' + it._k} className="k" aria-label={`${i + 1}번 종류`} value={it.kind} onChange={(e) => {
                          const kind = e.target.value;
                          const was = cfg.kmap[it.kind]?.size || '';
                          const nk = cfg.kmap[kind];
                          setItem(it._k, { kind, ...(!it.size || it.size === was ? { size: nk?.size || '' } : {}) });
                          setErrs({});
                        }}>
                          <option value="">종류 선택</option>
                          {/* 목록에 없는 종류(이름이 바뀐 예전 것 — 예: 12-09 '자사몰 메인롤링')도 그대로 보이게 */}
                          {it.kind && !cfg.kmap[it.kind] && <option value={it.kind}>{it.kind}</option>}
                          {kindGroups.length > 1
                            ? kindGroups.map(([g, xs]) => <optgroup key={g} label={g}>{xs.map((x) => <option key={x.k} value={x.k}>{x.k}</option>)}</optgroup>)
                            : cfg.kinds.map((x) => <option key={x.k} value={x.k}>{x.k}</option>)}
                        </select>
                        <input type="text" className="sz" placeholder={cfg.items.size} aria-label={`${i + 1}번 ${cfg.items.size}`} value={it.size || ''} onChange={(e) => setItem(it._k, { size: e.target.value })} />
                        <input type="number" id={'it-qty-' + it._k} className="qty" min="1" max="9999" aria-label={`${i + 1}번 수량`} value={it.qty} onChange={(e) => setItem(it._k, { qty: e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value) || 1) })} />
                        <input type="text" id={'it-note-' + it._k} className="nt" placeholder={/기타$/.test(it.kind) ? '무엇을 만들지 적어 주세요' : cfg.items.notePh} aria-label={`${i + 1}번 비고`} value={it.note || ''} onChange={(e) => setItem(it._k, { note: e.target.value })} />
                        <button type="button" className="x" aria-label={`${i + 1}번 삭제`} onClick={() => setItems((c) => c.filter((x) => x._k !== it._k))}>✕</button>
                      </div>
                    ))}
                  </>
                )}
              </div>
              <span className="hint hint-long">{cfg.items.hint}</span>
              {errs.items && <span className="err">{errs.items}</span>}
            </div>
          </div>
        ))}

        {Pane('plan', (
          <div className="fields">
            {cfg.goal && F({ id: 'f-goal', cls: 'full', children: (<>
              <label htmlFor="f-goal">{cfg.goal.label}<span className="req">*</span></label>
              <textarea id="f-goal" placeholder={cfg.goal.phBy?.[f.type] || cfg.goal.ph} value={f.goal} onChange={(e) => set('goal', e.target.value)} />
            </>) })}
            {cfg.target && <div className="f full"><label htmlFor="f-target">{cfg.target.label}</label>
              <input type="text" id="f-target" placeholder={cfg.target.ph} value={f.target} onChange={(e) => set('target', e.target.value)} /></div>}
            {/* 키로 자리만 바꿈 — 팀을 바꿔도 편집기 글이 안 날아감 */}
            {!cfg.copy ? [planEd, refsPart]
              : split ? [partHead('디자인'), cpBox('cp', parts.first, { head: true }), planEd, cpBox('cp-rest', parts.rest, { withSrc: true }), refsPart, partHead('개발'), cpBox('cp-dev-box', parts.dev, { hint: true })]
              : [cpBox('cp', cpShown, { head: true, withSrc: true, hint: true }), refsPart, planEd]}
          </div>
        ))}

        {Pane('date', (
          <div className="fields">
            {cfg.draft.ask !== false && F({ id: 'f-draft', children: (<>
              <label htmlFor="f-draft">{cfg.draft.label}</label>
              <input type="date" id="f-draft" value={f.draft} onChange={(e) => set('draft', e.target.value)} /><span className="hint hint-long">{cfg.draft.hint}</span>
            </>) })}
            {F({ id: 'f-live', children: (<>
              <label htmlFor="f-live">{cfg.live.label}<span className="req">*</span></label>
              <input type="date" id="f-live" value={f.live} onChange={(e) => set('live', e.target.value)} /><span className="hint hint-long">{cfg.live.hint}</span>
            </>) })}
            <div className={'lead' + (tight ? ' tight' : '')}>{leadText}</div>
            {tight && F({ id: 'f-urgent', cls: 'full', children: (<>
              <label htmlFor="f-urgent">일정이 촉박한 이유<span className="req">*</span></label>
              <textarea id="f-urgent" placeholder="예) 협력사 일정이 바뀌어 오픈일이 당겨졌어요" value={f.urgent} onChange={(e) => set('urgent', e.target.value)} />
            </>) })}
            <div className="f full"><label className="check"><input type="checkbox" checked={f.meet} onChange={(e) => set('meet', e.target.checked)} /> {cfg.meet}</label></div>
          </div>
        ))}

        {Pane('check', (
          <>
          <dl className={'wz-sum' + (cfg.byStore ? ' wide' : '')}>
            {sum.map(([k, label, body, to]) => (
              <div key={k}>
                <dt>{label}</dt>
                <dd>
                  <div className="v">{body}</div>
                  {to !== '' && <button type="button" className="linkbtn" aria-label={`${label} 고치기`} onClick={() => move(steps.findIndex((s) => s.k === (to || k)))}>고치기</button>}
                </dd>
              </div>
            ))}
          </dl>
          {cfg.agree && !editing && (
            <div className={'wz-agree' + (errs['f-agree'] ? ' bad' : '')}>
              <label className="check"><input type="checkbox" id="f-agree" checked={agree} onChange={(e) => { setAgree(e.target.checked); setErrs({}); }} /><span>{cfg.agree}</span></label>
              {errs['f-agree'] && <span className="err" role="alert">{errs['f-agree']}</span>}
            </div>
          )}
          </>
        ))}
      </div>

      {msg && <p className="wz-err" role="alert">{msg}</p>}
      <div className="wz-foot">
        <div className="wz-btns">
          {editing && <button type="button" className="btn ghost" onClick={onCancelEdit}>수정 취소</button>}
          {!(editing && step === 0) && <button type="button" className="btn" onClick={prev}><Icon name="left" size={16} />이전</button>}
          {!editing && dirty && <button type="button" className="btn ghost sm" onClick={resetForm}>비우기</button>}
        </div>
        <span className="note hint-long">{editing ? '바뀐 항목은 진행 기록에 남아요.' : '쓰던 내용은 이 브라우저에 저장돼요.'}</span>
        <div className="wz-btns r">
          {editing && !last && <button type="button" className="btn" onClick={next}>다음<Icon name="right" size={16} /></button>}
          <button type="submit" className="btn primary" disabled={busy}>
            {editing ? (busy ? '저장 중…' : '수정 저장') : last ? (busy ? '보내는 중…' : sendWord) : <>다음<Icon name="right" size={16} /></>}
          </button>
        </div>
      </div>
    </form>
  );
}
