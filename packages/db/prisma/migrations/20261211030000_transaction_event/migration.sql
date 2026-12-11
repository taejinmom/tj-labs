-- 장부 지출을 행사에 연결 (행사를 지워도 장부 기록은 남는다)
ALTER TABLE "transactions" ADD COLUMN "event_id" INTEGER REFERENCES "events" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
