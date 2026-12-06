-- 将历史 MODERATOR 账号降级为 USER，并清理无法映射到新枚举的历史 MODERATOR 角色变更记录
UPDATE "users" SET "role" = 'USER'::"UserRole" WHERE "role" = 'MODERATOR'::"UserRole";
DELETE FROM "role_changes" WHERE "from_role" = 'MODERATOR'::"UserRole" OR "to_role" = 'MODERATOR'::"UserRole";

-- 重建 UserRole 枚举（移除 MODERATOR）
CREATE TYPE "UserRole_new" AS ENUM ('USER', 'ADMIN');
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");
ALTER TABLE "role_changes" ALTER COLUMN "from_role" TYPE "UserRole_new" USING ("from_role"::text::"UserRole_new");
ALTER TABLE "role_changes" ALTER COLUMN "to_role" TYPE "UserRole_new" USING ("to_role"::text::"UserRole_new");
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
DROP TYPE "UserRole_old";
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'USER';

-- 重建 StoryRemovedBy 枚举（MODERATOR -> ADMIN）
CREATE TYPE "StoryRemovedBy_new" AS ENUM ('AUTHOR', 'ADMIN');
ALTER TABLE "stories" ALTER COLUMN "removed_by" TYPE "StoryRemovedBy_new" USING (
  CASE
    WHEN "removed_by"::text = 'MODERATOR' THEN 'ADMIN'::"StoryRemovedBy_new"
    ELSE "removed_by"::text::"StoryRemovedBy_new"
  END
);
ALTER TYPE "StoryRemovedBy" RENAME TO "StoryRemovedBy_old";
ALTER TYPE "StoryRemovedBy_new" RENAME TO "StoryRemovedBy";
DROP TYPE "StoryRemovedBy_old";
