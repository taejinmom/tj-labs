-- 회원 등록 신청 · 디스코드 입장 기록 (2026-12-24)
ALTER TABLE "members" ADD COLUMN "discord_user_id" TEXT;

CREATE TABLE "member_applications" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "riot_name" TEXT NOT NULL,
    "riot_tag" TEXT NOT NULL,
    "puuid" TEXT,
    "solo_tier" TEXT,
    "solo_lp" INTEGER,
    "main_lane" TEXT,
    "sub_lane" TEXT,
    "source" TEXT NOT NULL DEFAULT 'WEB',
    "discord_user_id" TEXT,
    "discord_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "member_id" INTEGER,
    "ops_message" TEXT,
    "requested_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" DATETIME,
    "responded_by" INTEGER,
    "deleted_at" DATETIME
);
CREATE INDEX "member_applications_status_idx" ON "member_applications"("status");

CREATE TABLE "discord_joins" (
    "guild_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "first_joined_at" DATETIME NOT NULL,
    "last_joined_at" DATETIME NOT NULL,
    "join_count" INTEGER NOT NULL DEFAULT 1,
    "baseline" BOOLEAN NOT NULL DEFAULT false,
    "left_at" DATETIME,
    PRIMARY KEY ("guild_id", "user_id")
);
