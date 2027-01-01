/** Which sessions stand side by side, and where. */
export const SPLITS = [1, 2, 3, 4] as const;
export type Split = (typeof SPLITS)[number];

/**
 * The tabs on show, in the order of their places. A tab keeps its place. The one that is chosen and not on show takes
 * the place of the one that was chosen before; places that are free go to the other open tabs.
 */
export function arrange(before: readonly string[], open: readonly string[], active: string | undefined, previous: string | undefined, count: number): string[] {
  const here = new Set(open);
  const shown = before.filter((tab) => here.has(tab)).slice(0, count);
  if (active && here.has(active) && !shown.includes(active)) {
    if (shown.length < count) shown.push(active);
    else shown[previous && shown.includes(previous) ? shown.indexOf(previous) : shown.length - 1] = active;
  }
  const taken = new Set(shown);
  for (const tab of open) {
    if (shown.length >= count) break;
    if (!taken.has(tab)) shown.push(tab);
  }
  return shown;
}

/** The place of each tab, from a tablet on, by how many are on show. A phone shows the chosen one only. */
export const PLACES: Record<number, string[]> = {
  2: ["md:right-1/2", "md:left-1/2 md:border-l"],
  3: ["md:right-2/3", "md:right-1/3 md:left-1/3 md:border-l", "md:left-2/3 md:border-l"],
  4: ["md:right-1/2 md:bottom-1/2", "md:bottom-1/2 md:left-1/2 md:border-l", "md:top-1/2 md:right-1/2 md:border-t", "md:top-1/2 md:left-1/2 md:border-t md:border-l"],
};
