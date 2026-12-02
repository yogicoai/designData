/* 한국어 조사 — 팀마다 라벨이 달라서(예: '업로드(라이브) 날짜를' / '오픈(배포) 희망일을') 앞 낱말 받침에 맞춰 붙인다.
   괄호 보충은 건너뛰고 그 앞 낱말 기준('업로드(라이브)' → '업로드'). 한글로 안 끝나면 '을(를)'처럼 둘 다. */
const PAIRS = { 을: ['을', '를'], 를: ['을', '를'], 은: ['은', '는'], 는: ['은', '는'], 이: ['이', '가'], 가: ['이', '가'] };

export function josa(word, p) {
  const s = String(word ?? '');
  const base = s.replace(/(\s*\([^()]*\))+\s*$/u, '').trimEnd();
  const c = base.charCodeAt(base.length - 1);
  const hangul = c >= 0xac00 && c <= 0xd7a3;
  // '(으)로' — 받침이 없거나 ㄹ 받침이면 '로' (진행중으로 · 완료로 · 서울로)
  if (p === '로' || p === '으로') {
    if (!hangul) return `${s}(으)로`;
    const jong = (c - 0xac00) % 28;
    return s + (jong && jong !== 8 ? '으로' : '로');
  }
  const [withB, noB] = PAIRS[p] || [p, p];
  if (hangul) return s + ((c - 0xac00) % 28 ? withB : noB);
  return `${s}${withB}(${noB})`;
}
