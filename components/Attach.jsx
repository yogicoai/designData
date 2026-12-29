'use client';
/* 첨부 (12-02) — 프로젝트 요청서 · 간단 요청 · 댓글/수정 요청이 같이 쓰는 올리기와 파일 줄.
   한 번에 골라도 이미지(PNG · JPG · GIF · WEBP)는 썸네일로, 그 밖의 파일은 이름 줄로 나뉨. 용량 제한 없음, 어떤 확장자든(실행 파일만 빼고).
   큰 파일도 있어서 올리는 중 % 와 [취소] 를 보여 줌 */
import { useEffect, useRef, useState } from 'react';
import { Icon, copyText } from './ui';
import { uploadFile, deleteFile, dropboxLink } from '@/lib/client/api';
import { MAX_IMG } from '@/lib/shared/constants';
import { MAX_FILES, BLOCKED_MSG, blockedFile, extOf, fileGroup, fmtSize, isImageFile } from '@/lib/shared/files';

let seq = 0;

/* imgs  = 이미지 [{ k, id, local, busy, pct }]
   files = 그 밖의 파일 [{ k, id, name, size, busy, pct }]
   onImage(id, first) = 이미지 한 장이 다 올라갔을 때 (first = 이번에 고른 것 중 첫 장) */
export function useAttach({ role, toast, imgWord = '이미지', maxImg = MAX_IMG, maxFiles = MAX_FILES, onImage, init }) {
  const [imgs, setImgs] = useState(() => init?.imgs || []);
  const [files, setFiles] = useState(() => init?.files || []);
  const now = useRef({ imgs, files });
  now.current = { imgs, files };
  const stopAll = () => [...now.current.imgs, ...now.current.files].forEach((x) => x.ctl?.abort());
  useEffect(() => stopAll, []); // 창을 닫으면 올리던 것도 멈춤

  // hero = '대표 상품' 칸에서 올린 이미지 (12-29 — 레퍼런스와 따로 보임)
  // asFile = 이미지도 썸네일 말고 파일 줄로 (프로젝트 요청서 '기획안 · 원본 자료' 칸 — 기획안 JPG 등, 12-09)
  async function add(list, { asFile = false, hero = false } = {}) {
    const all = [...(list || [])];
    if (!all.length) return;
    const isImg = (f) => !asFile && isImageFile(f);
    const say = [];
    const bad = all.filter((f) => blockedFile(f.name));
    const empty = all.filter((f) => !f.size && !blockedFile(f.name));
    const ok = all.filter((f) => f.size && !blockedFile(f.name));
    if (bad.length) say.push(`${bad[0].name}${bad.length > 1 ? ` 등 ${bad.length}개` : ''}: ${BLOCKED_MSG}`);
    if (empty.length) say.push(`${empty[0].name}: 빈 파일이라 올릴 수 없어요.`);
    const take = (arr, max, have, word, unit) => {
      const room = Math.max(0, max - have);
      if (arr.length > room) say.push(room ? `${word} 최대 ${max}${unit}까지라 ${room}${unit}만 올려요.` : `${word} 최대 ${max}${unit}까지예요.`);
      return arr.slice(0, room);
    };
    const jobs = [
      ...take(ok.filter(isImg), maxImg, now.current.imgs.length, `${imgWord}는`, '장').map((file) => ({ file, img: true, local: URL.createObjectURL(file) })),
      ...take(ok.filter((f) => !isImg(f)), maxFiles, now.current.files.length, '파일은', '개').map((file) => ({ file, img: false })),
    ].map((j) => ({ ...j, k: 'at' + ++seq, ctl: new AbortController() }));
    if (say.length) toast(say.join(' '));
    if (!jobs.length) return;
    // 먼저 모두 줄에 세우고 하나씩 올림 — 아직 차례가 안 온 파일도 보이고, 다 올라가기 전엔 보내지지 않음
    const ims = jobs.filter((j) => j.img).map((j) => ({ k: j.k, id: null, local: j.local, busy: true, pct: 0, ctl: j.ctl, ...(hero ? { hero } : {}) }));
    const fls = jobs.filter((j) => !j.img).map((j) => ({ k: j.k, id: null, name: j.file.name, size: j.file.size, busy: true, pct: 0, ctl: j.ctl }));
    now.current = { imgs: [...now.current.imgs, ...ims], files: [...now.current.files, ...fls] };
    if (ims.length) setImgs((c) => [...c, ...ims]);
    if (fls.length) setFiles((c) => [...c, ...fls]);
    let first = true;
    for (const j of jobs) {
      if (j.ctl.signal.aborted) continue;
      const put = j.img ? setImgs : setFiles;
      const patch = (v) => put((c) => c.map((x) => (x.k === j.k ? { ...x, ...v } : x)));
      try {
        const id = await uploadFile(j.file, role, { signal: j.ctl.signal, onProgress: (pct) => patch({ pct }) });
        if (j.ctl.signal.aborted) { deleteFile(id); continue; }
        patch({ id, busy: false, pct: null, ctl: null });
        if (j.img) { onImage?.(id, first); first = false; }
      } catch (e) {
        put((c) => c.filter((x) => x.k !== j.k));
        if (e?.code !== 'aborted') toast(`${j.file.name || imgWord}: ${e?.message && e.code !== 'server' ? e.message : '올리지 못했어요. 다시 시도해 주세요.'}`);
      }
    }
  }

  /* 하나 빼기 (올리는 중이면 취소). del = 아직 요청에 붙지 않은 것이라 저장소에서도 지움 */
  const drop = (put) => (x, del) => {
    x.ctl?.abort();
    put((c) => c.filter((y) => y.k !== x.k));
    if (del && x.id) deleteFile(x.id);
  };
  const set = ({ imgs: a = [], files: b = [] } = {}) => { stopAll(); setImgs(a); setFiles(b); };
  return {
    imgs, files, add, set,
    clear: () => set(),
    removeImg: drop(setImgs),
    removeFile: drop(setFiles),
    busy: imgs.some((x) => x.busy) || files.some((x) => x.busy),
  };
}

