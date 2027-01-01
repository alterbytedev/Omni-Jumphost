-- CreateTable
CREATE TABLE "HostUse" (
    "userId" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "isFavorite" BOOLEAN NOT NULL DEFAULT false,
    "lastAt" TIMESTAMP(3),

    CONSTRAINT "HostUse_pkey" PRIMARY KEY ("userId","hostId")
);

-- CreateIndex
CREATE INDEX "HostUse_hostId_idx" ON "HostUse"("hostId");

-- AddForeignKey
ALTER TABLE "HostUse" ADD CONSTRAINT "HostUse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostUse" ADD CONSTRAINT "HostUse_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "Host"("id") ON DELETE CASCADE ON UPDATE CASCADE;
