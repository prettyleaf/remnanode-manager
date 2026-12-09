import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { useI18n, type TKey } from "@/lib/i18n"
import { dotColors, nodeTone, type DotColor } from "@/lib/node-state"
import type { HostState, NodeStatus, NodeView } from "@/lib/types"

export function StatusDot({ color, pulse, className }: { color: DotColor; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2 shrink-0", className)}>
      {pulse && (
        <span
          className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-75 motion-reduce:hidden", dotColors[color])}
          style={{ animationDuration: "1.5s" }}
        />
      )}
      <span className={cn("relative inline-flex size-full rounded-full", dotColors[color])} />
    </span>
  )
}

const nodeLabels: Record<string, TKey> = {
  up: "node.up",
  down: "node.down",
  disabled: "node.disabled",
}

export function NodeStatusLabel({ node, className }: { node: NodeView; className?: string }) {
  const { t } = useI18n()
  const tone = nodeTone(node)
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <StatusDot color={tone} pulse={node.status === "down"} />
      {t(nodeLabels[node.status] ?? "node.unknown")}
    </span>
  )
}

/** Status as a plain dot and word, the way Beszel labels a system. */
export function NodeStatusBadge({ status }: { status: NodeStatus }) {
  const { t } = useI18n()
  const color: DotColor = status === "up" ? "green" : status === "down" ? "red" : "gray"
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <StatusDot color={color} pulse={status === "down"} />
      {t(nodeLabels[status] ?? "node.unknown")}
    </span>
  )
}

const hostStateVariant: Record<HostState, "success" | "warning" | "danger" | "muted" | "outline"> = {
  ok: "success",
  at_risk: "warning",
  managed: "danger",
  dry_run: "warning",
  overridden: "outline",
  disabled: "muted",
  excluded: "muted",
  unbound: "muted",
}

export function HostStateBadge({ state }: { state: HostState }) {
  const { t } = useI18n()
  return (
    <Badge variant={hostStateVariant[state]} className="font-medium">
      {t(`state.${state}` as TKey)}
    </Badge>
  )
}

export function BlockBadge() {
  const { t } = useI18n()
  return (
    <Badge variant="warning" className="gap-1.5 font-medium">
      <StatusDot color="yellow" pulse className="size-1.5" />
      {t("block.badge")}
    </Badge>
  )
}
