"use client";

import { useSyncExternalStore } from "react";

export type SessionState = "connecting" | "connected" | "closed";
/** `attempt` goes up with each new connection of the same tab. */
export type SessionTab = { state: SessionState; attempt: number; isKept?: boolean };
/** What the list of sessions can ask of an open one. */
export type SessionControls = { end?: () => void; keep?: (on: boolean) => void };

/** A tab is named by the id of its host. A second one of a private browser has `~2` behind it, and so on. */
export const hostOf = (tab: string): string => tab.split("~")[0] ?? tab;
/** How people call a tab: the name of its host, with its number when it is not the first. */
export const tabName = (hosts: readonly { id: string; label: string }[], tab: string): string => {
  const [id = tab, number] = tab.split("~");
  return [hosts.find((host) => host.id === id)?.label ?? id, number].filter(Boolean).join(" ");
};

const EMPTY: ReadonlyMap<string, SessionTab> = new Map();
/** The open tabs by name, in the order in which they were opened. Shared by the tabs and the tree in the sidebar. */
let sessions = EMPTY;
const listeners = new Set<() => void>();

function change(next: ReadonlyMap<string, SessionTab>) {
  sessions = next;
  for (const tell of listeners) tell();
}

const set = (id: string, tab: SessionTab) => change(new Map(sessions).set(id, tab));

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
};

export const useSessions = () => useSyncExternalStore(subscribe, () => sessions, () => EMPTY);

/** For a click on a host: a new tab, or a new connection in the tab whose session ended. */
export function connectSession(id: string) {
  const tab = sessions.get(id);
  if (!tab || tab.state === "closed") set(id, { state: "connecting", attempt: (tab?.attempt ?? 0) + 1 });
}

/** One more tab of a host, and its name. */
export function openAnother(hostId: string): string {
  let tab = hostId;
  for (let number = 2; sessions.has(tab); number++) tab = `${hostId}~${number}`;
  connectSession(tab);
  return tab;
}

/** For an address with a host: opens its tab, and leaves one that is there as it is. */
export function showSession(id: string) {
  if (!sessions.has(id)) connectSession(id);
}

export function setSessionState(id: string, state: SessionState) {
  const tab = sessions.get(id);
  if (tab && tab.state !== state) set(id, { ...tab, state });
}

export function setSessionKept(id: string, isKept: boolean) {
  const tab = sessions.get(id);
  if (tab && Boolean(tab.isKept) !== isKept) set(id, { ...tab, isKept });
}

const controls = new Map<string, SessionControls>();
export function setSessionControls(id: string, own: SessionControls | undefined) {
  if (own) controls.set(id, own);
  else controls.delete(id);
}
/** Ends it on the host too, before its tab goes. Without this an always-on session stays. */
export const endSession = (id: string) => controls.get(id)?.end?.();
export const keepSession = (id: string, on: boolean) => controls.get(id)?.keep?.(on);

export function closeSession(id: string) {
  const next = new Map(sessions);
  if (next.delete(id)) change(next);
}

/** Closes a tab. Was it the one on show, then the one beside it comes. */
export function closeAndShowNext(id: string, activeId: string | undefined) {
  const ids = [...sessions.keys()];
  const at = ids.indexOf(id);
  closeSession(id);
  if (id === activeId) showInAddress(ids[at + 1] ?? ids[at - 1]);
}

/** Ends and closes every tab of a host. */
export function closeHost(hostId: string) {
  for (const tab of [...sessions.keys()].filter((key) => hostOf(key) === hostId)) {
    endSession(tab);
    closeSession(tab);
  }
}

export function closeAllSessions() {
  if (sessions.size) change(EMPTY);
}

/**
 * Changes the host in the address while on the Hosts page. Without the server: a change of tab is there at once, and
 * the first keys go to the right host. `id` undefined: the list of all hosts.
 */
export function showInAddress(id: string | undefined) {
  window.history.pushState(null, "", id ? `/dashboard/hosts?host=${id}` : "/dashboard/hosts");
}

/**
 * A window of its own for a host, without menus, that can take any size. It starts a session of its own, which stays
 * when this page is left. False when the browser blocked the window.
 */
export function openWindow(hostId: string): boolean {
  // A name of its own each time: else a second one would take the window of the first.
  const opened = window.open(`/console/${hostId}`, `console-${hostId}-${Date.now()}`, "popup,width=1024,height=720");
  if (opened) opened.opener = null;
  return opened !== null;
}
