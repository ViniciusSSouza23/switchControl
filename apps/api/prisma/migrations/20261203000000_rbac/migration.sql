-- Preserve accounts and explicit environment scopes. Only rename known roles.
INSERT INTO "Role" ("id") VALUES ('ADMIN'), ('TECH_LEAD'), ('DEVELOPER'), ('QA'), ('VIEWER') ON CONFLICT DO NOTHING;
UPDATE "User" SET "roleId" = CASE "roleId"
  WHEN 'administrator' THEN 'ADMIN' WHEN 'tech-lead' THEN 'TECH_LEAD'
  WHEN 'developer' THEN 'DEVELOPER' WHEN 'qa' THEN 'QA' WHEN 'viewer' THEN 'VIEWER' END,
  "sessionVersion" = "sessionVersion" + 1
WHERE "roleId" IN ('administrator', 'tech-lead', 'developer', 'qa', 'viewer');
DELETE FROM "Role" WHERE "id" IN ('administrator', 'tech-lead', 'developer', 'qa', 'viewer');

ALTER TABLE "ProjectEnvironment" ADD COLUMN "name" TEXT;
ALTER TABLE "ProjectEnvironment" ADD COLUMN "kind" TEXT;
ALTER TABLE "ProjectEnvironment" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;
-- A historical actor's role cannot be reconstructed reliably; leave it null.
ALTER TABLE "AuditLog" ADD COLUMN "actorRole" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "resourceType" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "resourceId" TEXT;
