-- 활동기록: 사람이 읽는 「무엇을」·실패 사유 칸, 조회 기록은 더 남기지 않으므로 기존 조회 기록 정리 (2026-12-23)
ALTER TABLE "audit_logs" ADD COLUMN "summary" TEXT;
ALTER TABLE "audit_logs" ADD COLUMN "error" TEXT;
DELETE FROM "audit_logs" WHERE "method" = 'GET';

-- 삭제는 실제로 지우지 않고 「삭제됨」 표시만 (2026-12-23)
ALTER TABLE "admins" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "access_requests" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "feedback" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "events" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "event_participations" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "fees" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "transactions" ADD COLUMN "deleted_at" DATETIME;
ALTER TABLE "leagues" ADD COLUMN "deleted_at" DATETIME;
