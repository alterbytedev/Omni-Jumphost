import { beforeEach, describe, expect, it, vi } from "vitest";

const { db } = vi.hoisted(() => ({ db: { user: { findUnique: vi.fn(), update: vi.fn() } } }));
vi.mock("@/lib/server/prisma", () => ({ prisma: db }));

import { readTerminalPrefs, saveTerminalPrefs } from "@/lib/server/services/preference.service";

const DEFAULTS = { highlight: true, theme: "default", font: "plex", fontSize: 12 } as const;

beforeEach(() => vi.resetAllMocks());

describe("how terminals look", () => {
  it.each([null, { terminalPrefs: "" }, { terminalPrefs: '{"highlight":"yes"}' }])("has its defaults for %o", async (row) => {
    db.user.findUnique.mockResolvedValue(row);
    expect(await readTerminalPrefs("me")).toEqual(DEFAULTS);
  });

  it("keeps a choice saved before there were more of them", async () => {
    db.user.findUnique.mockResolvedValue({ terminalPrefs: '{"highlight":false}' });
    expect(await readTerminalPrefs("me")).toEqual({ ...DEFAULTS, highlight: false });
  });

  it("is saved with the account of the person only", async () => {
    await saveTerminalPrefs("me", { ...DEFAULTS, theme: "light" });
    expect(db.user.update).toHaveBeenCalledWith({ where: { id: "me" }, data: { terminalPrefs: '{"highlight":true,"theme":"light","font":"plex","fontSize":12}' } });
  });
});
