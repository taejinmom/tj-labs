-- 내부티어 고정 여부 · 계정 '나간 사람' 표시 (칸만 추가 — 기존 데이터는 그대로)
ALTER TABLE "internal_tiers" ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "lol_accounts" ADD COLUMN "departed" BOOLEAN NOT NULL DEFAULT false;
