-- 지운 계정의 회원 연결 기억 · 내부 티어 변경 기록 · 사이트 알림함 (2026-12-23)
ALTER TABLE "admins" ADD COLUMN "prev_member_id" INTEGER;

CREATE TABLE "tier_changes" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "member_id" INTEGER NOT NULL,
    "before" TEXT,
    "after" TEXT,
    "kind" TEXT NOT NULL,
    "actor_id" INTEGER,
    "actor_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "tier_changes_member_id_created_at_idx" ON "tier_changes"("member_id", "created_at");
CREATE INDEX "tier_changes_created_at_idx" ON "tier_changes"("created_at");

CREATE TABLE "notifications" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "admin_id" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "link" TEXT,
    "read_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "notifications_admin_id_created_at_idx" ON "notifications"("admin_id", "created_at");
