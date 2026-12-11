/**
 * 출생 연도 두 자리로 — "95", "1995", "95년생", "95.11.20", "1995-11-20", "951120" 을 읽는다.
 * 못 읽으면 undefined.
 */
export function parseBirthYear(raw: string): number | undefined {
  const m = raw.trim().match(/^(?:19|20)?(\d{2})\s*(?:년생?)?(?:\d{4}|[.\-/\s]+\d{1,2}월?[.\-/\s]+\d{1,2}일?\.?)?$/);
  return m ? Number(m[1]) : undefined;
}
