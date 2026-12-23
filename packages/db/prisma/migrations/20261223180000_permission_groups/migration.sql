-- 권한 그룹 — 권한을 만들고 메뉴마다 읽기/쓰기를 준다 (2026-12-23)
CREATE TABLE "permission_groups" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'CUSTOM',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "deleted_at" DATETIME
);

CREATE TABLE "permission_group_members" (
    "group_id" INTEGER NOT NULL,
    "admin_id" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("group_id", "admin_id"),
    CONSTRAINT "permission_group_members_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "permission_groups" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "permission_group_members_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "admins" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "permission_group_members_admin_id_idx" ON "permission_group_members"("admin_id");
