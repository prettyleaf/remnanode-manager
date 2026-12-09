import { RefreshCwIcon } from "lucide-react"

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { checkPhase, useCheckRequests } from "@/lib/check-state"
import { formatRelative, useNow } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import type { StatusResponse } from "@/lib/types"
import { cn } from "@/lib/utils"

const R = 7
const C = 2 * Math.PI * R

/** A ring that fills up until the next scheduled check. */
function CountdownRing({ progress, cycle }: { progress: number; cycle: number }) {
  return (
    <svg viewBox="0 0 18 18" className="size-[1.125rem] -rotate-90" aria-hidden="true">
      <circle cx="9" cy="9" r={R} fill="none" stroke="currentColor" strokeWidth="2" className="opacity-20" />
      <circle
        // A new cycle remounts the arc, so it starts from empty instead of rewinding.
        key={cycle}
        cx="9"
        cy="9"
        r={R}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={C}
        strokeDashoffset={C * (1 - progress)}
        // The clock ticks once a second; a linear one-second glide makes the fill continuous.
        className="transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none"
      />
    </svg>
  )
}

// Contextual icon swap: both glyphs stay mounted and cross-fade with scale and blur.
const glyph = "col-start-1 row-start-1 grid place-items-center transition-[opacity,scale,filter] duration-300 ease-[cubic-bezier(0.2,0,0,1)]"
const shown = "scale-100 opacity-100 blur-none"
const hidden = "scale-25 opacity-0 blur-[4px]"

/**
 * Check cycle at a glance: a filling ring while waiting for the next check,
 * spinning arrows while a check runs. Exact times live in the tooltip.
 */
export function CheckIndicator({ status, className }: { status?: StatusResponse; className?: string }) {
  const { t, lang } = useI18n()
  const now = useNow()
  useCheckRequests()
  const phase = checkPhase(status, now)
  if (phase.kind === "idle") return null

  const checking = phase.kind === "checking"
  const label = checking
    ? t("home.checking")
    : [
        phase.checkedAt && t("home.checked", { time: formatRelative(phase.checkedAt, now, lang) }),
        t("home.next", { time: formatRelative(phase.nextAt, now, lang) }),
      ]
        .filter(Boolean)
        .join(" · ")
  const sentence = label.charAt(0).toUpperCase() + label.slice(1)

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            aria-label={sentence}
            className={cn(
              "inline-grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )}
          >
            <span className={cn(glyph, checking ? hidden : shown)}>
              {phase.kind === "waiting" && <CountdownRing progress={phase.progress} cycle={phase.nextAt.getTime()} />}
            </span>
            <span className={cn(glyph, checking ? shown : hidden)}>
              <RefreshCwIcon
                className={cn("size-[1.125rem]", checking && "animate-spin [animation-duration:1.2s] motion-reduce:animate-none")}
                strokeWidth={2}
              />
            </span>
          </span>
        </TooltipTrigger>
        <TooltipContent className="tabular-nums">{sentence}</TooltipContent>
      </Tooltip>
      {/* Announce only the start of a check; the countdown would be noise every second. */}
      <span role="status" className="sr-only">
        {checking ? t("home.checking") : ""}
      </span>
    </>
  )
}
