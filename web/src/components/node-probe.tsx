import { Link } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { LoaderCircleIcon, RadarIcon } from "lucide-react"

import { StatusDot } from "@/components/status"
import { Button } from "@/components/ui/button"
import { post } from "@/lib/api"
import { formatRelative, parseTime, useNow } from "@/lib/format"
import { useI18n, type TKey } from "@/lib/i18n"
import type { DotColor } from "@/lib/node-state"
import type { NodeProbe, NodeView, ProbeProvider } from "@/lib/types"

const outcomeTone: Record<string, DotColor> = {
  ok: "green",
  blocked: "red",
  partial: "yellow",
  port_closed: "yellow",
  unreachable: "gray",
}

/** The node and its hosts have no address reachable from outside; nothing was paid for. */
const noPublicAddress = (error: string) => error.startsWith("no public IPv4 address")

/** The newer of two probes, by start time. */
function latest(a?: NodeProbe, b?: NodeProbe): NodeProbe | undefined {
  if (!a || !b) return a ?? b
  return new Date(a.startedAt) >= new Date(b.startedAt) ? a : b
}

function formatRub(kopecks: number, lang: string) {
  return new Intl.NumberFormat(lang, { style: "currency", currency: "RUB", maximumFractionDigits: 2 }).format(kopecks / 100)
}

/** One service's check of the node from inside Russia: the last verdict and a button to run it again. */
function ProviderProbe({ node, provider }: { node: NodeView; provider: ProbeProvider }) {
  const { t, lang } = useI18n()
  const qc = useQueryClient()
  const now = useNow(15_000)
  const run = useMutation({
    mutationKey: ["probe", node.uuid, provider],
    mutationFn: () => post<NodeProbe>(`/nodes/${node.uuid}/probe`, { provider }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["status"] }),
    onError: (e: Error) => toast.error(e.message),
  })

  const probe = latest(
    node.probes?.find((p) => p.provider === provider),
    run.data?.provider === provider ? run.data : undefined,
  )
  const running = run.isPending || !!probe?.running
  const checked = parseTime(probe?.checkedAt)
  // The clock ticks every 15 s; a fresh result must not read as "in 3 seconds".
  const checkedText = checked && t("probe.checked", { time: formatRelative(checked, Math.max(now, checked.getTime()), lang) })
  const meta = [
    checkedText,
    probe && !probe.manual && t("probe.auto"),
    // A non-breaking hyphen keeps a name like "se-sto-02" on one line.
    probe?.sharedWith && t("probe.shared", { node: probe.sharedWith.replaceAll("-", "\u2011") }),
    probe?.cost && t("probe.cost", { price: formatRub(probe.cost, lang) }),
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <div className="grid gap-3 rounded-md border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h4 className="text-sm font-medium">
            {t("probe.title")} · {t(`probe.provider.${provider}` as TKey)}
          </h4>
          <p className="text-xs text-pretty text-muted-foreground">{t(`probe.desc.${provider}` as TKey)}</p>
        </div>
        <Button variant="outline" size="sm" className="shrink-0" onClick={() => run.mutate()} disabled={running}>
          {running ? <LoaderCircleIcon className="animate-spin" /> : <RadarIcon />}
          {probe && !running ? t("probe.rerun") : t("probe.run")}
        </Button>
      </div>

      {running && <p className="text-xs text-muted-foreground">{t("probe.running")}</p>}

      {probe && !probe.running && (
        <div className="grid gap-1.5 border-t border-border/60 pt-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <StatusDot color={probe.error ? "red" : (outcomeTone[probe.outcome ?? ""] ?? "gray")} />
            <span className="font-medium">
              {probe.error ? t(noPublicAddress(probe.error) ? "probe.noPublic" : "probe.failed") : t(`probe.outcome.${probe.outcome}` as TKey)}
              {provider === "bschek" && probe.verdict && !probe.error && (
                <span className="font-normal text-muted-foreground tabular-nums"> · {probe.verdict}</span>
              )}
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">{meta}</span>
          </div>
          <div className="font-mono text-xs text-muted-foreground">
            {probe.target}:{probe.port}
            {provider === "latencylab" && probe.sni && ` · SNI ${probe.sni}`}
            {provider === "latencylab" && probe.verdict && ` · ${probe.verdict}`}
          </div>
          {probe.error && <p className="text-xs break-words text-muted-foreground">{probe.error}</p>}
          {provider === "latencylab" && !probe.error && probe.note && <p className="text-xs break-words text-muted-foreground">{probe.note}</p>}
          {!!probe.units?.length && (
            <ul className="mt-1.5 grid gap-1 text-xs">
              {probe.units.map((u) => (
                <li key={u.unit} className="flex items-center gap-2">
                  <StatusDot color={!u.measured ? "gray" : u.reachable ? "green" : "red"} className="size-1.5" />
                  <span className="min-w-0 flex-1 truncate">
                    {u.operator} · {u.region}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {!u.measured ? t("probe.unitNotMeasured") : u.reachable ? t("probe.unitOk") : t("probe.unitBlocked")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

/** Checks of the node from inside Russia by every service that is set up. */
export function NodeProbePanel({ node, providers }: { node: NodeView; providers: ProbeProvider[] }) {
  const { t } = useI18n()
  if (providers.length === 0) {
    return (
      <div className="flex items-start justify-between gap-4 rounded-md border p-4">
        <div className="grid gap-1">
          <h4 className="text-sm font-medium">{t("probe.title")}</h4>
          <p className="text-xs text-pretty text-muted-foreground">{t("probe.notConfigured")}</p>
        </div>
        <Button asChild variant="outline" size="sm" className="shrink-0">
          <Link to="/settings?tab=block">{t("probe.openSettings")}</Link>
        </Button>
      </div>
    )
  }
  return (
    <>
      {providers.map((p) => (
        <ProviderProbe key={p} node={node} provider={p} />
      ))}
    </>
  )
}
