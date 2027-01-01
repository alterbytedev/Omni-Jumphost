import { describe, expect, it } from "vitest";
import { arrange } from "@/components/dashboard/hosts/split";

const open = ["a", "b", "c", "d", "e"];

describe("sessions side by side", () => {
  it("fill the places with the open ones, the chosen one among them", () => {
    expect(arrange([], open, "c", undefined, 2)).toEqual(["c", "a"]);
    expect(arrange([], ["a"], "a", undefined, 4)).toEqual(["a"]);
  });

  it("keep their places, and a newly chosen one takes that of the one before", () => {
    expect(arrange(["a", "b"], open, "b", "a", 2)).toEqual(["a", "b"]);
    expect(arrange(["a", "b"], open, "c", "a", 2)).toEqual(["c", "b"]);
    expect(arrange(["a", "b"], open, "c", "gone", 2)).toEqual(["a", "c"]);
  });

  it("close up when one goes, and drop the last when there are fewer places", () => {
    expect(arrange(["a", "b", "c"], ["a", "c", "d"], "c", "c", 3)).toEqual(["a", "c", "d"]);
    expect(arrange(["a", "b", "c", "d"], open, "d", "d", 2)).toEqual(["a", "d"]);
  });
});
