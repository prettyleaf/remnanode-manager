import { cn } from "@/lib/utils"
import { formatDuration, parseTime } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import type { NodeView } from "@/lib/types"
import { Meter } from "@/components/traffic"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

/**
 * Users online against the node's usual level (the median of the last hour).
 * The bar is full at the usual level, so a drop reads as an emptying meter.
 */
export function NodeOnline({ node, now, detailed, className }: { node: NodeView; now: number; detailed?: boolean; className?: string }) {
  const { t, lang } = useI18n()
  const { online, block } = node
  if (online == null) return <span className={cn("text-muted-foreground", className)}>—</span>

  const drop = parseTime(block.dropSince)
  const blocked = parseTime(block.blockedSince)
  const note = drop ? t(blocked ? "block.blockedFor" : "block.dropping", { time: formatDuration(now - drop.getTime(), lang) }) : ""

  if (block.usual <= 0) {
    return <span className={cn("tabular-nums", className)}>{online}</span>
  }

  const ratio = (online / block.usual) * 100
  const tone = blocked ? "red" : drop ? "yellow" : node.excluded ? "gray" : "green"
  const meter = <Meter value={ratio} label={String(online)} tone={tone} />
  const usual = t("online.usual", { count: block.usual })

  if (detailed) {
    return (
      <div className={cn("grid gap-1.5", className)}>
        {meter}
        <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
          <span>{usual}</span>
          {note && <span className={blocked ? "text-red-600 dark:text-red-400" : "text-yellow-700 dark:text-yellow-400"}>{note}</span>}
        </div>
      </div>
    )
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className={cn("w-full", className)}>{meter}</div>
      </TooltipTrigger>
      <TooltipContent className="tabular-nums">
        {usual}
        {note && <span className="text-muted-foreground"> · {note}</span>}
      </TooltipContent>
    </Tooltip>
  )
}
