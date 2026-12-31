import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * `@/components/ui` hands `buttonVariants` on from a client file. A server component that calls it from there crashes
 * the page, and only once that branch is shown. From `@/lib/button-variants` it works on both sides.
 */
describe("buttonVariants in a server component", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".tsx") && !file.startsWith("generated"));

  it("comes from @/lib/button-variants", () => {
    const wrong = files.filter((file) => {
      const code = readFileSync(path.join("src", file), "utf8");
      return !/^\s*["']use client["']/.test(code) && /import\s*\{[^}]*\bbuttonVariants\b[^}]*\}\s*from\s*["']@\/components\/ui(\/button)?["']/.test(code);
    });
    expect(wrong).toEqual([]);
  });
});
