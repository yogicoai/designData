/* 앱 설치용 아이콘 만들기 (app/icon.svg 와 같은 그림) — node scripts/make-icons.mjs
   icon-192 / icon-512 : 둥근 사각형 그대로 (작업표시줄·바탕화면)
   maskable-512        : 꽉 찬 파란 바탕 + 가운데 60% 안에 그림 (기기가 모양을 잘라도 안 잘리게) */
import fs from 'node:fs/promises';
import sharp from 'sharp';

const glyph = '<rect x="18" y="15" width="28" height="36" rx="5" fill="none" stroke="#fff" stroke-width="3.5"/><rect x="25" y="11" width="14" height="8" rx="3" fill="#3FA6D3" stroke="#fff" stroke-width="3.5"/><path d="M25 34l5 5 9-10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>';
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#3FA6D3"/>${glyph}</svg>`;
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3FA6D3"/><g transform="translate(32 32) scale(0.72) translate(-32 -31)">${glyph}</g></svg>`;

await fs.mkdir('public/icons', { recursive: true });
for (const [name, svg, size] of [['icon-192.png', rounded, 192], ['icon-512.png', rounded, 512], ['maskable-512.png', maskable, 512], ['apple-touch-icon.png', maskable, 180]]) {
  await sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png().toFile('public/icons/' + name);
  console.log('public/icons/' + name);
}
