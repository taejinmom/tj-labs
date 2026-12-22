-- 건의사항 처리 흐름: 접수 → 검토중 → 반영완료 / 반려 (2026-12-22)
-- 쓴 사람이 아직 안 읽은 답변·상태 변경 표시
ALTER TABLE "feedback" ADD COLUMN "author_unread" BOOLEAN NOT NULL DEFAULT false;

-- 예전 상태 옮기기: 답변완료 → 검토중, 종료 → 반영완료
UPDATE "feedback" SET "status" = 'REVIEWING' WHERE "status" = 'ANSWERED';
UPDATE "feedback" SET "status" = 'DONE' WHERE "status" = 'CLOSED';
