-- CreateTable
CREATE TABLE "Setup" (
    "id" TEXT NOT NULL,
    "link_hash" TEXT,
    "browser_hash" TEXT,
    "expires_at" TIMESTAMPTZ(3),
    "step" INTEGER NOT NULL DEFAULT 1,
    "admin_id" TEXT,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "Setup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- An app that has a super admin is set up already: the wizard never opens there.
INSERT INTO "Setup" ("id", "finished_at") SELECT 'site', now() WHERE EXISTS (SELECT 1 FROM "User" WHERE "superAdmin");
