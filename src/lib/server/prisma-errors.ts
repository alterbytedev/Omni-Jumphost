import "server-only";

/**
 * By its name, not `instanceof`: while developing, pages and actions share one client, and it can come from
 * a copy of Prisma that was compiled for another page.
 */
export const hasCode = (error: unknown, code: string) =>
  error instanceof Error && error.name === "PrismaClientKnownRequestError" && "code" in error && error.code === code;

/** Another row has the same unique value. Two requests at once get past a check made before. */
export const isDuplicate = (error: unknown) => hasCode(error, "P2002");
