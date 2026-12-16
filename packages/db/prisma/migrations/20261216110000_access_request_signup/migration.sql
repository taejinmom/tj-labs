-- AccessRequest 를 일반 가입(username/password) 경로에도 쓰기 위해 확장
-- email 을 nullable 로 바꾸고 username/passwordHash/memberId 추가

-- SQLite 는 ALTER COLUMN 을 직접 지원하지 않아 테이블 재생성
PRAGMA foreign_keys=OFF;

CREATE TABLE "access_requests_new" (
  "id"            INTEGER PRIMARY KEY AUTOINCREMENT,
  "email"         TEXT UNIQUE,
  "username"      TEXT UNIQUE,
  "password_hash" TEXT,
  "member_id"     INTEGER,
  "name"          TEXT,
  "avatar_url"    TEXT,
  "status"        TEXT NOT NULL DEFAULT 'PENDING',
  "note"          TEXT,
  "requested_at"  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "responded_at"  DATETIME,
  "responded_by"  INTEGER
);

INSERT INTO "access_requests_new" ("id","email","name","avatar_url","status","note","requested_at","responded_at","responded_by")
SELECT "id","email","name","avatar_url","status","note","requested_at","responded_at","responded_by" FROM "access_requests";

DROP TABLE "access_requests";
ALTER TABLE "access_requests_new" RENAME TO "access_requests";

CREATE INDEX "access_requests_status_idx" ON "access_requests"("status");

PRAGMA foreign_keys=ON;
