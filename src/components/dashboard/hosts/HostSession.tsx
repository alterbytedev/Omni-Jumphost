"use client";

import { useEffect, useRef, useState } from "react";
import { Server } from "lucide-react";
import { Button, Callout, EmptyState, ListGroup, ListGroupItem, SegmentedControl } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { StartSession } from "@/lib/validation/session";
import { openSession, type OpenSession } from "./open-session";

interface HostSessionProps {
  hosts: { id: string; label: string; type: string }[];
}

type State =
  | { name: "idle" | "connecting" }
  | { name: "connected"; milliseconds: number }
  | { name: "closed"; reason: string };

export function HostSession({ hosts }: HostSessionProps) {
  const screen = useRef<HTMLDivElement>(null);
  const session = useRef<OpenSession | null>(null);
  const [relay, setRelay] = useState<StartSession["relay"]>("lite");
  const [state, setState] = useState<State>({ name: "idle" });
  const isOpen = state.name === "connecting" || state.name === "connected";

  useEffect(() => () => session.current?.close(), []);

  async function connect(target: string, startedAt: number) {
    const element = screen.current;
    if (!element) return;
    setState({ name: "connecting" });
    try {
      const size = { width: Math.floor(element.clientWidth), height: Math.floor(element.clientHeight) };
      const { ticket } = await apiFetch<{ ticket: string }>("/api/sessions", {
        method: "POST",
        body: JSON.stringify({ target, relay, ...size } satisfies StartSession),
      });
      session.current = await openSession(element, ticket, startedAt, {
        onConnected: (milliseconds) => setState({ name: "connected", milliseconds }),
        onClosed: (reason) => setState({ name: "closed", reason }),
      });
    } catch (error) {
      setState({ name: "closed", reason: error instanceof Error ? error.message : "The session could not start" });
    }
  }

  if (hosts.length === 0) {
    return <EmptyState icon={Server} title="No hosts" description="Add one to services/gateway/.env and start again." />;
  }

  return (
    <>
      <SegmentedControl
        label="Relay"
        value={relay}
        onValueChange={setRelay}
        options={[{ value: "lite", label: "guacamole-lite" }, { value: "own", label: "Our own relay" }]}
      />
      <ListGroup>
        {hosts.map(({ id, label, type }) => (
          <ListGroupItem
            key={id}
            icon={Server}
            title={label}
            description={type.toUpperCase()}
            end={<Button disabled={isOpen} aria-label={`Connect to ${label}`} onClick={(event) => connect(id, event.timeStamp)}>Connect</Button>}
          />
        ))}
      </ListGroup>
      <div role="status">
        {state.name === "connecting" && <Callout>Connecting…</Callout>}
        {state.name === "connected" && <Callout variant="success">Connected. First picture after {state.milliseconds} ms.</Callout>}
        {state.name === "closed" && <Callout variant="warning">{state.reason}</Callout>}
      </div>
      {isOpen && <Button variant="outline" onClick={() => session.current?.close()}>Disconnect</Button>}
      <div
        ref={screen}
        tabIndex={0}
        role="application"
        aria-label="Remote screen"
        className="h-[70vh] w-full overflow-hidden rounded-lg border border-border bg-black outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
    </>
  );
}
