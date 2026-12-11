// 이름 일부나 초성(ㅂㅌㅈ)으로 찾기 — 모든 목록의 검색이 같은 규칙을 쓴다
const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
function choseong(s: string): string {
  return [...s].map((ch) => {
    const c = ch.charCodeAt(0) - 0xac00;
    return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : ch;
  }).join('');
}
const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();

export function matches(label: string, q: string): boolean {
  const n = norm(q);
  if (!n) return true;
  const l = norm(label);
  if (l.includes(n)) return true;
  // 검색어가 전부 자음이면 초성으로 비교
  return /^[ㄱ-ㅎ]+$/.test(n) && choseong(l).includes(n);
}
