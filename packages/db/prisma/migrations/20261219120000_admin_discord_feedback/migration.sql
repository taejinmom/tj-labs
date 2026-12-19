-- Admin.discordUserId 추가 (DM 알림용)
ALTER TABLE "admins" ADD COLUMN "discord_user_id" TEXT;

-- 건의사항 게시판
CREATE TABLE "feedback" (
  "id"         INTEGER PRIMARY KEY AUTOINCREMENT,
  "author_id"  INTEGER NOT NULL,
  "title"      TEXT,
  "body"       TEXT NOT NULL,
  "status"     TEXT NOT NULL DEFAULT 'OPEN', -- OPEN | ANSWERED | CLOSED
  "reply"      TEXT,
  "replier_id" INTEGER,
  "replied_at" DATETIME,
  "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("author_id")  REFERENCES "admins"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("replier_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "feedback_author_id_idx" ON "feedback"("author_id");
CREATE INDEX "feedback_status_idx"    ON "feedback"("status");
CREATE INDEX "feedback_created_at_idx" ON "feedback"("created_at");
