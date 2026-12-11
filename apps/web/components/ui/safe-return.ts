/** 저장 뒤 돌아갈 주소 — 관리 화면 밖으로는 보내지 않는다 */
export function safeReturn(to: string | null | undefined, fallback: string): string {
  return to && /^\/lolbugi\/admin(?=[/?]|$)/.test(to) ? to : fallback;
}
