/* 선 아이콘 (24×24, stroke 1.8, 둥근 끝) — 예전 3D 그라데이션 아이콘을 대체 (B+ 디자인, 2026-11-17)
   이름은 예전 것과 같게 둬서 화면 코드는 그대로 쓴다 */
const clipboard = '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9.5 3h5a1 1 0 0 1 1 1v1.5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M9 13l2 2 4-4"/>';
const inbox = '<path d="M4 13.5l2.4-7.2A2 2 0 0 1 8.3 5h7.4a2 2 0 0 1 1.9 1.3L20 13.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20"/>';
const calendar = '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>';
const folder = '<path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.4a1.5 1.5 0 0 1 1.2.6L12 7.5h6a2.5 2.5 0 0 1 2.5 2.5v7.5A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5z"/>';
const user = '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>';
const target = '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>';
const layers = '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>';
const doc = '<path d="M14 3H7.5A2.5 2.5 0 0 0 5 5.5v13A2.5 2.5 0 0 0 7.5 21h9a2.5 2.5 0 0 0 2.5-2.5V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>';
const chat = '<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z"/>';
const check = '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8 5.7-5.8"/>';
const search = '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>';
const image = '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-5-5-8.5 9"/>';
const lock = '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>';
const close = '<path d="M6 6l12 12M18 6L6 18"/>';
const team = '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14a6 6 0 0 1 3.5 5.5"/>';

const download = '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19.5h14"/>';
const upload = '<path d="M12 15.5V4.5M7.5 9L12 4.5 16.5 9"/><path d="M5 19.5h14"/>';
const link = '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>';

const bell = '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2H4.5z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>';
const clock = '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>';
const key = '<circle cx="8" cy="15" r="3.5"/><path d="M10.5 12.5L19 4M15.5 7.5l2.5 2.5M17.5 5.5l1.5 1.5"/>';
const logout = '<path d="M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14"/><path d="M10 8l-4 4 4 4M6 12h9"/>';
const pencil = '<path d="M15.5 5.5l3 3L9 18H6v-3z"/><path d="M13.5 7.5l3 3"/>';
const install = '<rect x="3.5" y="4.5" width="17" height="12" rx="2.5"/><path d="M9 20h6M12 16.5V20M12 7.5v5.5M9.5 10.5L12 13l2.5-2.5"/>';
const flag = '<path d="M5.5 21V4.5"/><path d="M5.5 5h11l-2 4 2 4h-11"/>';
const spark = '<path d="M11 3.5l1.8 4.9 4.9 1.8-4.9 1.8L11 16.9l-1.8-4.9-4.9-1.8 4.9-1.8z"/><path d="M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>';

const plus = '<path d="M12 5v14M5 12h14"/>';
const chart = '<path d="M4 20h16"/><rect x="5.5" y="11" width="3.2" height="6" rx="1"/><rect x="10.4" y="6.5" width="3.2" height="10.5" rx="1"/><rect x="15.3" y="13" width="3.2" height="4" rx="1"/>';
const clip = '<path d="M20.5 11.2l-8.6 8.6a5.4 5.4 0 0 1-7.6-7.6l8.6-8.6a3.6 3.6 0 0 1 5.1 5.1l-8.6 8.6a1.8 1.8 0 0 1-2.5-2.5l7.9-7.9"/>';
/* 12-04: 상태 · 태그 · 넘기기 · 사용 방법 */
const eye = '<path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>';
const pause = '<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>';
const bolt = '<path d="M13 3L5 13.5h6L10.5 21 19 10.5h-6z"/>';
const help = '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.7 2.2c-.9.5-1.3 1-1.3 2"/><path d="M12 16.7v.1"/>';
const tick = '<path d="M5.5 12.6l4.3 4.2 8.7-9.3"/>';
const left = '<path d="M14.5 5.5L8 12l6.5 6.5"/>';
const right = '<path d="M9.5 5.5L16 12l-6.5 6.5"/>';
const redo = '<path d="M20 11a8 8 0 1 0-2.3 6.2"/><path d="M20 5v6h-6"/>';
const text = '<path d="M5 6.5h14M5 12h14M5 17.5h9"/>';
const list = '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5h.1M4.5 12h.1M4.5 17.5h.1"/>';
const palette = '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6h1.9a4.2 4.2 0 0 0 4.2-4.2C20.5 7 16.7 3.5 12 3.5z"/><circle cx="7.6" cy="11.6" r="1.1"/><circle cx="10.2" cy="7.6" r="1.1"/><circle cx="14.8" cy="7.9" r="1.1"/>';

export const ICONS = {
  eye, pause, bolt, help, tick, left, right, redo, text, list,
  plus, chart, clip,
  clipboard, inbox, calendar, folder, user, target, layers, doc, chat, check, search, image, lock, close, team, download, upload, link,
  bell, clock, key, logout, pencil, install, flag, spark, palette,
  idcard: user,
  shield: check,
  magnifier: search,
  st_done: image,
  st_progress: clipboard,
  st_review: search,
  st_hold: clipboard,
};
