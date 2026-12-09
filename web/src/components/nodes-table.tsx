import { Fragment, useCallback, useMemo, useState, type ComponentType, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ClockArrowUpIcon,
  EyeIcon,
  EyeOffIcon,
  FilterIcon,
  GaugeIcon,
  GlobeIcon,
  LayoutGridIcon,
  LayoutListIcon,
  LoaderCircleIcon,
  MapPinIcon,
  ServerIcon,
  Settings2Icon,
  UsersIcon,
  XIcon,
} from "lucide-react"

import { CheckIndicator } from "@/components/check-indicator"
import { NodeProbePanel } from "@/components/node-probe"
import { NodeOnline } from "@/components/online"
import { HostStateBadge, NodeStatusLabel, StatusDot } from "@/components/status"
import { hostTone, nodeHasIssue, nodeTone } from "@/lib/node-state"
import { TrafficBar } from "@/components/traffic"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { post } from "@/lib/api"
import { countryFlag, formatDuration, parseTime, useNow } from "@/lib/format"
import { useI18n, type TKey } from "@/lib/i18n"
import type { HostView, NodeView, ProbeProvider, StatusResponse } from "@/lib/types"
import { cn } from "@/lib/utils"

type ColumnId = "node" | "online" | "traffic" | "since" | "hosts" | "address" | "exclude"
type SortId = "node" | "status" | "online" | "traffic" | "since" | "hosts"
type Sort = { id: SortId; desc: boolean }
type ViewMode = "table" | "grid"
type StatusFilter = "all" | "up" | "down" | "issues" | "off"

const columns: { id: ColumnId; label: TKey; icon: ComponentType<{ className?: string }>; sort?: SortId; hideable: boolean }[] = [
  { id: "node", label: "nodes.name", icon: ServerIcon, sort: "node", hideable: false },
  { id: "online", label: "online.column", icon: UsersIcon, sort: "online", hideable: true },
  { id: "traffic", label: "traffic.column", icon: GaugeIcon, sort: "traffic", hideable: true },
  { id: "since", label: "nodes.since", icon: ClockArrowUpIcon, sort: "since", hideable: true },
  { id: "hosts", label: "nodes.hosts", icon: GlobeIcon, sort: "hosts", hideable: true },
  { id: "address", label: "home.address", icon: MapPinIcon, hideable: true },
  { id: "exclude", label: "nodes.exclude", icon: EyeOffIcon, hideable: true },
]

const sortOptions: { id: SortId; label: TKey }[] = [
  { id: "node", label: "nodes.name" },
  { id: "status", label: "home.status" },
  { id: "online", label: "online.column" },
  { id: "traffic", label: "traffic.column" },
  { id: "since", label: "nodes.since" },
  { id: "hosts", label: "nodes.hosts" },
]

