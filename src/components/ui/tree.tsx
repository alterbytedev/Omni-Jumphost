"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ContextMenu } from "@base-ui/react/context-menu";
import type { LucideIcon } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenuContent } from "./dropdown-menu";

export interface TreeNode {
  id: string;
  label: string;
  icon?: LucideIcon;
  /** The icon while the branch is open. */
  openIcon?: LucideIcon;
  /** Right side: a count or a status. */
  end?: ReactNode;
  /** An empty list is a branch without anything in it. */
  children?: TreeNode[];
}

interface TreeProps {
  label: string;
  nodes: TreeNode[];
  selectedId?: string;
  onSelect: (id: string) => void;
  /** Branches that are open at first. */
  defaultOpen?: string[];
  /** Low rows with small text, for a sidebar with many of them. */
  isCompact?: boolean;
  /** A click on a branch opens or closes it, and never selects it. */
  isBranchToggle?: boolean;
  /** Items of the menu on right-click, a long press or the menu key. Null: this one has no menu. */
  renderMenu?: (id: string) => ReactNode;
}

interface Row {
  node: TreeNode;
  level: number;
  parent?: string;
}

function getRows(nodes: TreeNode[], open: ReadonlySet<string>, level = 1, parent?: string): Row[] {
  return nodes.flatMap((node) => [
    { node, level, parent },
    ...(node.children && open.has(node.id) ? getRows(node.children, open, level + 1, node.id) : []),
  ]);
}

/** Things inside things: folders, departments, categories. Up and down go through it, left and right close and open. */
export function Tree({ label, nodes, selectedId, onSelect, defaultOpen = [], isCompact = false, isBranchToggle = false, renderMenu }: TreeProps) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(defaultOpen));
  const [focusedId, setFocusedId] = useState<string>();
  const [menuId, setMenuId] = useState<string>();
  const root = useRef<HTMLUListElement>(null);
  const rows = getRows(nodes, open);
  // The one row that Tab reaches. A closed branch can take the old one away.
  const reachable = [focusedId, selectedId].find((id) => rows.some(({ node }) => node.id === id)) ?? rows[0]?.node.id;

  function toggle(id: string, on = !open.has(id)) {
    const next = new Set(open);
    if (on) next.add(id);
    else next.delete(id);
    setOpen(next);
  }

  function choose({ id, children }: TreeNode) {
    if (children && isBranchToggle) toggle(id);
    else onSelect(id);
  }

  function focus(id: string | undefined) {
    if (!id) return;
    setFocusedId(id);
    root.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)?.focus();
  }

  function onKeyDown(event: KeyboardEvent, { node, parent }: Row) {
    const index = rows.findIndex((row) => row.node.id === node.id);
    const isOpen = open.has(node.id);
    const actions: Record<string, () => void> = {
      ArrowDown: () => focus(rows[index + 1]?.node.id),
      ArrowUp: () => focus(rows[index - 1]?.node.id),
      Home: () => focus(rows[0].node.id),
      End: () => focus(rows.at(-1)?.node.id),
      ArrowRight: () => (node.children && !isOpen ? toggle(node.id, true) : node.children?.length && focus(rows[index + 1].node.id)),
      ArrowLeft: () => (node.children && isOpen ? toggle(node.id, false) : focus(parent)),
      Enter: () => choose(node),
      " ": () => choose(node),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  const list = (
    <ul ref={root} role="tree" aria-label={label} className={isCompact ? "text-xs" : "text-sm"}>
      {rows.map((row) => {
        const { node, level } = row;
        const { id, children } = node;
        const Icon = (open.has(id) && node.openIcon) || node.icon;
        const isSelected = id === selectedId;
        return (
          <li
            key={id}
            role="treeitem"
            data-node={id}
            aria-level={level}
            aria-expanded={children && open.has(id)}
            aria-selected={isSelected}
            tabIndex={id === reachable ? 0 : -1}
            onFocus={() => setFocusedId(id)}
            onKeyDown={(event) => onKeyDown(event, row)}
            onClick={() => choose(node)}
            onContextMenu={(event) => {
              if (renderMenu?.(id)) setMenuId(id);
              // Without a menu of its own, it gets the one of the browser.
              else event.stopPropagation();
            }}
            style={{ paddingLeft: `${(level - 1) * (isCompact ? 0.75 : 1.25)}rem` }}
            className={cn(
              "relative flex cursor-pointer items-center rounded-md pr-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11",
              isCompact ? "min-h-6 gap-1 select-none" : "min-h-8 gap-1.5",
              isSelected && "bg-primary-soft font-medium text-primary hover:bg-primary-soft"
            )}
          >
            {/* A line down from every branch it is in. */}
            {isCompact &&
              Array.from({ length: level - 1 }, (_, depth) => (
                <span
                  key={depth}
                  aria-hidden="true"
                  className="absolute inset-y-0 border-l border-dotted border-input"
                  style={{ left: `${depth * 0.75 + 0.625}rem` }}
                />
              ))}
            {children ? (
              // The arrow keys do this for a keyboard, so it is only for pointers.
              <span
                aria-hidden="true"
                onClick={(event) => {
                  event.stopPropagation();
                  toggle(id);
                }}
                className={cn("flex shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground", isCompact ? "size-5" : "size-7")}
              >
                <ChevronRight className={cn(isCompact ? "size-3.5" : "size-4", "transition-transform", open.has(id) && "rotate-90")} />
              </span>
            ) : (
              <span className={cn("shrink-0", isCompact ? "w-5" : "w-7")} />
            )}
            {Icon && <Icon className={cn("shrink-0", isCompact ? "size-3.5" : "size-4")} aria-hidden="true" />}
            <span className="min-w-0 flex-1 truncate">{node.label}</span>
            {node.end && <span className="shrink-0 font-normal text-muted-foreground tabular-nums">{node.end}</span>}
          </li>
        );
      })}
    </ul>
  );

  if (!renderMenu) return list;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger render={list} />
      <DropdownMenuContent className="w-48">{menuId && renderMenu(menuId)}</DropdownMenuContent>
    </ContextMenu.Root>
  );
}
