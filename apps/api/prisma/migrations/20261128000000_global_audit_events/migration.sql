PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "actor" TEXT NOT NULL,
    "projectId" TEXT,
    "flagId" TEXT,
    "environmentCode" TEXT,
    "operation" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "revision" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_flagId_projectId_fkey" FOREIGN KEY ("flagId", "projectId") REFERENCES "FeatureFlag" ("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_projectId_environmentCode_fkey" FOREIGN KEY ("projectId", "environmentCode") REFERENCES "ProjectEnvironment" ("projectId", "environmentCode") ON DELETE RESTRICT ON UPDATE CASCADE
);

INSERT INTO "new_AuditLog" ("id", "userId", "actor", "projectId", "flagId", "environmentCode", "operation", "before", "after", "reason", "revision", "createdAt")
SELECT "id", "userId", "actor", "projectId", "flagId", "environmentCode", "operation", "before", "after", "reason", "revision", "createdAt"
FROM "AuditLog";
DROP TABLE "AuditLog";
ALTER TABLE "new_AuditLog" RENAME TO "AuditLog";

CREATE INDEX "AuditLog_projectId_revision_idx" ON "AuditLog"("projectId", "revision");
CREATE INDEX "AuditLog_flagId_createdAt_idx" ON "AuditLog"("flagId", "createdAt");

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
