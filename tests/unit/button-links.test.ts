import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "@/lib/button-variants";
import { cn } from "@/lib/utils";

describe("a link that looks like a button", () => {
  it("keeps its border, which the plain classes lose to the transparent one", () => {
    expect(cn(buttonVariants({ variant: "outline" })).split(" ")).not.toContain("border-transparent");
  });

  it("merges its classes everywhere", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".tsx"));
    const plain = files.filter((file) => readFileSync(join("src", file), "utf8").includes("className={buttonVariants("));
    expect(plain, "Use className={cn(buttonVariants(...))}").toEqual([]);
  });
});
