-- 접속자 보기: 마지막으로 화면을 쓴 때 (2026-12-23 박태진)
ALTER TABLE "admins" ADD COLUMN "last_seen_at" DATETIME;
