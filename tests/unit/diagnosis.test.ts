import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { progress, diagnose, PHRASES } from "@/lib/diagnosis";

const gateway = readdirSync("services/gateway/src").map((name) => readFileSync(`services/gateway/src/${name}`, "utf8")).join("\n");

describe("diagnosis of a failed connection", () => {
  it("knows only phrases that the gateway says", () => {
    expect(Object.values(PHRASES).flat().filter((phrase) => !gateway.includes(phrase))).toEqual([]);
  });

  it("marks the steps before the failed one as passed", () => {
    expect(diagnose("Port 22 of this host is closed.", "ssh")?.steps.map(({ result }) => result)).toEqual(["passed", "failed", "not tried", "not tried"]);
    expect(diagnose("The host did not accept the username or password.", "rdp")?.steps.map(({ result }) => result)).toEqual(["passed", "passed", "passed", "failed"]);
    expect(diagnose("The name of this host was not found in DNS.", "telnet")?.steps.map(({ result }) => result)).toEqual(["failed", "not tried"]);
  });

  it("says nothing about a session that ended for another reason", () => {
    expect(diagnose("An administrator ended this session.", "ssh")).toBeNull();
    expect(diagnose("Port 22 of this host is closed.", "browser-private")).toBeNull();
  });

  it("says which step a running connect is at", () => {
    expect(progress(undefined).map(({ result }) => result)).toEqual(["now", "not tried", "not tried", "not tried"]);
    expect(progress("identity").map(({ result }) => result)).toEqual(["passed", "passed", "passed", "now"]);
  });
});
