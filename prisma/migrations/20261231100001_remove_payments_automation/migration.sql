-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_tenantId_fkey";

-- AlterTable
ALTER TABLE "SiteConfig" DROP COLUMN "payment_provider";

-- DropTable
DROP TABLE "Payment";

