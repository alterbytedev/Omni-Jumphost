-- CreateTable
CREATE TABLE "HostFolder" (
    "tenantId" TEXT NOT NULL,
    "path" TEXT NOT NULL,

    CONSTRAINT "HostFolder_pkey" PRIMARY KEY ("tenantId","path")
);

-- AddForeignKey
ALTER TABLE "HostFolder" ADD CONSTRAINT "HostFolder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
