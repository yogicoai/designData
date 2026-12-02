/* 첨부 파일 (2026-12-02) — 사용자: "용량 제한 안 주면 안 되니 · 용량 자체가 큰 것도 있고 파일 확장자도 다양할 수 있어서"
   - 용량 제한 없음 — 큰 파일은 조각으로 나눠 올림(이 PC 64MB · 드롭박스 API 150MB 넘을 때)
   - 어떤 확장자든 받음. 누르면 바로 실행되는 파일(BLOCKED)만 막음 — 꼭 보내야 하면 ZIP 으로
   - 이미지(PNG · JPG · GIF · WEBP)는 썸네일 · 위치 표시, 그 밖의 파일은 이름 · 크기 줄로 보이고 받기만 됨
     (서버도 이미지가 아닌 파일은 화면에 띄우지 않고 늘 '받기'로만 내려줌) */
import { IMG_TYPES } from './constants.js';

export const MAX_FILES = 20; // 요청서 한 건 (이미지 20장과 따로 셈)
export const MAX_POST_FILES = 10; // 글 하나

/* 확장자(소문자) — 없으면 '' */
export const extOf = (name) => (/\.([A-Za-z0-9]{1,12})$/.exec(String(name || '').trim())?.[1] || '').toLowerCase();

const IMG_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
/* 브라우저가 알려 준 형식, 비어 있으면 확장자로 */
export const typeOfFile = (f) => String(f?.type || IMG_BY_EXT[extOf(f?.name)] || '').toLowerCase();
export const isImageFile = (f) => IMG_TYPES.includes(typeOfFile(f));

/* 누르면 바로 실행되는 파일은 받지 않음 */
const BLOCKED = new Set(['exe', 'msi', 'msix', 'appx', 'bat', 'cmd', 'com', 'scr', 'pif', 'cpl', 'vbs', 'vbe', 'wsf', 'wsh', 'hta', 'ps1', 'psm1', 'lnk', 'reg', 'jar']);
export const blockedFile = (name) => BLOCKED.has(extOf(name));
export const BLOCKED_MSG = '실행 파일은 올릴 수 없어요. 꼭 필요하면 ZIP 으로 압축해서 올려 주세요.';

/* 저장할 이름 — 맥에서 온 풀어쓴 한글은 합치고, 파일 이름에 못 쓰는 글자 · 글자 순서를 속이는 기호 · 끝의 점은 뺌.
   너무 길면 앞부분만 줄이고 확장자는 남김 */
export function cleanFileName(name, fallback = '파일') {
  const n = String(name || '')
    .normalize('NFC')
    .replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
  const ext = /\.[A-Za-z0-9]{1,12}$/.exec(n)?.[0] || '';
  const stem = (ext ? n.slice(0, -ext.length) : n).slice(0, 120).trim();
  return (stem || fallback) + ext;
}

/* 12.3MB · 850KB */
export function fmtSize(n) {
  const v = Number(n) || 0;
  const one = (x) => x.toFixed(1).replace(/\.0$/, '');
  if (v >= 1024 ** 3) return one(v / 1024 ** 3) + 'GB';
  if (v >= 1024 ** 2) return one(v / 1024 ** 2) + 'MB';
  if (v >= 1024) return Math.round(v / 1024) + 'KB';
  return v + 'B';
}

/* 파일 줄 왼쪽 확장자 표시 색 묶음 */
const GROUPS = {
  pdf: ['pdf'],
  ppt: ['ppt', 'pptx', 'pps', 'ppsx', 'key'],
  xls: ['xls', 'xlsx', 'xlsm', 'csv', 'numbers'],
  doc: ['doc', 'docx', 'hwp', 'hwpx', 'txt', 'md', 'rtf', 'pages'],
  art: ['psd', 'psb', 'ai', 'eps', 'indd', 'idml', 'xd', 'fig', 'sketch', 'svg', 'tif', 'tiff', 'heic', 'heif', 'avif', 'bmp', 'raw', 'skp', 'dwg', 'dxf'],
  av: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'wmv', 'm4v', 'mp3', 'wav', 'm4a', 'aep', 'prproj'],
};
const GROUP_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, list]) => list.map((e) => [e, g])));
export const fileGroup = (name) => GROUP_OF[extOf(name)] || 'etc';

/* 글 없이 파일만 보냈을 때 본문 */
export const filesText = (files) => (files?.length ? `파일 보냄 — ${files.map((f) => f.name).join(' · ')}` : '');
