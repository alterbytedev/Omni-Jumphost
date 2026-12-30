-- CreateTable
CREATE TABLE "PeopleGroup" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PeopleGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeopleGroupMember" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,

    CONSTRAINT "PeopleGroupMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HostGrant" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "memberId" TEXT,
    "groupId" TEXT,
    "hostId" TEXT,
    "folder" TEXT,
    "until" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HostGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PeopleGroup_tenantId_name_key" ON "PeopleGroup"("tenantId", "name");

-- CreateIndex
CREATE INDEX "PeopleGroupMember_memberId_idx" ON "PeopleGroupMember"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "PeopleGroupMember_groupId_memberId_key" ON "PeopleGroupMember"("groupId", "memberId");

-- CreateIndex
CREATE INDEX "HostGrant_tenantId_hostId_idx" ON "HostGrant"("tenantId", "hostId");

-- CreateIndex
CREATE INDEX "HostGrant_tenantId_folder_idx" ON "HostGrant"("tenantId", "folder");

-- CreateIndex
CREATE INDEX "HostGrant_memberId_idx" ON "HostGrant"("memberId");

-- CreateIndex
CREATE INDEX "HostGrant_groupId_idx" ON "HostGrant"("groupId");

-- AddForeignKey
ALTER TABLE "PeopleGroup" ADD CONSTRAINT "PeopleGroup_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeopleGroupMember" ADD CONSTRAINT "PeopleGroupMember_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PeopleGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeopleGroupMember" ADD CONSTRAINT "PeopleGroupMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "TenantMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostGrant" ADD CONSTRAINT "HostGrant_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostGrant" ADD CONSTRAINT "HostGrant_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "TenantMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostGrant" ADD CONSTRAINT "HostGrant_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "PeopleGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HostGrant" ADD CONSTRAINT "HostGrant_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "Host"("id") ON DELETE CASCADE ON UPDATE CASCADE;
