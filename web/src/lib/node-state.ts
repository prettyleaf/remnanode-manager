import type { HostState, NodeView } from "@/lib/types"

// Beszel's state vocabulary: green up, yellow pending/degraded, red down, faded primary paused.
export const dotColors = {
  green: "bg-green-500",
  red: "bg-red-500",
  yellow: "bg-yellow-500",
  gray: "bg-primary/40",
  blue: "bg-sky-500",
} as const

export type DotColor = keyof typeof dotColors

/** A node that is up can still be in trouble: no traffic left, or its users gone. */
export function nodeTone(node: NodeView): DotColor {
  if (node.status === "down") return "red"
  if (node.status !== "up") return "gray"
  if (node.traffic.overLimit || node.block.blockedSince) return "yellow"
  return "green"
}

export function nodeHasIssue(node: NodeView): boolean {
  return node.status === "up" && (node.traffic.overLimit || !!node.block.blockedSince || !!node.block.dropSince)
}

export function hostTone(state: HostState): DotColor {
  if (state === "managed") return "red"
  if (state === "at_risk" || state === "dry_run") return "yellow"
  if (state === "ok" || state === "overridden") return "green"
  return "gray"
}
