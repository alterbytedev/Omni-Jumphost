import { beforeEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({ db: { user: { findUnique: vi.fn(), update: vi.fn() } } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));

import { readTerminalPrefs, saveTerminalPrefs } from "@/lib/server/services/preference.service";

beforeEach(() => vi.resetAllMocks());

describe("how terminals look", () => {
  it.each([null, { terminalPrefs: "" }, { terminalPrefs: '{"highlight":"yes"}' }])("has its defaults for %o", async (row) => {
    db.user.findUnique.mockResolvedValue(row);
    expect(await readTerminalPrefs("me")).toEqual({ highlight: true });
  });

  it("is saved with the account of the person only", async () => {
    await saveTerminalPrefs("me", { highlight: false });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "me" }, data: { terminalPrefs: '{"highlight":false}' } });
  });
});
