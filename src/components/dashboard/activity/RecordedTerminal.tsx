"use client";

import { useMemo, useState } from "react";
import { ContentSection } from "@/components/layout/ContentSection";
import { Input } from "@/components/ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SHOWN_LINES } from "@/lib/transcript";
import { RecordedScreen } from "./RecordedScreen";

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

/** The screen of a recorded terminal and what was typed in it. A click on a line shows the screen where it ran. */
export function RecordedTerminal({ events, lines, isCut }: { events: [number, "o" | "i" | "r", string][]; lines: readonly { at: number; text: string }[]; isCut: boolean }) {
  const [query, setQuery] = useState("");
  const [jump, setJump] = useState<{ at: number }>();
  const times = useMemo(() => lines.map(({ at }) => at), [lines]);
  // What was cut off the screen has no place to jump to.
  const start = events.find(([, kind]) => kind === "o")?.[0] ?? 0;
  const word = query.trim().toLowerCase();
  const found = word ? lines.filter(({ text }) => text.toLowerCase().includes(word)) : lines;

  return (
    <>
      <ContentSection title="Screen" description={isCut ? `The last ${SHOWN_LINES} lines. The .txt file has the whole session.` : undefined}>
        <RecordedScreen events={events} times={times} jump={jump} />
      </ContentSection>
      <ContentSection title="Typed" description="Line by line. Click one to see it on the screen. What was typed at a question for a password is left out.">
        {lines.length === 0 ? (
          <p className="text-muted-foreground">Nothing was typed.</p>
        ) : (
          <div className="space-y-2">
            <Input type="search" aria-label="Search what was typed" placeholder="Search what was typed" value={query} onChange={(event) => setQuery(event.target.value)} />
            {found.length === 0 ? (
              <p className="text-muted-foreground">Nothing matches your search.</p>
            ) : (
              <Table stacked>
                <TableHeader>
                  <TableRow>
                    <TableHead>After</TableHead>
                    <TableHead>Input</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {found.map(({ at, text }, index) => (
                    <TableRow key={`${at} ${index}`}>
                      <TableCell label="After" className="w-24 whitespace-nowrap text-muted-foreground tabular-nums">{clock(at)}</TableCell>
                      <TableCell label="Input" className="font-mono wrap-anywhere">
                        {at < start ? (
                          <span title="Earlier than what the screen shows">{text}</span>
                        ) : (
                          <button type="button" className="text-left text-primary hover:underline" onClick={() => setJump({ at })}>{text}</button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        )}
      </ContentSection>
    </>
  );
}
