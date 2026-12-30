import { Cable, Globe, Monitor, SquareTerminal, VenetianMask, type LucideIcon } from "lucide-react";
import type { HostProtocol } from "@/lib/validation/host";

/** Tells the hosts apart in the menu and in the search. */
export const PROTOCOL_ICONS: Record<HostProtocol, LucideIcon> = { ssh: SquareTerminal, telnet: Cable, rdp: Monitor, "browser-public": Globe, "browser-private": VenetianMask };
