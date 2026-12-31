ALTER TABLE "SessionRecording" ADD COLUMN "protocol" TEXT NOT NULL DEFAULT '';

-- Recordings that are there already: by the name of their host, as far as it still has it.
UPDATE "SessionRecording" r SET "protocol" = h."protocol" FROM "Host" h WHERE h."tenantId" = r."tenantId" AND h."name" = r."hostName";
