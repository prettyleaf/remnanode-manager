import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import type { NodeTraffic } from "@/lib/types"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

type Tone = "green" | "yellow" | "red" | "gray"

const labelColors: Record<Tone, string> = {
  green: "",
  yellow: "text-yellow-700 dark:text-yellow-400",
  red: "font-medium text-red-600 dark:text-red-400",
  gray: "text-muted-foreground",
}

const meterColors: Record<Tone, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-500",
  red: "bg-red-500",
  gray: "bg-primary/40",
}

/**
 * Beszel's meter cell: the value on the left, a flat bar on the right whose
 * colour is the state. `marker` draws a hairline where the threshold sits.
 */
export function Meter({
  value,
  label,
  tone,
  marker,
  className,
}: {
  value: number
  label: string
  tone: Tone
  marker?: number
  className?: string
}) {
  return (
    <div className={cn("flex w-full min-w-0 items-center gap-2 tracking-tight tabular-nums", className)}>
      <span className={cn("min-w-9 shrink-0", labelColors[tone])}>{label}</span>
      <span
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(Math.min(100, Math.max(0, value)))}
        className={cn("relative grid h-[1em] min-w-8 flex-1 overflow-hidden rounded-sm", tone === "red" ? "bg-red-500/15" : "bg-muted")}
      >
        <span
          className={cn("h-full transition-[width] duration-300 ease-(--ease-out-strong)", meterColors[tone])}
          // A collapse to almost nothing must still read as a red or yellow bar, not an empty one.
          style={{ width: `${Math.min(100, Math.max(tone === "red" || tone === "yellow" ? 8 : 0, value))}%` }}
        />
        {marker != null && (
          <span aria-hidden="true" className="absolute inset-y-0 w-px bg-foreground/45" style={{ left: `${marker}%` }} />
        )}
      </span>
    </div>
  )
}

function trafficTone(percent: number, limit: number, over: boolean): Tone {
  if (over || percent >= limit) return "red"
  if (percent >= limit - 10) return "yellow"
  return "green"
}

/**
 * Node traffic against its panel limit. `threshold` marks the share at which
 * hosts are disabled; leave it out while traffic-based disabling is off.
 * `detailed` adds the byte counts under the bar for sheets and cards.
 */
export function TrafficBar({
  traffic,
  threshold,
  dimmed,
  detailed,
  className,
}: {
  traffic: NodeTraffic
  threshold?: number
  dimmed?: boolean
  detailed?: boolean
  className?: string
}) {
  const { t, lang } = useI18n()
  const { usedBytes, limitBytes } = traffic

  if (limitBytes <= 0) {
    return (
      <span className={cn("text-sm whitespace-nowrap text-muted-foreground tabular-nums", className)}>
        {formatBytes(usedBytes, lang)}
        <span className="opacity-70"> · {t("traffic.noLimit")}</span>
      </span>
    )
  }

  const percent = (usedBytes / limitBytes) * 100
  const marker = threshold != null && Number.isFinite(threshold) && threshold < 100 ? threshold : undefined
  const tone = dimmed ? "gray" : trafficTone(percent, marker ?? 100, traffic.overLimit)
  const amounts = `${formatBytes(usedBytes, lang)} / ${formatBytes(limitBytes, lang)}`
  const notes = [traffic.overLimit && t("traffic.over"), traffic.resetDay && t("traffic.resetDay", { day: traffic.resetDay })].filter(Boolean)
  const meter = <Meter value={percent} label={`${Math.floor(percent)}%`} tone={tone} marker={marker} />

  if (detailed) {
    return (
      <div className={cn("grid gap-1.5", className)}>
        {meter}
        <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground tabular-nums">
          <span>{amounts}</span>
          {notes.length > 0 && <span className={cn(traffic.overLimit && "text-red-600 dark:text-red-400")}>{notes.join(" · ")}</span>}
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
        {amounts}
        {notes.length > 0 && <span className="text-muted-foreground"> · {notes.join(" · ")}</span>}
      </TooltipContent>
    </Tooltip>
  )
}
