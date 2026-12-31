-- CreateTable
CREATE TABLE "SshKey" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SshKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SshKey_tenantId_name_key" ON "SshKey"("tenantId", "name");

-- A host chooses a key from the list instead of keeping its own.
ALTER TABLE "Host" DROP COLUMN "privateKey",
ADD COLUMN     "sshKeyId" TEXT;

-- CreateIndex
CREATE INDEX "Host_sshKeyId_idx" ON "Host"("sshKeyId");

-- AddForeignKey
ALTER TABLE "SshKey" ADD CONSTRAINT "SshKey_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Host" ADD CONSTRAINT "Host_sshKeyId_fkey" FOREIGN KEY ("sshKeyId") REFERENCES "SshKey"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
