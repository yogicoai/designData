/* 브라우저 → API 호출 헬퍼 */
import { BLOCKED_MSG, blockedFile, typeOfFile } from '../shared/files.js';

export class ApiError extends Error {
  constructor(code, message, status) {
    super(message || code);
    this.code = code;
    this.status = status;
  }
}

function errorOf(status, body) {
  const code = body?.code || 'http_' + status;
  // 로그인이 끊겼거나(만료·비밀번호 변경) 새 비밀번호를 정해야 하면 화면에 알림 → 로그인 창으로
  if ((code === 'login' || code === 'pw_change') && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('drq-auth', { detail: code }));
  return new ApiError(code, body?.message || '요청을 처리하지 못했어요.', status);
}
async function toError(res) {
  let body = null;
  try { body = await res.json(); } catch {}
  return errorOf(res.status, body);
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(path, {
    method,
    signal,
    cache: 'no-store',
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return null;
  return res.json();
}

/* 파일 내용 보내기 — 큰 파일은 오래 걸려서 얼마나 갔는지(바이트) 알려 주고 취소할 수 있게 XMLHttpRequest 로 */
function send(url, body, { onLoad, signal } = {}) {
  return new Promise((resolve, reject) => {
    const stopped = () => new ApiError('aborted', '올리기를 취소했어요.');
    if (signal?.aborted) { reject(stopped()); return; }
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    if (onLoad) x.upload.onprogress = (e) => onLoad(e.loaded);
    x.onload = () => {
      let j = null;
      try { j = JSON.parse(x.responseText); } catch {}
      if (x.status >= 200 && x.status < 300) resolve(j);
      else reject(errorOf(x.status, j));
    };
    x.onerror = () => reject(new ApiError('network', '네트워크가 끊겨 올리지 못했어요. 다시 시도해 주세요.'));
    x.onabort = () => reject(stopped());
    signal?.addEventListener('abort', () => x.abort(), { once: true });
    x.send(body);
  });
}
/* 보낸 바이트 → % (바뀔 때만) */
const meter = (file, onProgress) => {
  let last = -1;
  return (n) => {
    const pct = Math.min(100, Math.floor((n / file.size) * 100));
    if (pct !== last) { last = pct; onProgress?.(pct); }
  };
};

/* 큰 파일은 part 크기로 잘라 차례대로 — 중간에 네트워크가 끊겨도 그 조각부터 이어서 (1초 … 30초 쉬며 6번까지 다시) */
const rest = (ms, signal) => new Promise((done) => {
  const t = setTimeout(done, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); done(); }, { once: true });
});
async function sendParts(url, file, part, { onLoad, signal }) {
  let at = 0;
  let miss = 0;
  while (at < file.size) {
    const from = at;
    let err = null;
    try {
      const j = await send(`${url}?at=${from}`, file.slice(from, from + part), { signal, onLoad: (n) => onLoad(Math.min(from + n, file.size)) });
      at = Number.isSafeInteger(j?.next) && j.next >= 0 ? Math.min(j.next, file.size) : from; // 서버가 알려 준 다음 자리
      if (at > from) { miss = 0; continue; }
    } catch (e) {
      const again = e.code === 'network' || e.status === 408 || e.status === 429 || e.status >= 500;
      if (!again) throw e;
      err = e;
    }
    if (++miss > 6) throw err || new ApiError('network', '네트워크가 끊겨 올리지 못했어요. 다시 시도해 주세요.');
    await rest([1, 2, 4, 8, 15, 30][miss - 1] * 1000, signal);
    if (signal?.aborted) throw new ApiError('aborted', '올리기를 취소했어요.');
  }
}

/* 올리는 동안 창을 닫거나 새로고침하면 한 번 물어봄 */
let uploading = 0;
const askLeave = (e) => { e.preventDefault(); e.returnValue = ''; };
const begin = () => { if (uploading++ === 0) window.addEventListener('beforeunload', askLeave); };
const end = () => { if (--uploading === 0) window.removeEventListener('beforeunload', askLeave); };

/* 파일 하나 올리기 → 파일 id. 이미지 · 그 밖의 파일 모두, 원본 그대로 · 용량 제한 없음(12-02).
   드롭박스 모드면 브라우저가 드롭박스 임시 업로드 주소로 직접 올리고(서버 용량 제한 회피),
   큰 파일이거나 직접 올리기가 막히면 조각으로 나눠 서버를 거쳐 올린다. 마지막에 commit 으로 서버가 끝까지 올라갔는지 확인한다. */
