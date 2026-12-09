// 납부 상태가 바뀌면 납부일도 따라가야 장부 날짜·잔액이 맞는다.
// - 납부일을 직접 보냈으면 그 값을 쓴다
// - 미납 → 납부: 납부일이 없으면 지금
// - 납부 → 미납/면제 등: 납부일을 비운다
export function paidAtPatch(
  existing: { status: string; paidAt: Date | null },
  dto: { status?: string; paidAt?: string | null },
): { paidAt?: Date | null } {
  if (dto.paidAt !== undefined) return { paidAt: dto.paidAt ? new Date(dto.paidAt) : null };
  if (dto.status === undefined || dto.status === existing.status) return {};
  if (dto.status === 'PAID') return existing.paidAt ? {} : { paidAt: new Date() };
  return { paidAt: null };
}
