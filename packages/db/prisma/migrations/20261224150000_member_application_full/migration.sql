-- 회원 등록 신청 간편/정식 (2026-12-24)
ALTER TABLE "member_applications" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'SIMPLE';
ALTER TABLE "member_applications" ADD COLUMN "birth_year" INTEGER;
ALTER TABLE "member_applications" ADD COLUMN "peak_tier" TEXT;
ALTER TABLE "member_applications" ADD COLUMN "address" TEXT;
ALTER TABLE "member_applications" ADD COLUMN "mbti" TEXT;