function stored<T>(storage: Storage, key: string, fallback: T): T {
  try {
    const raw = storage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function store(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // storage can be unavailable; the choice then lasts for this visit only
  }
}

function usePersisted<T>(key: string, initial: () => T, storage: Storage = localStorage) {
  const [value, setValue] = useState<T>(() => stored(storage, key, initial()))
  const set = useCallback(
    (next: T) => {
      setValue(next)
      store(storage, key, next)
    },
    [key, storage],
  )
  return [value, set] as const
}

const statusRank: Record<string, number> = { red: 0, yellow: 1, green: 2, gray: 3 }

function trafficShare(n: NodeView): number {
  return n.traffic.limitBytes > 0 ? n.traffic.usedBytes / n.traffic.limitBytes : -1
}

function sinceMs(n: NodeView, now: number): number {
  const t = parseTime(n.status === "down" ? n.downSince : n.upSince)
  return t ? now - t.getTime() : -1
}

function compare(a: NodeView, b: NodeView, id: SortId, now: number): number {
  switch (id) {
    case "status":
      return statusRank[nodeTone(a)] - statusRank[nodeTone(b)]
    case "online":
      return (a.online ?? -1) - (b.online ?? -1)
    case "traffic":
      return trafficShare(a) - trafficShare(b) || a.traffic.usedBytes - b.traffic.usedBytes
    case "since":
      return sinceMs(a, now) - sinceMs(b, now)
    case "hosts":
      return a.hosts.length - b.hosts.length
    default:
      return a.name.localeCompare(b.name)
  }
}

/** The soonest moment a host bound to this node will be disabled, if any is at risk. */
function disableAtFor(node: NodeView, hosts: HostView[]): number | undefined {
  let soonest = Infinity
  for (const h of hosts) {
    if (h.state !== "at_risk" || !h.nodes.includes(node.uuid)) continue
    soonest = Math.min(soonest, parseTime(h.disableAt)?.getTime() ?? Infinity)
  }
  return Number.isFinite(soonest) ? soonest : undefined
}

function SinceCell({ node, hosts, now }: { node: NodeView; hosts: HostView[]; now: number }) {
  const { t, lang } = useI18n()
  const down = parseTime(node.downSince)
  const up = parseTime(node.upSince)
  const disableAt = disableAtFor(node, hosts)
  return (
    <div className="grid gap-0.5 whitespace-nowrap tabular-nums">
      {node.status === "down" && down ? (
        <span className="text-red-600 dark:text-red-400">{formatDuration(now - down.getTime(), lang)}</span>
      ) : node.status === "up" && up ? (
        <span>{formatDuration(now - up.getTime(), lang)}</span>
      ) : (
        <span className="text-muted-foreground">—</span>
      )}
      {disableAt != null && (
        <span className="text-xs text-yellow-700 dark:text-yellow-400">
          {disableAt > now ? t("state.disableIn", { time: formatDuration(disableAt - now, lang) }) : t("state.disableSoon")}
        </span>
      )}
    </div>
  )
}

function NodeName({ node }: { node: NodeView }) {
  const { t } = useI18n()
  return (
    <span className="flex min-w-0 items-center gap-2.5 font-medium">
      <StatusDot color={nodeTone(node)} pulse={node.status === "down"} />
      <span aria-hidden="true" className="text-base leading-none">
        {countryFlag(node.countryCode)}
      </span>
      <span className="truncate">{node.name}</span>
      {node.excluded && <span className="shrink-0 text-xs font-normal text-muted-foreground">{t("home.excluded")}</span>}
    </span>
  )
}

function useExclude() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ uuid, excluded }: { uuid: string; excluded: boolean }) => post(`/nodes/${uuid}/exclude`, { excluded }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["status"] })
      qc.invalidateQueries({ queryKey: ["settings"] })
    },
    onError: (e: Error) => toast.error(e.message),
  })
}

