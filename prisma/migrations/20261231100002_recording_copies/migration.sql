-- AlterTable
ALTER TABLE "SessionRecording" ADD COLUMN     "copiedAt" TIMESTAMP(3),
ADD COLUMN     "copyError" TEXT,
ADD COLUMN     "copyName" TEXT,
ADD COLUMN     "copyTriedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "SessionRecording_copiedAt_startedAt_idx" ON "SessionRecording"("copiedAt", "startedAt");
