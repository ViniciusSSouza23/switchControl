
CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'active',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);


CREATE TABLE "Environment" (
    "code" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL
);


CREATE TABLE "ProjectEnvironment" (
    "projectId" TEXT NOT NULL,
    "environmentCode" TEXT NOT NULL,

    PRIMARY KEY ("projectId", "environmentCode"),
    CONSTRAINT "ProjectEnvironment_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ProjectEnvironment_environmentCode_fkey" FOREIGN KEY ("environmentCode") REFERENCES "Environment" ("code") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "defaultValue" JSONB NOT NULL,
    "owner" TEXT NOT NULL DEFAULT '',
    "tags" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "FeatureFlag_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FeatureFlagConfiguration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flagId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "environmentCode" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "value" JSONB NOT NULL,
    "offValue" JSONB NOT NULL,
    "killSwitch" BOOLEAN NOT NULL,
    "rollout" INTEGER NOT NULL,
    "match" TEXT NOT NULL,
    CONSTRAINT "FeatureFlagConfiguration_flagId_projectId_fkey" FOREIGN KEY ("flagId", "projectId") REFERENCES "FeatureFlag" ("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FeatureFlagConfiguration_projectId_environmentCode_fkey" FOREIGN KEY ("projectId", "environmentCode") REFERENCES "ProjectEnvironment" ("projectId", "environmentCode") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TargetingRule" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "configurationId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "attribute" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    CONSTRAINT "TargetingRule_configurationId_fkey" FOREIGN KEY ("configurationId") REFERENCES "FeatureFlagConfiguration" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FlagRevision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "flagId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "environmentCode" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FlagRevision_flagId_projectId_fkey" FOREIGN KEY ("flagId", "projectId") REFERENCES "FeatureFlag" ("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FlagRevision_projectId_environmentCode_fkey" FOREIGN KEY ("projectId", "environmentCode") REFERENCES "ProjectEnvironment" ("projectId", "environmentCode") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "actor" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "flagId" TEXT,
    "environmentCode" TEXT,
    "operation" TEXT NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_flagId_projectId_fkey" FOREIGN KEY ("flagId", "projectId") REFERENCES "FeatureFlag" ("id", "projectId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_projectId_environmentCode_fkey" FOREIGN KEY ("projectId", "environmentCode") REFERENCES "ProjectEnvironment" ("projectId", "environmentCode") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "environmentCodes" JSONB,
    CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL PRIMARY KEY
);

-- CreateTable
CREATE TABLE "ClientKey" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "environmentCode" TEXT NOT NULL,
    "digest" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    CONSTRAINT "ClientKey_projectId_environmentCode_fkey" FOREIGN KEY ("projectId", "environmentCode") REFERENCES "ProjectEnvironment" ("projectId", "environmentCode") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IntegrationEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "environmentCode" TEXT,
    "version" TEXT,
    "references" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "Project_slug_key" ON "Project"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "FeatureFlag_projectId_key_key" ON "FeatureFlag"("projectId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "FeatureFlag_id_projectId_key" ON "FeatureFlag"("id", "projectId");

-- CreateIndex
CREATE INDEX "FeatureFlagConfiguration_projectId_environmentCode_idx" ON "FeatureFlagConfiguration"("projectId", "environmentCode");

-- CreateIndex
CREATE UNIQUE INDEX "FeatureFlagConfiguration_flagId_environmentCode_key" ON "FeatureFlagConfiguration"("flagId", "environmentCode");

-- CreateIndex
CREATE UNIQUE INDEX "TargetingRule_configurationId_position_key" ON "TargetingRule"("configurationId", "position");

-- CreateIndex
CREATE INDEX "FlagRevision_flagId_revision_idx" ON "FlagRevision"("flagId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "FlagRevision_flagId_environmentCode_revision_key" ON "FlagRevision"("flagId", "environmentCode", "revision");

-- CreateIndex
CREATE INDEX "AuditLog_projectId_revision_idx" ON "AuditLog"("projectId", "revision");

-- CreateIndex
CREATE INDEX "AuditLog_flagId_createdAt_idx" ON "AuditLog"("flagId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "ClientKey_digest_key" ON "ClientKey"("digest");

-- CreateIndex
CREATE UNIQUE INDEX "ClientKey_projectId_environmentCode_key" ON "ClientKey"("projectId", "environmentCode");

-- CreateIndex
CREATE INDEX "IntegrationEvent_projectId_createdAt_idx" ON "IntegrationEvent"("projectId", "createdAt");

