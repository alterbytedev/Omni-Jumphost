import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecordedTerminal } from "@/components/dashboard/activity/RecordedTerminal";

const screen = vi.hoisted(() => ({ jumps: [] as (number | undefined)[] }));
// A terminal needs a canvas. Here only what is asked of it counts.
vi.mock("@/components/dashboard/activity/RecordedScreen", () => ({
  RecordedScreen: ({ jump }: { jump?: { at: number } }) => {
    screen.jumps.push(jump?.at);
    return null;
  },
}));

const lines = [{ at: 1000, text: "enable" }, { at: 70_000, text: "show clock" }, { at: 90_000, text: "write memory" }];
let root: Root;
let container: HTMLElement;
const buttons = () => [...container.querySelectorAll("button")].map(({ textContent }) => textContent);

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  screen.jumps = [];
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  act(() => root.render(<RecordedTerminal events={[[60_000, "o", "#"]]} lines={lines} isCut />));
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("RecordedTerminal", () => {
  it("jumps to a command, but not to one that was cut off the screen", () => {
    expect(buttons()).toEqual(["show clock", "write memory"]);
    act(() => container.querySelector("button")!.click());
    expect(screen.jumps.at(-1)).toBe(70_000);
  });

  it("searches what was typed", () => {
    const input = container.querySelector("input")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "WRITE");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(buttons()).toEqual(["write memory"]);
  });
});
