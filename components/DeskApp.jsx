'use client';
/* 디자인 요청 데스크 — 로그인 → 탭(피드 · 내 업무 · 요청 목록 · 일정표 · 문서 보관) + 상세 · 작성 팝업.
   2026-12-01: 개인 계정 로그인 · 계정 메뉴(알림·앱 설치·비밀번호·계정 관리) · 알림을 누르면 그 요청이 열림
   2026-12-04: [업무 요청하기]는 탭 줄 오른쪽(좁은 화면은 오른쪽 아래) — 어느 화면에서나 보임 · 사용 방법은 처음 한 번 + '?' */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Compose from './Compose';
import ListView from './ListView';
import FeedView from './FeedView';
import MyWorkView, { toMe, isTodo } from './MyWorkView';
import Drawer from './Drawer';
import ScheduleView from './ScheduleView';
import ArchiveView from './ArchiveView';
import UsersEditor from './UsersEditor';
import LoginScreen, { PasswordFields } from './LoginScreen';
import AccountMenu from './AccountMenu';
import ColorModal from './ColorModal';
import { setTeamColors } from '@/lib/shared/constants';
import { setPeopleColors } from '@/lib/shared/colors';
import NoticeBell from './NoticeBell';
import ConfirmTodo from './ConfirmTodo';
import ReportView from './ReportView';
import GuideModal, { guideKey } from './GuideModal';
import { Icon, Toast, AlertBox, Lightbox } from './ui';
import { api, downloadExport } from '@/lib/client/api';
import { store, HINTS_KEY, HINTS_DEFAULT } from '@/lib/client/store';
import { registerSW, pushStatus, enablePush, disablePush, syncPush, currentEndpoint } from '@/lib/client/push';
import { SCOPES, teamOf, teamsOf } from '@/lib/shared/constants';
import { monthKey } from '@/lib/shared/dates';
import { statusOf, stageOf, liveOf, liveTbd, startOf, draftOf, assigneeOf, safeName, isOpenStatus, isMine } from '@/lib/shared/model';

const POLL_MS = 15000;
const WHOSE0 = { feed: 'mine', list: 'mine' }; // [내 요청 | 전체] 처음 값
const VIEWS = ['feed', 'mine', 'list', 'schedule', 'archive', 'report']; // mine · archive = 담당 팀만, report = 리포트(담당 팀 · 마스터 · 임원). 요청서 작성은 팝업(#new 로 와도 팝업)
const ASK_KEY = 'drq-push-ask'; // '알림 켜기' 안내를 닫은 날

/* 알림·주소의 ?open=<요청 id> */
const openParam = (url) => { try { return new URL(url, location.href).searchParams.get('open') || ''; } catch { return ''; } };

/* 브라우저가 설치 창을 안 내줄 때 — 지금 쓰는 브라우저의 방법만 (12-31, 메뉴 이름은 크롬 · 엣지 159 기준) */
function installHow() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return '공유 버튼을 누르고 ‘홈 화면에 추가’를 눌러 주세요.';
  if (/Android/.test(ua)) return '브라우저 메뉴(⋮)에서 ‘홈 화면에 추가’를 눌러 주세요.';
  if (/Firefox/.test(ua)) return '크롬이나 엣지에서 열면 설치할 수 있어요.';
  return '주소창 오른쪽의 설치 아이콘(모니터 모양)을 눌러 주세요.\n안 보이면 브라우저 메뉴에서 설치해요.\n' + (/Edg\//.test(ua) ? '… → ‘기타 도구’ → ‘앱’ → ‘이 사이트를 앱으로 설치’' : '⋮ → ‘캐스팅, 저장, 공유’ → ‘페이지를 앱으로 설치’');
}