export async function uploadFile(file, role, { onProgress, signal } = {}) {
  if (!file.size) throw new ApiError('empty', '빈 파일이라 올릴 수 없어요.');
  if (role !== 'res' && blockedFile(file.name)) throw new ApiError('blocked', BLOCKED_MSG);
  const { id, upload } = await api('/api/files', { method: 'POST', body: { name: file.name || 'image', type: typeOfFile(file), size: file.size, role } });
  const commit = () => api(`/api/files/${id}/commit`, { method: 'POST' });
  const opt = { onLoad: meter(file, onProgress), signal };
  begin();
  try {
    let sent = false;
    if (upload?.direct && upload.url) {
      try { await send(upload.url, file, opt); sent = true; } catch (e) {
        if (e?.code === 'aborted') throw e;
        // 응답만 못 읽었고(CORS 등) 실제로는 올라갔을 수 있으니 먼저 확인
        if (e?.code === 'network') { try { await commit(); return id; } catch {} }
      }
    }
    if (!sent && upload?.part && file.size > upload.part) await sendParts(`/api/files/${id}/part`, file, upload.part, opt);
    else if (!sent) await send(`/api/files/${id}/content`, file, opt);
    await commit();
    return id;
  } catch (e) {
    deleteFile(id); // 못 올렸거나 취소 — 만들어 둔 자리 지움
    throw e;
  } finally { end(); }
}

export const deleteFile = (id) => api(`/api/files/${id}`, { method: 'DELETE' }).catch(() => {});

/* 결과물(완성본) 한 개 올리기 — 디자인팀, 용량 제한 없음. 드롭박스면 브라우저가 직접, 아니면 서버 경유(흘려서 저장).
   큰 파일(big)은 조각으로 올려 임시 자리에 두었다가 서버가 그 차수 폴더로 옮김
   track = 협업 요청의 함께하는 팀 이름 (12-10 — 결과물/<팀>/N차완성본) */
export async function uploadResult(reqId, round, file, { onProgress, track = '' } = {}) {
  const { upload, rel, big } = await api(`/api/requests/${reqId}/results`, { method: 'POST', body: { round, name: file.name, size: file.size, track } });
  const viaParts = async () => {
    const fileId = await uploadFile(file, 'res', { onProgress });
    try { return (await api(`/api/requests/${reqId}/results/confirm`, { method: 'POST', body: { fileId, round, track } })).rel; } catch (e) { deleteFile(fileId); throw e; }
  };
  if (big) return viaParts();
  const opt = { onLoad: meter(file, onProgress) };
  // 드롭박스에 보일 때까지 서버가 잠깐 기다려 줌 → 바로 다시 읽는 목록에 빠지지 않게
  const confirm = () => api(`/api/requests/${reqId}/results/confirm`, { method: 'POST', body: { rel } });
  begin();
  try {
    if (upload?.direct && upload.url) {
      let sent = false;
      try { await send(upload.url, file, opt); sent = true; } catch (e) {
        // 응답만 못 읽었을 수 있으니(CORS 등) 실제로 올라갔는지 먼저 확인 (같은 파일이 두 번 들어가지 않게)
        if (e?.code === 'network') { try { await confirm(); return rel; } catch {} }
      }
      if (sent) { await confirm(); return rel; }
    }
    if (upload?.part && file.size > upload.part) return await viaParts();
    await send(`/api/requests/${reqId}/results/content?p=${encodeURIComponent(rel)}`, file, opt);
    return rel;
  } finally { end(); }
}

/* 이미지·결과물 화면 주소 → 다운로드 주소 · 드롭박스 링크 API (앱이 내려주는 주소만, 미리보기 blob: 은 null) */
export function fileActions(src) {
  const s = String(src || '');
  let m = s.match(/^\/api\/files\/([a-f0-9]{24})$/);
  if (m) return { dl: `${s}?dl=1`, link: { url: `/api/files/${m[1]}/link` } };
  m = s.match(/^\/api\/requests\/([^/?]+)\/results\/file\?p=([^&]+)$/);
  if (m) return { dl: `${s}&dl=1`, link: { url: `/api/requests/${m[1]}/results/link`, body: { rel: decodeURIComponent(m[2]) } } };
  return null;
}
export const dropboxLink = (act) => api(act.link.url, { method: 'POST', body: act.link.body || {} });

/* 엑셀·워드 받기 */
export async function downloadExport(body, filename) {
  const res = await fetch('/api/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await toError(res);
  // 큰 파일은 서버가 드롭박스에 올리고 받기 링크만 줌 → 그 링크로 이동하면 파일 이름 그대로 내려받아짐
  if ((res.headers.get('content-type') || '').includes('application/json')) {
    const { url } = await res.json();
    if (!url) throw new ApiError('export', '파일을 만들지 못했어요.');
    location.href = url;
    return;
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
