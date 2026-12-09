import { useEffect, useState } from "react"
import { LoaderCircleIcon, XIcon } from "lucide-react"

import { PageHeader } from "@/components/app-shell"
import { StatusDot } from "@/components/status"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDateTime, formatDuration } from "@/lib/format"
import { useI18n, type TKey } from "@/lib/i18n"
import { useEvents } from "@/lib/queries"
import type { AppEvent } from "@/lib/types"

const eventTypes = [
  "node_down",
  "node_up",
  "host_disabled",
  "host_enabled",
  "host_overridden",
  "host_released",
  "dry_run_disable",
  "dry_run_enable",
  "mihomo_removed",
  "mihomo_restored",
  "panel_unreachable",
  "panel_restored",
  "guard_triggered",
  "node_blocked",
  "node_probe",
  "node_unblocked",
  "block_guard",
  "error",
  "telegram_failed",
  "login",
  "login_failed",
  "settings_updated",
]

const enableReasons: Record<string, TKey> = {
  manual: "ev.enableReason.manual",
  "nodes recovered": "ev.enableReason.recovered",
  "traffic below limit": "ev.enableReason.traffic",
  "online recovered": "ev.enableReason.online",
}

function useEventText() {
  const { t, has, lang } = useI18n()
  return (e: AppEvent): { title: string; details: string } => {
    const meta = (e.meta ?? {}) as Record<string, unknown>
    const key = e.type === "node_probe" && meta.error ? "ev.node_probe_failed" : `ev.${e.type}`
    if (!has(key)) return { title: e.message, details: "" }
    const vars: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(meta)) {
      if (typeof v === "string" || typeof v === "number") vars[k] = v
    }
    if (typeof meta.downtimeSeconds === "number") vars.downtime = formatDuration(meta.downtimeSeconds * 1000, lang)
    if (e.type === "telegram_failed" && has(`tg.event.${meta.event}`)) vars.event = t(`tg.event.${meta.event}` as TKey)
    if (e.type === "node_probe" && has(`probe.outcome.${meta.outcome}`)) vars.result = t(`probe.outcome.${meta.outcome}` as TKey)
    if (e.type === "node_probe") vars.provider = has(`probe.provider.${meta.provider}`) ? t(`probe.provider.${meta.provider}` as TKey) : "Latency Lab"

    let details = ""
    switch (e.type) {
      case "host_disabled":
      case "dry_run_disable":
        details = Array.isArray(meta.nodes) ? (meta.nodes as string[]).join(", ") : ""
        if (meta.reason === "traffic") details = t("ev.trafficDetails", { percent: String(meta.percent ?? "") }) + (details ? ` · ${details}` : "")
        if (meta.reason === "blocked") details = t("ev.blockDetails", { minutes: String(meta.minutes ?? "") }) + (details ? ` · ${details}` : "")
        break
      case "host_enabled":
        details = meta.reason ? t(enableReasons[String(meta.reason)] ?? "ev.enableReason.recovered") : ""
        break
      case "node_down":
        details = String(meta.message ?? "")
        break
      case "node_probe":
        details = String(meta.error ?? meta.note ?? "")
        break
      case "mihomo_removed":
      case "mihomo_restored":
        details = Array.isArray(meta.groups) ? (meta.groups as string[]).join(", ") : ""
        if (Array.isArray(meta.rules) && meta.rules.length)
          details += (details ? " · " : "") + `${t("hosts.rules")}: ${meta.rules.length}`
        break
      case "error":
      case "panel_unreachable":
      case "telegram_failed":
        details = String(meta.error ?? e.message)
        break
    }
    return { title: t(key as TKey, vars), details }
  }
}

const levelColor = { info: "blue", warn: "yellow", error: "red" } as const


export function EventsPage() {
  const { t, lang } = useI18n()
  const [type, setType] = useState("all")
  const [level, setLevel] = useState("all")
  const [search, setSearch] = useState("")
  const [query, setQuery] = useState("")
  const text = useEventText()

  // Search runs on the server, so wait for a pause in typing.
  useEffect(() => {
    const id = window.setTimeout(() => setQuery(search.trim()), 300)
    return () => window.clearTimeout(id)
  }, [search])

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isLoading } = useEvents({
    type: type === "all" ? "" : type,
    level: level === "all" ? "" : level,
    search: query,
  })
  const events = data?.pages.flatMap((p) => p.events) ?? []

  return (
    <Card className="w-full px-3 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title={t("events.title")}
        description={t("events.desc")}
        actions={
          <>
            <div className="relative min-w-0 basis-full md:w-56 md:basis-auto">
              <Input
                className="ps-4 pe-10"
                placeholder={t("home.filter")}
                aria-label={t("home.filter")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("home.clear")}
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  onClick={() => setSearch("")}
                >
                  <XIcon />
                </Button>
              )}
            </div>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger className="min-w-0 flex-1 md:w-56 md:flex-none" aria-label={t("events.type")}>
                <SelectValue placeholder={t("events.type")} />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">{t("common.all")}</SelectItem>
                {eventTypes.map((et) => (
                  <SelectItem key={et} value={et}>
                    {t(`evtype.${et}` as TKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={level} onValueChange={setLevel}>
              <SelectTrigger className="w-36" aria-label={t("events.level")}>
                <SelectValue placeholder={t("events.level")} />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">{t("common.all")}</SelectItem>
                {(["info", "warn", "error"] as const).map((l) => (
                  <SelectItem key={l} value={l}>
                    <StatusDot color={levelColor[l]} />
                    {t(`events.level.${l}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        }
      />
      <div className="relative max-w-full overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <TableHeader className="border-b-2">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-44 ps-6">{t("events.time")}</TableHead>
              <TableHead>{t("events.event")}</TableHead>
              <TableHead className="hidden pe-6 md:table-cell">{t("events.details")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="h-37 text-center">
                  <LoaderCircleIcon className="mx-auto size-10 animate-spin opacity-60" />
                </TableCell>
              </TableRow>
            )}
            {!isLoading && events.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={3} className="h-37 text-center text-muted-foreground">
                  {t("events.empty")}
                </TableCell>
              </TableRow>
            )}
            {events.map((e) => {
              const { title, details } = text(e)
              return (
                <TableRow key={e.id}>
                  <TableCell className="py-3 ps-6 align-top text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    <span className="inline-flex h-5 items-center gap-2.5">
                      <StatusDot color={levelColor[e.level] ?? "gray"} />
                      {formatDateTime(new Date(e.time), lang)}
                    </span>
                  </TableCell>
                  <TableCell className="py-3 align-top">
                    <div className="leading-5">{title}</div>
                    {details && <div className="mt-0.5 text-xs break-all text-muted-foreground md:hidden">{details}</div>}
                  </TableCell>
                  <TableCell className="hidden max-w-md py-3 pe-6 align-top text-xs leading-5 break-all text-muted-foreground md:table-cell">
                    {details}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </table>
      </div>
      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage && <LoaderCircleIcon className="animate-spin" />}
            {t("common.loadMore")}
          </Button>
        </div>
      )}
    </Card>
  )
}