export default function DeskApp() {
  const [auth, setAuth] = useState('loading'); // loading | login | change | ok
  const [data, setData] = useState({ loaded: false, requests: [], reviews: {}, roster: [], notices: { unread: 0, items: [] } });
  const [realMe, setMe] = useState({ uid: '', isAdmin: false });
  /* 요청자 화면으로 보기 (12-04 오후 피드백 4번: 담당 팀이 요청하는 분 · 다른 부서 화면을 보고 싶음)
     화면만 요청자처럼 그림 — 서버 권한은 그대로라 남기는 글 · 누르는 버튼은 내 계정(담당 팀)으로 저장됨. 새로고침하면 꺼짐 */
  const [asReq, setAsReq] = useState(false);
  const me = useMemo(() => (asReq && realMe.isAdmin ? { ...realMe, isAdmin: false, staff: '', report: false, preview: true } : realMe), [realMe, asReq]);
  const [hash, setHash] = useState('');
  const [banner, setBanner] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [openId, setOpenId] = useState(null);
  const [panel, setPanel] = useState(null); // 'users' | 'password'
  const [editing, setEditing] = useState(null); // { id, orig }
  const [guide, setGuide] = useState(false); // 사용 방법 창
  const [hints, setHints] = useState(HINTS_DEFAULT); // 설명 글 보기
  const [alert, setAlert] = useState(null);
  const [zoom, setZoom] = useState(null); // 크게 보기 { src, list? } — list 가 있으면 ‹ › 로 넘겨 봄 (12-10)
  const zoomTo = useCallback((src, list) => setZoom(src ? { src, list: list?.length > 1 ? list : null } : null), []);
  const [home, setHome] = useState(0); // 로고 누를 때마다 +1 → 각 화면을 처음 상태로
  const [compose, setCompose] = useState(null); // 업무 요청하기 팝업 { mode?, n } — mode 가 없으면 고르는 화면부터
  const [push, setPush] = useState('off');
  const [askPush, setAskPush] = useState(false);
  const [install, setInstall] = useState('hidden'); // ready | manual | installed | hidden
  const rev = useRef('');
  const toastT = useRef(null);
  const pendingOpen = useRef('');
  const cameByLink = useRef(false); // 알림 · 링크로 들어왔으면 사용 방법 창을 먼저 띄우지 않음
  const installEvt = useRef(null);
  const askRef = useRef(null);
  const [askHidden, setAskHidden] = useState(false); // 머리의 [업무 요청하기]가 스크롤로 가려졌으면 탭 줄에 작은 버튼
  useEffect(() => {
    const el = askRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // 위에 붙어 따라오는 탭 줄(약 50px) 밑으로 완전히 들어가면 가려진 것으로 봄. 좁은 화면은 버튼이 오른쪽 아래에 떠 있어서 늘 보임
    const io = new IntersectionObserver(([e]) => setAskHidden(!e.isIntersecting), { rootMargin: '-56px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [auth]);

  const toast = useCallback((msg) => {
    setToastMsg(msg);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToastMsg(''), 2800);
  }, []);

  /* ---------- 데이터 ---------- */
  const refresh = useCallback(async (force = false) => {
    try {
      const j = await api('/api/state' + (force || !rev.current ? '' : '?rev=' + encodeURIComponent(rev.current)));
      setMe(j.me);
      if (j.mustChange) { setAuth('change'); return; }
      rev.current = j.rev;
      // 팀 색 · 사람 대표 색은 그리기 전에 넣어 둠 (12-07 — 화면 어디서나 teamColor · colorOfName 으로 읽음)
      if (!j.unchanged) { setTeamColors(j.teamColors); setPeopleColors(j.roster); }
      if (!j.unchanged) setData({ loaded: true, requests: j.requests, reviews: j.reviews, roster: j.roster, notices: j.notices || { unread: 0, items: [] } });
      setAuth('ok');
      setBanner((b) => (b.startsWith('요청 데이터') ? '' : b));
    } catch (e) {
      if (e?.code === 'login') { rev.current = ''; setAuth('login'); return; }
      if (e?.code === 'pw_change') { setAuth('change'); return; }
      setAuth((a) => (a === 'loading' ? 'ok' : a));
      setBanner(e?.code === 'no_db' ? e.message : '요청 데이터를 불러오지 못했어요. 네트워크 상태를 확인해 주세요.');
    }
  }, []);

  useEffect(() => {
    pendingOpen.current = openParam(location.href);
    cameByLink.current = !!pendingOpen.current;
    refresh(true);
    const t = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, POLL_MS);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    // 다른 요청이 로그인 만료(401)·비밀번호 변경 필요를 만나면 화면 전환
    const onAuth = (e) => { if (e.detail === 'login') { rev.current = ''; setAuth('login'); } else if (e.detail === 'pw_change') setAuth('change'); };
    window.addEventListener('drq-auth', onAuth);
    return () => { clearInterval(t); window.removeEventListener('focus', onFocus); window.removeEventListener('drq-auth', onAuth); };
  }, [refresh]);

  /* ---------- 앱 설치 · 서비스 워커 · 알림 ---------- */
  useEffect(() => {
    registerSW();
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone;
    setInstall(standalone ? 'installed' : 'manual');
    const onPrompt = (e) => { e.preventDefault(); installEvt.current = e; setInstall('ready'); };
    const onInstalled = () => { installEvt.current = null; setInstall('installed'); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    // 알림을 눌렀는데 앱이 이미 열려 있으면 → 서비스 워커가 알려 줌
    const onMsg = (e) => { if (e.data?.type === 'open') { const id = openParam(e.data.url); if (id) { pendingOpen.current = id; refresh(true); } } };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      navigator.serviceWorker?.removeEventListener('message', onMsg);
    };
  }, [refresh]);

  /* 로그인하면: 이미 알림을 허용한 기기는 지금 사람으로 다시 등록, 아니면 '알림 켜기' 안내 */
  useEffect(() => {
    if (auth !== 'ok' || !me.uid) return;
    let gone = false;
    (async () => {
      await syncPush(me.vapid);
      const st = await pushStatus(me.vapid);
      if (gone) return;
      setPush(st);
      const asked = store.get(ASK_KEY);
      setAskPush(st === 'off' && asked !== me.uid);
    })();
    return () => { gone = true; };
  }, [auth, me.uid, me.vapid]);

  /* 처음 들어온 사람에게 사용 방법을 한 번 (사람마다 · 이 브라우저) */
  useEffect(() => {
    if (auth !== 'ok' || !me.uid || !data.loaded || cameByLink.current) return;
    const k = guideKey(me.uid);
    if (store.get(k)) return;
    store.set(k, 1);
    setGuide(true);
  }, [auth, me.uid, data.loaded]);

  /* 설명 글 보기 · 숨기기 — 긴 설명(.hint-long)만 사라짐 (계정 메뉴 스위치, 이 브라우저에 기억) */
  useEffect(() => { const v = store.get(HINTS_KEY); if (v != null) setHints(!!v); }, []);
  useEffect(() => { document.documentElement.dataset.hints = hints ? 'on' : 'off'; }, [hints]);
  const toggleHints = (on) => { setHints(on); store.set(HINTS_KEY, on ? 1 : 0); };

  async function togglePush(on) {
    setPush('busy');
    try {
      if (on) { await enablePush(me.vapid); toast('알림을 켰어요. 새 소식이 오면 윈도우 알림 창으로 알려 드려요.'); }
      else { await disablePush(); toast('이 기기의 알림을 껐어요.'); }
    } catch (e) {
      toast(e?.message || '알림을 바꾸지 못했어요.');
    }
    setPush(await pushStatus(me.vapid));
    setAskPush(false);
    store.set(ASK_KEY, me.uid);
  }

  async function doInstall() {
    const ev = installEvt.current;
    if (ev) {
      ev.prompt();
      const { outcome } = await ev.userChoice.catch(() => ({}));
      installEvt.current = null;
      setInstall(outcome === 'accepted' ? 'installed' : 'manual');
      if (outcome === 'accepted') toast('설치했어요. 바탕화면이나 시작 메뉴의 ‘요청 데스크’로 열 수 있어요.');
      return;
    }
    setAlert({ title: '앱으로 설치하기', msg: installHow() });
  }

  /* ---------- 로그인 · 로그아웃 ---------- */
  async function loggedIn(j) {
    rev.current = '';
    if (j?.mustChange) { setAuth('change'); return; }
    await refresh(true);
  }
  async function logout() {
    const endpoint = await currentEndpoint();
    await api('/api/auth/logout', { method: 'POST', body: { endpoint } }).catch(() => {});
    rev.current = '';
    setOpenId(null);
    setPanel(null);
    setEditing(null);
    setGuide(false);
    setData({ loaded: false, requests: [], reviews: {}, roster: [], notices: { unread: 0, items: [] } });
    setMe({ uid: '', isAdmin: false });
    setAsReq(false);
    setAuth('login');
  }

  /* ---------- 화면 전환 (#new #list #schedule #archive) ---------- */
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1));
    on();
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const view = VIEWS.includes(hash) && (!['archive', 'mine'].includes(hash) || me.isAdmin) && (hash !== 'report' || me.report) ? hash : 'feed';
  const go = useCallback((v) => { location.hash = v; }, []);
  // 예전 주소 #new = 작성 팝업 열기
  useEffect(() => {
    if (hash !== 'new' || auth !== 'ok') return;
    history.replaceState(null, '', location.pathname + location.search + '#feed');
    setHash('feed');
    setCompose((c) => c || { mode: undefined, n: Date.now() });
  }, [hash, auth]);
  const openCompose = useCallback((mode) => { setOpenId(null); setCompose({ mode, n: Date.now() }); }, []);
  const closeCompose = () => {
    if (editing && !window.confirm('수정 중인 내용은 저장되지 않아요. 닫을까요?')) return;
    setEditing(null);
    setCompose(null);
  };
  /* 보낸 뒤 '보낸 요청 보기' */
  const openSent = async (id) => { setCompose(null); await refresh(true); setOpenId(id); };

  /* 로고 → 첫 화면(피드). 열린 창 · 고른 조건은 닫고 처음 상태로 */
  const goHome = (e) => {
    e.preventDefault();
    if (editing && !window.confirm('수정 중인 내용은 저장되지 않아요. 첫 화면으로 갈까요?')) return;
    setEditing(null);
    setCompose(null);
    setOpenId(null);
    setPanel(null);
    setZoom(null);
    setHome((n) => n + 1);
    if (location.hash || location.search) history.pushState(null, '', location.pathname);
    setHash('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const rows = useMemo(() => data.requests.map((r) => {
    const rv = data.reviews[r.id] || {};
    const who = assigneeOf(r, rv);
    const team = teamOf(r, who);
    const teams = teamsOf(r);
    // s = 저장된 상태(review · progress · done · hold · cancel · withdrawn), st = 화면에 보이는 상태(요청 · 진행 · 검토 · 완료 · 보류)
    return { r, rv, s: statusOf(r, rv), st: stageOf(r, rv), live: liveOf(r, rv), tbd: liveTbd(r, rv), start: startOf(r, rv), draft: draftOf(r, rv), who, team, teams: teams.length ? teams : team ? [team] : [] };
  }), [data]);
  const rowMap = useMemo(() => new Map(rows.map((x) => [x.r.id, x])), [rows]);
  const nOpen = rows.filter((x) => isOpenStatus(x.s) && isMine(x, me)).length; // 요청 목록 탭 숫자 — 열면 먼저 보이는 [내 요청] 기준 (12-29)
  /* 피드 · 요청 목록의 [내 요청 | 전체] — 처음엔 늘 내 요청 (12-29 사용자: "다른 사람 것까지 처음부터 볼 필요는 없으니").
     고른 건 앱을 열어 둔 동안만 남고(탭을 옮겨 다녀도), 로고 · 계정을 바꿈 · 요청자 화면으로 보기에서 다시 내 요청 */
  const [whose, setWhose] = useState(WHOSE0);
  useEffect(() => { setWhose(WHOSE0); }, [me.uid, asReq, home]);

  /* ---------- 알림함 ---------- */
  const onNoticeRead = useCallback(() => { refresh(); }, [refresh]); // 요청을 열어 확인 처리됐으면 알림함 숫자 갱신
  const openNotice = (rid) => {
    if (!rowMap.has(rid)) { toast('알림의 요청을 찾을 수 없어요. 삭제됐을 수 있어요.'); api('/api/notices/read', { method: 'POST', body: { rid } }).then(() => refresh()).catch(() => {}); return; }
    setPanel(null);
    setOpenId(rid);
  };
  const readAllNotices = async () => {
    await api('/api/notices/read', { method: 'POST', body: { all: true } }).catch(() => {});
    refresh();
  };

  /* ---------- 서랍 · 단축키 ---------- */
  const openDrawer = useCallback((id) => { setPanel(null); setOpenId(id); }, []);
  const closeDrawer = useCallback(() => { setOpenId(null); setPanel((p) => (p === 'users' ? null : p)); }, []);
  /* 업무 요청하기 · 요청 상세 · 계정 관리 · 비밀번호 창은 X(또는 [취소])로만 닫음 — 배경을 잘못 누르거나 Esc 를 눌러
     쓰던 창이 닫히던 것(12-04 사용자 "X 표시 눌렀을 때만"). Esc 는 쓰는 칸이 없는 사용 방법 창 · 이미지 크게 보기만 닫음 */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (guide) { setGuide(false); return; }
      if (zoom) setZoom(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [guide, zoom]);
  useEffect(() => { if (openId && data.loaded && !rowMap.has(openId)) setOpenId(null); }, [openId, rowMap, data.loaded]);

  /* 첨부 칸 밖에 파일을 떨어뜨려도 브라우저가 그 파일로 넘어가지 않게 (쓰던 내용이 날아감) */
  useEffect(() => {
    const isFile = (e) => !e.defaultPrevented && [...(e.dataTransfer?.types || [])].includes('Files');
    const over = (e) => { if (isFile(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; } };
    const drop = (e) => { if (isFile(e)) e.preventDefault(); };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);

  /* 알림·주소로 온 요청 열기 (데이터가 들어온 뒤) */
  useEffect(() => {
    const id = pendingOpen.current;
    if (!id || auth !== 'ok' || !data.loaded) return;
    pendingOpen.current = '';
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    if (rowMap.has(id)) openDrawer(id);
    else toast('알림의 요청을 찾을 수 없어요. 삭제됐을 수 있어요.');
  }, [auth, data.loaded, rowMap, openDrawer, toast]);

  /* ---------- 수정 ---------- */
  const startEdit = (id) => {
    const x = rowMap.get(id);
    if (!x) return;
    setOpenId(null);
    setEditing({ id, orig: x.r });
    setCompose({ mode: x.r.kind === 'quick' ? 'quick' : 'project', n: Date.now() });
  };
  const cancelEdit = () => {
    const id = editing?.id;
    setEditing(null);
    setCompose(null);
    if (id) setOpenId(id);
  };
  /* 수정 저장 → '저장 완료' 안내 뒤 팝업을 닫고 보던 화면으로 (12-02 사용자: "수정 저장 누르면 저장 완료하고 팝업 닫히게") */
  const editSaved = async () => {
    setEditing(null);
    setCompose(null);
    await refresh(true);
  };

  /* ---------- 엑셀 · 워드 ---------- */
  async function onExport(format, ids, kind, meta) {
    const ext = format;
    let filename, cover = null;
    if (kind === 'one') {
      const r = rowMap.get(ids[0])?.r;
      filename = `디자인요청서_${r?.no || ''}_${safeName(r?.title)}.${ext}`;
    } else {
      const sc = SCOPES.find((x) => x.k === meta.scope);
      const tm = meta.team ? `_${meta.team}` : '';
      filename = `디자인요청_${monthKey(meta.amonth)}${tm}_${sc.file}${kind === 'sel' ? `_선택${ids.length}건` : ''}.${ext}`;
      cover = { title: `${meta.team || '디자인 · VMD · 개발'} 요청서 보관 · ${meta.amonth.getFullYear()}년 ${meta.amonth.getMonth() + 1}월 · ${sc.label}`, sub: '라이브 날짜 기준' };
    }
    toast(format === 'xlsx' ? '엑셀 파일을 만드는 중이에요…' : '워드 파일을 만드는 중이에요… (이미지가 많으면 조금 걸려요)');
    try {
      await downloadExport({ format, ids, cover, filename }, filename);
      toast('파일을 받았어요.');
    } catch (e) {
      toast(e?.message || '파일을 만들지 못했어요.');
    }
  }

  /* ---------- 로그인 전 ---------- */
  if (auth === 'loading') return <div className="lg-page"><div className="hint">불러오는 중…</div></div>;
  if (auth === 'login' || auth === 'change') {
    return (
      <>
        <LoginScreen mode={auth} me={me} onLoggedIn={loggedIn} onChanged={async () => { toast('새 비밀번호로 바꿨어요.'); await loggedIn(); }} onLogout={logout} />
        <Toast msg={toastMsg} />
      </>
    );
  }

  const openRow = openId ? rowMap.get(openId) : null;
  const tab = (v, ic, label, extra) => (
    <a href={'#' + v} aria-current={view === v ? 'page' : undefined}>
      <Icon name={ic} size={18} />
      {label}
      {extra}
    </a>
  );

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="/" onClick={goHome} title="첫 화면으로">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="logo" src="/yogibo-logo.png" alt="Yogibo" width={361} height={144} />
            <span className="brand-div" aria-hidden="true" />
            <span className="brand-sub">본사 협업</span>
          </a>
          {/* 확인할 일 — 내 요청 중 결과가 왔는데 [이대로 확정] 안 한 것 (접속할 때마다 펼침) */}
          <ConfirmTodo rows={rows} loaded={data.loaded} hold={!!openId || !!compose || !!panel || guide} onOpen={openDrawer} toast={toast} onChanged={() => refresh(true)} />
          {me.report && (
            <a className="rp-btn" href="#report" aria-current={view === 'report' ? 'page' : undefined} title="리포트 — 요청 · 작업 · 수정 요청 · 확인 날짜">
              <Icon name="chart" size={18} /><span>리포트</span>
            </a>
          )}
          <button type="button" className="help-btn" aria-label="사용 방법" title="사용 방법" onClick={() => setGuide(true)}><Icon name="help" size={21} /></button>
          <NoticeBell notices={data.notices} onOpen={openNotice} onReadAll={readAllNotices} />
          <AccountMenu
            me={realMe}
            asReq={asReq}
            onAsReq={(on) => { setAsReq(on); setOpenId(null); toast(on ? '요청자 화면으로 바꿨어요. 보기만 바뀌어요.' : '담당 팀 화면으로 돌아왔어요.'); }}
            push={push}
            onPush={togglePush}
            install={install}
            onInstall={doInstall}
            hints={hints}
            onHints={toggleHints}
            onPassword={() => setPanel('password')}
            onUsers={() => { setOpenId(null); setPanel('users'); }}
            onColors={() => setPanel('colors')}
            onLogout={logout}
          />
          {/* 프로젝트 머리: 아이콘 · 이름 · 설명 + 오른쪽 [업무 요청하기] (탭은 아래 .tabbar — 위에 붙어 따라옴)
              12-04 오후 피드백 6번: 버튼을 이 줄 오른쪽(프로필 바로 밑)에 크게. 스크롤로 이 줄이 가려지면 탭 줄에 작은 버튼이 나옴(.ask-mini) */}
          <div className="proj">
            <span className="proj-ic"><Icon name="clipboard" size={26} /></span>
            <div className="proj-t">
              <h1>디자인 요청 데스크</h1>
              <p>디자인 · VMD · 개발, 요청부터 확정까지 한곳에서</p>
            </div>
            <button type="button" ref={askRef} className="btn primary ask-btn" onClick={() => openCompose()}><Icon name="plus" size={20} />업무 요청하기</button>
          </div>
        </div>
      </header>
      <div className="tabbar">
        <div className="wrap">
          <nav className="tabs" aria-label="화면 전환">
            {tab('feed', 'inbox', '피드')}
            {me.isAdmin && tab('mine', 'user', '내 업무', <span className="n mono">{rows.filter((x) => isTodo(x) && toMe(x, me)).length}</span>)}
            {tab('list', 'list', '요청 목록', <span className="n mono">{nOpen}</span>)}
            {tab('schedule', 'calendar', '일정표')}
            {me.isAdmin && tab('archive', 'folder', '문서 보관')}
          </nav>
          {askHidden && <button type="button" className="btn primary sm ask-mini" onClick={() => openCompose()}><Icon name="plus" size={17} />업무 요청하기</button>}
        </div>
      </div>

      <div className="wrap">
        {me.preview && (
          <div className="as-req" role="status">
            <Icon name="eye" size={19} />
            <span><b>요청자 화면으로 보는 중이에요.</b> 요청하는 분 · 다른 부서에게 보이는 그대로예요.<small>보기만 바뀌어요 — 남기는 글이나 누르는 버튼은 내 계정(담당 팀)으로 저장돼요.</small></span>
            <button type="button" className="btn sm" onClick={() => { setAsReq(false); toast('담당 팀 화면으로 돌아왔어요.'); }}>담당 팀 화면으로</button>
          </div>
        )}
        {askPush && (
          <div className="ask-push">
            <Icon name="bell" size={20} />
            <div>
              <b>알림을 켜 두세요</b>
              <span>{me.isAdmin ? '새 요청이나 수정 요청이 오면 바로 알려 드려요.' : '상태가 바뀌거나 시안이 오면 바로 알려 드려요.'}</span>
              <span className="hint-long">창을 닫아도 윈도우 알림으로 와요.</span>
            </div>
            <button type="button" className="btn primary sm" onClick={() => togglePush(true)}>알림 켜기</button>
            <button type="button" className="btn ghost sm" onClick={() => { setAskPush(false); store.set(ASK_KEY, me.uid); }}>나중에</button>
          </div>
        )}
        <div className="banner" hidden={!banner}>{banner}</div>
        <main>
          {view === 'feed' && <FeedView key={'f' + home} rows={rows} me={me} who={whose.feed} onWho={(feed) => setWhose((c) => ({ ...c, feed }))} loaded={data.loaded} onOpen={openDrawer} onCompose={openCompose} toast={toast} onChanged={() => refresh(true)} onZoom={zoomTo} />}
          {view === 'mine' && <MyWorkView key={'m' + home} rows={rows} me={me} loaded={data.loaded} onOpen={openDrawer} />}
          {view === 'list' && <ListView key={'l' + home} rows={rows} me={me} who={whose.list} onWho={(list) => setWhose((c) => ({ ...c, list }))} loaded={data.loaded} onOpen={openDrawer} onCompose={openCompose} />}
          {view === 'schedule' && <ScheduleView key={'s' + home} rows={rows} me={me} onOpen={openDrawer} onColors={me.isAdmin ? () => setPanel('colors') : null} />}
          {view === 'archive' && me.isAdmin && <ArchiveView key={'a' + home} rows={rows} onOpen={openDrawer} onExport={onExport} />}
          {view === 'report' && me.report && <ReportView key={'r' + home} onOpen={openDrawer} />}
        </main>
      </div>

      {/* 업무 요청하기 팝업 — 닫아도 내용이 남게 늘 그려 두고 숨김. 배경을 눌러도 안 닫힘(X 로만).
          key = 계정 — 다른 계정으로 들어오면 그 사람 임시저장으로 새로 그림 (12-10) */}
      <div className="overlay" hidden={!compose}>
        <Compose
          key={me.uid || '-'}
          compose={compose}
          me={me}
          roster={data.roster}
          rows={rows}
          rowMap={rowMap}
          editing={editing}
          onClose={closeCompose}
          onCancelEdit={cancelEdit}
          onEditSaved={editSaved}
          onSubmitted={() => refresh(true)}
          onOpen={openSent}
          toast={toast}
          onZoom={zoomTo}
        />
      </div>

      {(openRow || panel === 'users') && (
        <div className="overlay">
          {panel === 'users' ? (
            <UsersEditor roster={data.roster} me={realMe} onClose={closeDrawer} onSaved={() => refresh(true)} toast={toast} />
          ) : (
            <Drawer
              key={openRow.r.id}
              row={openRow}
              me={me}
              roster={data.roster}
              onRead={onNoticeRead}
              onClose={closeDrawer}
              onEdit={startEdit}
              onAlert={(title, msg) => setAlert({ title, msg })}
              refresh={() => refresh(true)}
              toast={toast}
              onZoom={zoomTo}
              onExport={onExport}
              rowMap={rowMap}
              onOpen={openDrawer}
            />
          )}
        </div>
      )}
      {panel === 'password' && (
        <div className="modal-bg" role="dialog" aria-modal="true" aria-label="비밀번호 바꾸기">
          <div className="modal pw-box">
            <b>비밀번호 바꾸기</b>
            <p>바꾸면 다른 기기에서는 다시 로그인해야 해요.</p>
            <PasswordFields needCurrent submitLabel="바꾸기" onCancel={() => setPanel(null)} onDone={() => { setPanel(null); toast('비밀번호를 바꿨어요.'); }} />
          </div>
        </div>
      )}
      {panel === 'colors' && realMe.isAdmin && <ColorModal me={realMe} roster={data.roster} onClose={() => setPanel(null)} onSaved={() => refresh(true)} toast={toast} />}
      {guide && <GuideModal me={me} rows={rows} install={install} onInstall={doInstall} onClose={() => setGuide(false)} onOpen={openDrawer} />}
      {alert && <AlertBox title={alert.title} msg={alert.msg} onClose={() => setAlert(null)} />}
      <Lightbox src={zoom?.src} list={zoom?.list} onNav={(src) => setZoom((z) => (z ? { ...z, src } : z))} onClose={() => setZoom(null)} toast={toast} />
      <Toast msg={toastMsg} />
    </>
  );
}