export function NodesTable({ data, loading }: { data?: StatusResponse; loading?: boolean }) {
  const { t } = useI18n()
  const now = useNow()
  const exclude = useExclude()
  const [filter, setFilter] = useState("")
  // The open node lives in the URL so the command palette and links can open it.
  const [params, setParams] = useSearchParams()
  const openId = params.get("node")
  const setOpenId = (id: string | null) => setParams(id ? { node: id } : {}, { replace: !id })
  const [statusFilter, setStatusFilter] = usePersisted<StatusFilter>("rnm-statusFilter", () => "all")
  const [viewMode, setViewMode] = usePersisted<ViewMode>("rnm-viewMode", () => (window.innerWidth < 1024 ? "grid" : "table"))
  // On a phone the admin usually arrives from an alert, so trouble sorts first there.
  const [sort, setSort] = usePersisted<Sort>(
    "rnm-sort",
    () => (window.innerWidth < 1024 ? { id: "status", desc: false } : { id: "node", desc: false }),
    sessionStorage,
  )
  const [hidden, setHidden] = usePersisted<ColumnId[]>("rnm-hiddenCols", () => ["address"])

  const nodes = useMemo(() => data?.snapshot.nodes ?? [], [data])
  const hosts = useMemo(() => data?.snapshot.hosts ?? [], [data])
  const threshold = data?.checker.traffic ? data.checker.trafficPercent : undefined

  const counts = useMemo(
    () => ({
      up: nodes.filter((n) => n.status === "up").length,
      down: nodes.filter((n) => n.status === "down").length,
      issues: nodes.filter(nodeHasIssue).length,
      off: nodes.filter((n) => n.status !== "up" && n.status !== "down").length,
    }),
    [nodes],
  )

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const list = nodes.filter((n) => {
      if (statusFilter === "up" && n.status !== "up") return false
      if (statusFilter === "down" && n.status !== "down") return false
      if (statusFilter === "issues" && !nodeHasIssue(n)) return false
      if (statusFilter === "off" && (n.status === "up" || n.status === "down")) return false
      if (!q) return true
      return (
        n.name.toLowerCase().includes(q) ||
        n.address.toLowerCase().includes(q) ||
        n.countryCode.toLowerCase() === q ||
        t(`node.${n.status || "unknown"}` as TKey).toLowerCase().includes(q)
      )
    })
    const dir = sort.desc ? -1 : 1
    return list.sort((a, b) => dir * compare(a, b, sort.id, now) || a.name.localeCompare(b.name))
    // `now` only matters when sorting by time; re-sorting every second would make rows jump.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, filter, statusFilter, sort, t, sort.id === "since" ? Math.floor(now / 60_000) : 0])

  const visible = columns.filter((c) => !hidden.includes(c.id))
  const toggleSort = (id: SortId) => setSort({ id, desc: sort.id === id ? !sort.desc : id !== "node" && id !== "status" })
  const openNode = nodes.find((n) => n.uuid === openId) ?? null

  const summary = data ? t("home.summary", { up: data.snapshot.stats.nodesUp, total: data.snapshot.stats.nodesTotal }) : ""

  const cell = (n: NodeView, id: ColumnId) => {
    switch (id) {
      case "node":
        return <NodeName node={n} />
      case "online":
        return <NodeOnline node={n} now={now} className="max-w-48" />
      case "traffic":
        return <TrafficBar traffic={n.traffic} threshold={threshold} dimmed={n.excluded} className="max-w-56" />
      case "since":
        return <SinceCell node={n} hosts={hosts} now={now} />
      case "hosts":
        return <span className="tabular-nums">{n.hosts.length}</span>
      case "address":
        return <span className="font-mono text-xs text-muted-foreground">{n.address}</span>
      case "exclude":
        return (
          <Switch
            className="relative z-10"
            aria-label={t("nodes.exclude")}
            checked={n.excluded}
            disabled={exclude.isPending}
            onCheckedChange={(v) => exclude.mutate({ uuid: n.uuid, excluded: v })}
          />
        )
    }
  }

  const empty = (
    <div className="grid h-37 place-items-center text-center text-sm text-muted-foreground">
      {loading ? (
        <LoaderCircleIcon className="size-10 animate-spin opacity-60" />
      ) : nodes.length === 0 ? (
        t("nodes.empty")
      ) : (
        t("home.noMatch")
      )}
    </div>
  )

  return (
    <Card className="w-full px-3 py-5 sm:px-6 sm:py-6">
      <CardHeader className="mb-3 p-0 sm:mb-4">
        <div className="grid w-full items-end gap-x-5 gap-y-3 md:flex">
          <div className="min-w-0 px-2 sm:px-1">
            <div className="mb-2 flex items-center gap-1.5">
              <CardTitle>{t("home.title")}</CardTitle>
              <CheckIndicator status={data} className="-my-1.5" />
            </div>
            <CardDescription className="tabular-nums">{summary || " "}</CardDescription>
          </div>
          <div className="ms-auto flex w-full gap-2 md:w-80">
            <div className="relative flex-1">
              <Input
                placeholder={t("home.filter")}
                aria-label={t("home.filter")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="ps-4 pe-10"
              />
              {filter && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("home.clear")}
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  onClick={() => setFilter("")}
                >
                  <XIcon />
                </Button>
              )}
            </div>
            <ViewMenu
              viewMode={viewMode}
              setViewMode={setViewMode}
              statusFilter={statusFilter}
              setStatusFilter={setStatusFilter}
              counts={counts}
              sort={sort}
              toggleSort={toggleSort}
              hidden={hidden}
              setHidden={setHidden}
            />
          </div>
        </div>
      </CardHeader>

      {viewMode === "table" ? (
        <div className="relative max-w-full overflow-auto rounded-md border">
          <table className="size-full text-sm">
            <TableHeader className="sticky top-0 z-20 border-b-2">
              <tr>
                {visible.map((c) => (
                  <TableHead key={c.id} className={cn("px-1.5", c.id === "exclude" && "w-0")}>
                    {c.sort ? (
                      <Button
                        variant="ghost"
                        className={cn("h-9 px-3 duration-75", sort.id === c.sort && "bg-accent/70 text-accent-foreground/90")}
                        onClick={() => toggleSort(c.sort!)}
                      >
                        <c.icon className="size-4" />
                        {t(c.label)}
                        <ArrowUpDownIcon className="size-4 opacity-70" />
                      </Button>
                    ) : (
                      <span className="flex h-9 items-center gap-2 px-3 font-medium">
                        <c.icon className="size-4" />
                        {t(c.label)}
                      </span>
                    )}
                  </TableHead>
                ))}
              </tr>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={visible.length} className="p-0">
                    {empty}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((n) => (
                  <TableRow
                    key={n.uuid}
                    className={cn("cursor-pointer", n.status !== "up" && n.status !== "down" && "text-muted-foreground [&_[role=meter]]:opacity-50")}
                    onClick={(e) => {
                      // Controls inside the row (the exclude switch) keep their own click.
                      if ((e.target as HTMLElement).closest("[role=switch]")) return
                      setOpenId(n.uuid)
                    }}
                  >
                    {visible.map((c) => (
                      <TableCell key={c.id} className={cn("h-14 py-0 ps-4.5", c.id === "node" && "max-w-72")}>
                        {c.id === "node" ? (
                          <button
                            type="button"
                            aria-label={t("home.openNode", { name: n.name })}
                            className="-mx-1.5 flex max-w-full rounded-sm px-1.5 py-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {cell(n, c.id)}
                          </button>
                        ) : (
                          cell(n, c.id)
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </table>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-md border">{empty}</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((n) => (
            <NodeCard key={n.uuid} node={n} visible={visible} cell={cell} onOpen={() => setOpenId(n.uuid)} />
          ))}
        </div>
      )}

      {data && <RulesLine data={data} />}
      <NodeSheet
        node={openNode}
        hosts={hosts}
        threshold={threshold}
        now={now}
        probeProviders={data?.checker.probes ?? []}
        onClose={() => setOpenId(null)}
      />
    </Card>
  )
}

function RulesLine({ data }: { data: StatusResponse }) {
  const { t } = useI18n()
  const c = data.checker
  const rules =
    t("dash.rules", { down: c.downMinutes, recovery: c.recoveryMinutes, policy: t(`checker.policyShort.${c.policy}`) }) +
    (c.traffic ? t("dash.rulesTraffic", { percent: c.trafficPercent }) : "") +
    (c.blockHosts ? t("dash.rulesBlockHosts", { minutes: c.blockMinutes }) : c.block ? t("dash.rulesBlock") : "")
  return (
    <p className="mt-4 px-2 text-xs text-pretty text-muted-foreground sm:px-1">
      <span className="font-medium text-foreground/80">{t("home.rules")}:</span> {rules}
    </p>
  )
}

function NodeCard({
  node,
  visible,
  cell,
  onOpen,
}: {
  node: NodeView
  visible: (typeof columns)[number][]
  cell: (n: NodeView, id: ColumnId) => ReactNode
  onOpen: () => void
}) {
  const { t } = useI18n()
  const exclude = visible.some((c) => c.id === "exclude")
  return (
    <Card
      className={cn(
        "relative w-full bg-transparent transition-shadow duration-200 hover:shadow-md",
        node.status !== "up" && node.status !== "down" && "text-muted-foreground [&_[role=meter]]:opacity-50",
      )}
    >
      <div className="flex min-h-12 items-center gap-2 border-b border-border/60 bg-muted/30 ps-4 pe-3">
        <h3 className="min-w-0 flex-1 text-[.95em] font-semibold text-primary/90">
          <NodeName node={node} />
        </h3>
        {exclude && cell(node, "exclude")}
      </div>
      <div
        className="grid gap-2.5 px-5 pt-3.5 pb-4 text-sm"
        style={{ gridTemplateColumns: "1rem minmax(5rem, max-content) minmax(0, 1fr)" }}
      >
        {visible
          .filter((c) => c.id !== "node" && c.id !== "exclude")
          .map((c) => (
            <Fragment key={c.id}>
              <span className="flex items-center text-muted-foreground">
                <c.icon className="size-4" />
              </span>
              <span className="flex items-center pe-3 text-muted-foreground">{t(c.label)}:</span>
              <span className="flex min-w-0 items-center">{cell(node, c.id)}</span>
            </Fragment>
          ))}
      </div>
      <button
        type="button"
        aria-label={t("home.openNode", { name: node.name })}
        className="absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onOpen}
      />
    </Card>
  )
}

function ViewMenu({
  viewMode,
  setViewMode,
  statusFilter,
  setStatusFilter,
  counts,
  sort,
  toggleSort,
  hidden,
  setHidden,
}: {
  viewMode: ViewMode
  setViewMode: (v: ViewMode) => void
  statusFilter: StatusFilter
  setStatusFilter: (v: StatusFilter) => void
  counts: { up: number; down: number; issues: number; off: number }
  sort: Sort
  toggleSort: (id: SortId) => void
  hidden: ColumnId[]
  setHidden: (v: ColumnId[]) => void
}) {
  const { t } = useI18n()
  const keep = (e: Event) => e.preventDefault()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label={t("home.view")} variant="outline" size="icon" className={cn(statusFilter !== "all" && "text-foreground")}>
          <Settings2Icon className="size-4 opacity-80" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 min-w-48 overflow-y-auto md:max-h-none">
        <div className="grid grid-cols-1 divide-y md:grid-cols-4 md:divide-x md:divide-y-0">
          <div>
            <DropdownMenuLabel className="flex items-center gap-2 px-3.5 pt-2">
              <LayoutGridIcon className="size-4" />
              {t("home.layout")}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup className="px-1 pb-1" value={viewMode} onValueChange={(v) => setViewMode(v as ViewMode)}>
              <DropdownMenuRadioItem value="table" onSelect={keep}>
                <LayoutListIcon />
                {t("home.table")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="grid" onSelect={keep}>
                <LayoutGridIcon />
                {t("home.grid")}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </div>
          <div>
            <DropdownMenuLabel className="flex items-center gap-2 px-3.5 pt-2">
              <FilterIcon className="size-4" />
              {t("home.status")}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              className="px-1 pb-1"
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as StatusFilter)}
            >
              <DropdownMenuRadioItem value="all" onSelect={keep}>
                {t("home.statusAll")}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="up" onSelect={keep}>
                {t("home.statusUp", { count: counts.up })}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="down" onSelect={keep}>
                {t("home.statusDown", { count: counts.down })}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="issues" onSelect={keep}>
                {t("home.statusIssues", { count: counts.issues })}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="off" onSelect={keep}>
                {t("home.statusOff", { count: counts.off })}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </div>
          <div>
            <DropdownMenuLabel className="flex items-center gap-2 px-3.5 pt-2">
              <ArrowUpDownIcon className="size-4" />
              {t("home.sortBy")}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-1 pb-1">
              {sortOptions.map((o) => (
                <DropdownMenuItem
                  key={o.id}
                  onSelect={(e) => {
                    e.preventDefault()
                    toggleSort(o.id)
                  }}
                >
                  {sort.id === o.id ? (
                    sort.desc ? (
                      <ArrowUpIcon />
                    ) : (
                      <ArrowDownIcon />
                    )
                  ) : (
                    <span className="w-4" />
                  )}
                  {t(o.label)}
                </DropdownMenuItem>
              ))}
            </div>
          </div>
          <div>
            <DropdownMenuLabel className="flex items-center gap-2 px-3.5 pt-2">
              <EyeIcon className="size-4" />
              {t("home.fields")}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <div className="px-1.5 pb-1">
              {columns
                .filter((c) => c.hideable)
                .map((c) => (
                  <DropdownMenuCheckboxItem
                    key={c.id}
                    onSelect={keep}
                    checked={!hidden.includes(c.id)}
                    onCheckedChange={(v) => setHidden(v ? hidden.filter((h) => h !== c.id) : [...hidden, c.id])}
                  >
                    {t(c.label)}
                  </DropdownMenuCheckboxItem>
                ))}
            </div>
          </div>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function NodeSheet({
  node,
  hosts,
  threshold,
  now,
  probeProviders,
  onClose,
}: {
  node: NodeView | null
  hosts: HostView[]
  threshold?: number
  now: number
  probeProviders: ProbeProvider[]
  onClose: () => void
}) {
  const { t } = useI18n()
  const exclude = useExclude()
  // Keep the last node while the sheet animates out.
  const [last, setLast] = useState<NodeView | null>(node)
  if (node && node !== last) setLast(node)
  const n = node ?? last
  const bound = n ? hosts.filter((h) => h.nodes.includes(n.uuid)) : []

  return (
    <Sheet open={!!node} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="gap-0 data-[side=right]:w-140 data-[side=right]:max-w-full data-[side=right]:sm:max-w-full">
        {n && (
          <>
            <SheetHeader className="border-b p-4 pb-3 sm:p-6 sm:pb-4">
              <SheetTitle className="flex items-center gap-2.5 pe-8 text-xl">
                <span aria-hidden="true" className="leading-none">
                  {countryFlag(n.countryCode)}
                </span>
                <span className="truncate">{n.name}</span>
              </SheetTitle>
              <SheetDescription asChild>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <NodeStatusLabel node={n} className="text-foreground" />
                  <Separator orientation="vertical" className="h-4! bg-primary/30" />
                  <span className="font-mono text-xs">{n.address}</span>
                </div>
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-5 overflow-auto p-4 sm:p-6">
              <dl className="grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] items-center gap-x-4 gap-y-3.5 text-sm">
                <dt className="text-muted-foreground">{t("nodes.since")}</dt>
                <dd>
                  <SinceCell node={n} hosts={hosts} now={now} />
                </dd>
                <dt className="text-muted-foreground">{t("online.column")}</dt>
                <dd>
                  <NodeOnline node={n} now={now} detailed />
                </dd>
                <dt className="text-muted-foreground">{t("traffic.column")}</dt>
                <dd>
                  <TrafficBar traffic={n.traffic} threshold={threshold} dimmed={n.excluded} detailed />
                </dd>
                {n.status !== "up" && n.lastMessage && (
                  <>
                    <dt className="text-muted-foreground">{t("nodes.message")}</dt>
                    <dd className="text-xs break-words text-muted-foreground">{n.lastMessage}</dd>
                  </>
                )}
              </dl>

              <div className="flex items-start justify-between gap-4 rounded-md border p-4">
                <div className="grid gap-1">
                  <label htmlFor="sheet-exclude" className="text-sm font-medium">
                    {t("nodes.exclude")}
                  </label>
                  <p className="text-xs text-pretty text-muted-foreground">{t("home.excludeHint")}</p>
                </div>
                <Switch
                  id="sheet-exclude"
                  checked={n.excluded}
                  disabled={exclude.isPending}
                  onCheckedChange={(v) => exclude.mutate({ uuid: n.uuid, excluded: v })}
                />
              </div>

              <NodeProbePanel node={n} providers={probeProviders} />

              <div className="grid gap-2.5">
                <h4 className="text-sm font-medium">
                  {t("home.boundHosts")} <span className="text-muted-foreground tabular-nums">{bound.length}</span>
                </h4>
                {bound.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("home.noHosts")}</p>
                ) : (
                  <ul className="divide-y divide-border/60 rounded-md border">
                    {bound.map((h) => (
                      <li key={h.uuid} className="flex items-center gap-3 px-4 py-3 text-sm">
                        <StatusDot color={hostTone(h.state)} />
                        <span className="min-w-0 flex-1 truncate font-medium">{h.remark}</span>
                        <HostStateBadge state={h.state} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
