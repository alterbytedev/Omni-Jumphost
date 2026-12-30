import { beforeEach, describe, expect, it, vi } from "vitest";

const { user } = vi.hoisted(() => ({ user: { secondStepNotice: null as string | null } }));

vi.mock("@/lib/server/prisma", () => ({
  prisma: {
    user: {
      updateMany: async ({ data }: { data: { secondStepNotice: string } }) => {
        if (user.secondStepNotice === null) Object.assign(user, data);
      },
      findUnique: async () => ({ ...user }),
      update: async ({ data }: { data: { secondStepNotice: string } }) => void Object.assign(user, data),
    },
  },
}));

import { closeSecondStepNotice, takeSecondStepNotice } from "@/lib/server/services/second-step-notice.service";

describe("the note about the second step", () => {
  beforeEach(() => { user.secondStepNotice = null; });

  it("shows in the first session only", async () => {
    expect(await takeSecondStepNotice("me", "first")).toBe(true);
    expect(await takeSecondStepNotice("me", "first")).toBe(true);
    expect(await takeSecondStepNotice("me", "second")).toBe(false);
  });

  it("is gone for good once closed", async () => {
    await takeSecondStepNotice("me", "first");
    await closeSecondStepNotice("me");
    expect(await takeSecondStepNotice("me", "first")).toBe(false);
  });
});