/* 저장된 요청서 → 첨부 목록 (고치기 · 임시저장 되살리기) */
export const attachOf = (d) => ({
  imgs: (d?.refImages || []).map((id) => ({ k: id, id, ...(d.heroImages?.includes(id) ? { hero: true } : {}) })),
  files: (d?.refFiles || []).filter((x) => x?.id).map((x) => ({ k: x.id, id: x.id, name: x.name, size: x.size })),
});

/* 끌어다 놓은 것에서 파일만 — 폴더는 통째로 못 올림 */
export function droppedFiles(dt, toast) {
  const out = [];
  let dirs = 0;
  const items = [...(dt?.items || [])].filter((it) => it.kind === 'file');
  if (items.length) {
    for (const it of items) {
      if (it.webkitGetAsEntry?.()?.isDirectory) { dirs++; continue; }
      const f = it.getAsFile();
      if (f) out.push(f);
    }
  } else out.push(...(dt?.files || []));
  if (dirs) toast?.('폴더는 그대로 올릴 수 없어요. ZIP 으로 압축해서 올려 주세요.');
  return out;
}
export const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');

export const busyText = (x) => (x.pct >= 100 ? '마무리 중…' : x.pct > 0 ? `올리는 중 ${x.pct}%` : '올리는 중…');

function Ext({ name }) {
  return <span className="af-ext" data-g={fileGroup(name)} aria-hidden="true">{(extOf(name) || '파일').toUpperCase().slice(0, 5)}</span>;
}

/* 쓰는 중: 이름 · 크기(올리는 중 %) · 빼기/취소 */
export function FileRows({ files, onRemove }) {
  if (!files?.length) return null;
  return (
    <ul className="af-list" aria-label="첨부 파일">
      {files.map((x) => (
        <li key={x.k}>
          <Ext name={x.name} />
          <span className="af-name" title={x.name}>{x.name}</span>
          <span className="af-size">{x.busy ? (x.pct > 0 ? `${busyText(x)} · ${fmtSize(x.size)}` : `올리는 중… · ${fmtSize(x.size)}`) : fmtSize(x.size)}</span>
          <button type="button" className="af-x" aria-label={x.busy ? `${x.name} 올리기 취소` : `${x.name} 빼기`} onClick={() => onRemove(x)}>{x.busy ? '취소' : '✕'}</button>
          {x.busy && <span className="af-bar" aria-hidden="true"><i style={{ width: `${x.pct || 0}%` }} /></span>}
        </li>
      ))}
    </ul>
  );
}

/* 보는 화면: 이름(누르면 받기) · 크기 · 드롭박스 링크 */
export function FileList({ files, toast }) {
  const [busy, setBusy] = useState('');
  if (!files?.length) return null;
  async function copyLink(f) {
    setBusy(f.id);
    try {
      const j = await dropboxLink({ link: { url: `/api/files/${f.id}/link` } });
      await copyText(j.url, toast, `‘${f.name}’ 드롭박스 링크를 복사했어요.`);
    } catch (e) { toast(e?.message || '링크를 만들지 못했어요.'); }
    finally { setBusy(''); }
  }
  return (
    <ul className="af-list" aria-label="첨부 파일">
      {files.map((f) => (
        <li key={f.id}>
          <Ext name={f.name} />
          <a className="af-name" href={`/api/files/${f.id}?dl=1`} download title={`${f.name} 받기`}>{f.name}</a>
          <span className="af-size">{fmtSize(f.size)}</span>
          <a className="af-act" href={`/api/files/${f.id}?dl=1`} download aria-label={`${f.name} 받기`}><Icon name="download" size={14} />받기</a>
          <button type="button" className="af-act" disabled={busy === f.id} onClick={() => copyLink(f)}><Icon name="link" size={14} />{busy === f.id ? '만드는 중…' : '링크 복사'}</button>
        </li>
      ))}
    </ul>
  );
}
