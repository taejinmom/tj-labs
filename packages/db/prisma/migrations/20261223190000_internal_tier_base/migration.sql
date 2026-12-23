-- 손으로 정한 내부 티어를 출발점으로 — 자동 갱신은 그 뒤 내전 승패만큼 오르내린다 (2026-12-23)
ALTER TABLE "internal_tiers" ADD COLUMN "base_tier" TEXT;
ALTER TABLE "internal_tiers" ADD COLUMN "base_at" DATETIME;

-- 지금 잠긴(손으로 정한) 값은 그 값·그 시각을 출발점으로 옮기고 잠금을 푼다
UPDATE "internal_tiers" SET "base_tier" = "internal_tier", "base_at" = "updated_at", "locked" = false WHERE "locked" = true;
