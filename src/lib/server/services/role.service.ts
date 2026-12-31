import "server-only";

import { cache } from "react";
import { getRoleLevels, type RoleLevels } from "@/lib/rbac";
import { prisma } from "@/lib/server/prisma";

/** What each role can do now. Read once per request. A database error is an error: never guess access. */
export const readRoleLevels = cache(
  async (): Promise<RoleLevels> =>
    // All: one row per permission at most.
    getRoleLevels(await prisma.roleAccess.findMany({ select: { permission: true, role: true } }))
);
