import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/host-actions", () => ({}));

import { groupHosts } from "@/components/layout/QuickSearch";
import type { HostInfo } from "@/lib/types";

const host = (id: string, extra: Partial<HostInfo> = {}): HostInfo => ({ id, label: id, folder: "", type: "ssh", oldAlgorithms: false, ...extra });

describe("hosts in Ctrl K", () => {
  it("puts favorites first, then the last opened, and each host once", () => {
    const hosts = [host("a"), host("b", { lastOpenedAt: new Date(1) }), host("c", { isFavorite: true, lastOpenedAt: new Date(9) }), host("d", { lastOpenedAt: new Date(5) })];
    expect(groupHosts(hosts).map(({ host, group }) => `${group} ${host.id}`)).toEqual(["Favorites c", "Recent d", "Recent b", "Hosts a"]);
  });
});
