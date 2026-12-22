-- 다른 기기 로그인 끊기: 토큰에 이 값을 담고, 값이 바뀌면 이전 토큰은 무효 (2026-12-23)
ALTER TABLE "admins" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0;
