import { useSyncExternalStore } from "react"

import { parseTime } from "@/lib/format"
import type { StatusResponse } from "@/lib/types"

/**
 * The server rewrites `nextCheckAt` at the end of every check cycle, so a
 * snapshot whose `nextCheckAt` has not changed yet belongs to the cycle that
 * is still running. That keeps the client clock out of "is it done yet".
 */

// A cycle times out after two minutes on the server; give up waiting a little later.
const MAX_CHECK_MS = 150_000

let requested: { cycle: string; at: number } | null = null
const listeners = new Set<() => void>()

/** Remember which cycle was current when "Check now" was pressed. */
export function markCheckRequested(status: StatusResponse | undefined) {
  requested = { cycle: status?.snapshot.nextCheckAt ?? "", at: Date.now() }
  listeners.forEach((l) => l())
}

/** A request that never reached the server leaves no cycle to wait for. */
export function clearCheckRequest() {
  requested = null
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function requestedFor(status: StatusResponse | undefined, now: number): boolean {
  return !!requested && requested.cycle === (status?.snapshot.nextCheckAt ?? "") && now - requested.at < MAX_CHECK_MS
}

export type CheckPhase =
  | { kind: "idle" }
  | { kind: "waiting"; progress: number; checkedAt: Date | null; nextAt: Date }
  | { kind: "checking" }

export function checkPhase(status: StatusResponse | undefined, now: number): CheckPhase {
  if (!status?.checker.configured) return { kind: "idle" }
  const nextAt = parseTime(status.snapshot.nextCheckAt)
  if (requestedFor(status, now)) return { kind: "checking" }
  if (!nextAt) return { kind: "idle" }
  const overdue = now - nextAt.getTime()
  if (overdue >= 0) return overdue < MAX_CHECK_MS ? { kind: "checking" } : { kind: "idle" }
  const interval = Math.max(1, status.checker.intervalSeconds) * 1000
  const progress = Math.min(1, Math.max(0, 1 - (nextAt.getTime() - now) / interval))
  return { kind: "waiting", progress, checkedAt: parseTime(status.snapshot.checkedAt), nextAt }
}

/** Re-renders when a manual check is requested; pair with `useNow` for the clock. */
export function useCheckRequests() {
  return useSyncExternalStore(subscribe, () => requested)
}

/** Poll faster while a cycle is running so the result shows up as soon as it lands. */
export function statusPollInterval(status: StatusResponse | undefined): number {
  return checkPhase(status, Date.now()).kind === "checking" ? 1_500 : 5_000
}
