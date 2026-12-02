/* 드롭박스 경로 → 이 PC 폴더.
   DROPBOX_LOCAL_DIR(드롭박스 동기화 폴더 맨 위)가 있으면 그곳, 없으면 ./.data/dropbox (개발용 흉내).
   (주의: Node 24 의 fs.rm/rmSync 는 한글 경로에서 죽는 일이 있어 unlink/rmdir 만 씀) */
import fs from 'node:fs';
import os from 'node:os';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const kind = 'local';
export const enabled = () => true;

const base = () => path.resolve(/*turbopackIgnore: true*/ process.env.DROPBOX_LOCAL_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data', 'dropbox'));
export function osPath(p) {
  const parts = String(p).split('/').filter(Boolean);
  if (parts.some((x) => x === '..' || x === '.')) throw new Error('잘못된 경로');
  return path.join(/*turbopackIgnore: true*/ base(), ...parts);
}

export async function uploadTarget() {
  return { direct: false };
}

async function freeName(p) {
  const ext = path.posix.extname(p);
  const stem = p.slice(0, p.length - ext.length);
  let cand = p;
  for (let i = 1; await stat(cand); i++) cand = `${stem} (${i})${ext}`;
  return cand;
}

export async function putBytes(p, buf, { autorename = false } = {}) {
  const dest = autorename ? await freeName(p) : p;
  await fsp.mkdir(path.dirname(osPath(dest)), { recursive: true });
  await fsp.writeFile(osPath(dest), buf);
  return dest;
}

/* 큰 결과물 파일은 메모리에 다 올리지 않고 흘려서 저장 */
export async function putStream(p, webStream, { autorename = false, maxBytes } = {}) {
  const dest = autorename ? await freeName(p) : p;
  const file = osPath(dest);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  let n = 0;
  const src = Readable.fromWeb(webStream);
  src.on('data', (c) => { n += c.length; if (maxBytes && n > maxBytes) src.destroy(new Error('too_large')); });
  try {
    await pipeline(src, fs.createWriteStream(file));
  } catch (e) {
    try { await fsp.unlink(file); } catch {}
    throw e;
  }
  return dest;
}

/* 드롭박스 앱 · 백신이 방금 쓴 파일을 붙잡고 있으면(EBUSY·EPERM) 조금 기다렸다 다시 (12-02, 큰 파일) */
async function patient(fn) {
  for (let i = 1; ; i++) {
    try { return await fn(); } catch (e) {
      if (i > 6 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 200 * i));
    }
  }
}

/* 큰 파일은 조각으로 나눠 받음 (12-02) — 한 번에 5분 넘게 올리면 서버가 연결을 끊고(Node 기본값), 와이파이가 끊기면 처음부터 다시라서.
   다 모일 때까지는 드롭박스 폴더 밖(윈도우 임시 폴더)에 두었다가 finishParts 로 한 번에 옮김 → 드롭박스가 반쪽 파일을 동기화하지 않음 */
export const WHOLE_MAX = 64 * 1024 * 1024; // 이보다 크면 조각으로
export const PART = 8 * 1024 * 1024;
const partDir = () => path.join(/*turbopackIgnore: true*/ os.tmpdir(), 'drq-upload');
const partFile = (p) => path.join(/*turbopackIgnore: true*/ partDir(), path.posix.basename(p) + '.part');
const sizeOf = (file) => fsp.stat(file).then((s) => s.size, () => 0);

/* at 자리에 한 조각 → { next: 다음에 보낼 자리 }. 같은 조각이 또 와도 같은 자리에 다시 쓰므로 괜찮고, 앞 조각이 빠졌으면 있는 데까지를 알려 줌 */
export async function putPart(p, at, buf) {
  const file = partFile(p);
  await fsp.mkdir(partDir(), { recursive: true });
  const have = await sizeOf(file);
  if (at > have) return { next: have };
  const fh = await patient(() => fsp.open(file, have ? 'r+' : 'w'));
  try {
    for (let n = 0; n < buf.length;) n += (await fh.write(buf, n, buf.length - n, at + n)).bytesWritten;
  } finally { await fh.close(); }
  return { next: at + buf.length };
}

/* 다 모였으면 제자리로 → true (이미 옮긴 뒤 다시 물어봐도 true) */
export async function finishParts(p, size) {
  const from = partFile(p);
  const dest = osPath(p);
  if ((await sizeOf(from)) !== size) return (await stat(p))?.size === size;
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  try { await patient(() => fsp.rename(from, dest)); } catch (e) {
    if (e.code !== 'EXDEV') throw e; // 드롭박스 폴더가 다른 드라이브면 복사
    await fsp.copyFile(from, dest);
    await fsp.unlink(from).catch(() => {});
  }
  return true;
}
export async function dropParts(p) {
  await fsp.unlink(partFile(p)).catch(() => {});
}
/* 올리다 만 조각(창을 닫은 경우 등) — 이틀 지나면 지움 */
export async function sweepParts() {
  const old = Date.now() - 2 * 86400_000;
  for (const n of await fsp.readdir(partDir()).catch(() => [])) {
    const file = path.join(/*turbopackIgnore: true*/ partDir(), n);
    const s = await fsp.stat(file).catch(() => null);
    if (s?.isFile() && s.mtimeMs < old) await fsp.unlink(file).catch(() => {});
  }
}

export async function stat(p) {
  try {
    const s = await fsp.stat(osPath(p));
    return s.isFile() ? { size: s.size } : null;
  } catch { return null; }
}

export async function isDir(p) {
  try { return (await fsp.stat(osPath(p))).isDirectory(); } catch { return false; }
}

export async function move(from, to) {
  const dest = await freeName(to);
  await fsp.mkdir(path.dirname(osPath(dest)), { recursive: true });
  await patient(() => fsp.rename(osPath(from), osPath(dest)));
  return dest;
}

export async function mkdir(p) {
  await fsp.mkdir(osPath(p), { recursive: true });
}

/* 폴더 안 목록 (recursive 면 하위까지). rel = 폴더 기준 상대 경로 */
export async function list(dir, { recursive = false } = {}) {
  const out = [];
  async function walk(d, prefix) {
    let ents;
    try { ents = await fsp.readdir(osPath(d), { withFileTypes: true }); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    for (const e of ents) {
      if (e.name === 'desktop.ini' || e.name.startsWith('.')) continue;
      const rel = prefix ? prefix + '/' + e.name : e.name;
      const p = d + '/' + e.name;
      if (e.isDirectory()) {
        out.push({ rel, folder: true });
        if (recursive) await walk(p, rel);
      } else if (e.isFile()) {
        const s = await fsp.stat(osPath(p)).catch(() => null);
        out.push({ rel, folder: false, size: s?.size || 0, modified: s?.mtime?.toISOString() || '' });
      }
    }
  }
  await walk(dir, '');
  return out;
}

export async function link() {
  return null;
}

export async function read(p) {
  return fsp.readFile(osPath(p));
}

export function readStream(p) {
  return fs.createReadStream(osPath(p));
}

export async function remove(p) {
  try { await fsp.unlink(osPath(p)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

export async function removeDirIfEmpty(dir) {
  try {
    const p = osPath(dir);
    if (!(await fsp.readdir(p)).filter((n) => n !== 'desktop.ini').length) {
      try { await fsp.unlink(path.join(/*turbopackIgnore: true*/ p, 'desktop.ini')); } catch {}
      await fsp.rmdir(p);
    }
  } catch {}
}

export const describe = () => (process.env.DROPBOX_LOCAL_DIR ? `이 PC 드롭박스 폴더 ${base()}` : `개발용 폴더 ${base()}`);
