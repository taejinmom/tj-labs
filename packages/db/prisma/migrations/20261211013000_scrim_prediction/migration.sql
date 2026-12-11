-- 예측 성적표: 그 판 직전 기록만으로 계산한 예상 승률
ALTER TABLE "scrim_matches" ADD COLUMN "pred_blue" REAL;
ALTER TABLE "scrim_matches" ADD COLUMN "pred_model" INTEGER;
