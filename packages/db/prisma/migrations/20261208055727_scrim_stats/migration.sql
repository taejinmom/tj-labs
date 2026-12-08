-- CreateTable
CREATE TABLE "lol_accounts" (
    "puuid" TEXT NOT NULL PRIMARY KEY,
    "riot_name" TEXT NOT NULL,
    "riot_tag" TEXT NOT NULL,
    "member_id" INTEGER,
    "in_group" BOOLEAN NOT NULL DEFAULT false,
    "solo_tier" TEXT,
    "group_games" INTEGER,
    "group_wins" INTEGER,
    "scan_cursor_at" DATETIME,
    "scan_done" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "lol_accounts_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "members" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "scrim_matches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "queue_id" INTEGER NOT NULL,
    "name" TEXT,
    "played_at" DATETIME NOT NULL,
    "duration_sec" INTEGER NOT NULL,
    "blue_win" BOOLEAN NOT NULL,
    "remake" BOOLEAN NOT NULL DEFAULT false,
    "avg_tier" TEXT,
    "game_version" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "scrim_players" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "match_id" TEXT NOT NULL,
    "puuid" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "champion_id" INTEGER NOT NULL,
    "win" BOOLEAN NOT NULL,
    "tier" TEXT,
    "kills" INTEGER NOT NULL,
    "deaths" INTEGER NOT NULL,
    "assists" INTEGER NOT NULL,
    "cs" INTEGER NOT NULL,
    "gold" INTEGER NOT NULL,
    "damage_to_champions" INTEGER NOT NULL,
    "damage_taken" INTEGER NOT NULL,
    "kill_participation" REAL NOT NULL,
    "vision_wards_bought" INTEGER NOT NULL,
    "wards_placed" INTEGER NOT NULL,
    "wards_killed" INTEGER NOT NULL,
    "ai_score" REAL NOT NULL,
    "mvp" BOOLEAN NOT NULL DEFAULT false,
    "ace" BOOLEAN NOT NULL DEFAULT false,
    "multi_kills" TEXT,
    "lane_kills" INTEGER NOT NULL,
    "lane_deaths" INTEGER NOT NULL,
    "lane_assists" INTEGER NOT NULL,
    "lane_cs" INTEGER NOT NULL,
    "lane_ai_score" REAL NOT NULL,
    "lane_score_10" REAL,
    "lane_score_15" REAL,
    CONSTRAINT "scrim_players_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "scrim_matches" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "scrim_players_puuid_fkey" FOREIGN KEY ("puuid") REFERENCES "lol_accounts" ("puuid") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "seen_matches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "scrim_sync_logs" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "new_matches" INTEGER NOT NULL DEFAULT 0,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "message" TEXT
);

-- CreateIndex
CREATE INDEX "lol_accounts_member_id_idx" ON "lol_accounts"("member_id");

-- CreateIndex
CREATE INDEX "scrim_matches_played_at_idx" ON "scrim_matches"("played_at");

-- CreateIndex
CREATE INDEX "scrim_players_puuid_idx" ON "scrim_players"("puuid");

-- CreateIndex
CREATE INDEX "scrim_players_position_idx" ON "scrim_players"("position");

-- CreateIndex
CREATE UNIQUE INDEX "scrim_players_match_id_puuid_key" ON "scrim_players"("match_id", "puuid");
