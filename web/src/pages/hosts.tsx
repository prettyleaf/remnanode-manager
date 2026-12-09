import { useMemo, useState } from "react"
import { Link, useSearchParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { EyeOffIcon, FileCode2Icon, LoaderCircleIcon, XIcon } from "lucide-react"

import { PageHeader } from "@/components/app-shell"
import { HostStateBadge, StatusDot } from "@/components/status"
import { hostTone, nodeTone } from "@/lib/node-state"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, post } from "@/lib/api"
import { formatDuration, parseTime, useNow } from "@/lib/format"
import { useI18n, type TKey } from "@/lib/i18n"
import { useStatus } from "@/lib/queries"
import type { HostState, HostView, TemplateRef } from "@/lib/types"
import { cn } from "@/lib/utils"

const states: HostState[] = ["ok", "at_risk", "managed", "dry_run", "overridden", "disabled", "excluded", "unbound"]

export function HostsPage() {
  const { t, lang } = useI18n()
  const { data, isLoading } = useStatus()
  const qc = useQueryClient()
  const now = useNow()
  const [params] = useSearchParams()
  const [search, setSearch] = useState(() => params.get("q") ?? "")
  const [state, setState] = useState<string>("all")
  const [refsFor, setRefsFor] = useState<HostView | null>(null)

  // The command palette links here with ?q=<host>; follow it when it changes.
  const q0 = params.get("q")
  const [lastQ, setLastQ] = useState(q0)
  if (q0 !== lastQ) {
    setLastQ(q0)
    if (q0 != null) setSearch(q0)
  }

  const nodes = data?.snapshot.nodes ?? []
  const nodeById = new Map(nodes.map((n) => [n.uuid, n]))
  const all = data?.snapshot.hosts ?? []
  const hosts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.snapshot.hosts ?? []).filter(
      (h) =>
        (state === "all" || h.state === state) &&
        (!q || h.remark.toLowerCase().includes(q) || h.address.toLowerCase().includes(q) || h.tags.some((tag) => tag.toLowerCase().includes(q))),
    )
  }, [data, search, state])

  const exclude = useMutation({
    mutationFn: ({ uuid, excluded }: { uuid: string; excluded: boolean }) => post(`/hosts/${uuid}/exclude`, { excluded }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["status"] })
      qc.invalidateQueries({ queryKey: ["settings"] })
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <Card className="w-full px-3 py-5 sm:px-6 sm:py-6">
      <PageHeader
        title={t("hosts.title")}
        description={t("hosts.desc")}
        actions={
          <>
            <div className="relative min-w-0 flex-1 md:w-64 md:flex-none">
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
            <Select value={state} onValueChange={setState}>
              <SelectTrigger className="w-full sm:w-52" aria-label={t("hosts.filterState")}>
                <SelectValue placeholder={t("hosts.filterState")} />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">{t("common.all")}</SelectItem>
                {states.map((s) => (
                  <SelectItem key={s} value={s}>
                    <StatusDot color={hostTone(s)} />
                    {t(`state.${s}` as TKey)}
                    <span className="ms-auto ps-3 text-muted-foreground tabular-nums">{all.filter((h) => h.state === s).length}</span>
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
              <TableHead className="ps-6">{t("hosts.remark")}</TableHead>
              <TableHead className="hidden lg:table-cell">{t("hosts.address")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("hosts.nodes")}</TableHead>
              <TableHead>{t("hosts.state")}</TableHead>
              <TableHead className="w-0 text-center">{t("hosts.exclude")}</TableHead>
              <TableHead className="w-0 pe-4">
                <span className="sr-only">{t("hosts.refs")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {hosts.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="h-37 text-center text-muted-foreground">
                  {isLoading ? <LoaderCircleIcon className="mx-auto size-10 animate-spin opacity-60" /> : t("hosts.empty")}
                </TableCell>
              </TableRow>
            )}
            {hosts.map((h) => {
              const disableAt = parseTime(h.disableAt)
              return (
                <TableRow key={h.uuid} className={cn((h.state === "disabled" || h.state === "excluded") && "text-muted-foreground")}>
                  <TableCell className="py-3 ps-6">
                    <div className="flex items-center gap-2.5">
                      <StatusDot color={hostTone(h.state)} pulse={h.state === "at_risk"} />
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span className="font-medium text-foreground">{h.remark}</span>
                        {h.isHidden && (
                          <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
                            <EyeOffIcon />
                            {t("common.hidden")}
                          </Badge>
                        )}
                        {h.tags.map((tag) => (
                          <Badge key={tag} variant="muted" className="font-mono text-[10px] font-medium">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden py-3 font-mono text-xs text-muted-foreground lg:table-cell">
                    {h.address}:{h.port}
                  </TableCell>
                  <TableCell className="hidden py-3 md:table-cell">
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {h.nodes.length === 0 && <span className="text-muted-foreground">—</span>}
                      {h.nodes.map((id) => {
                        const n = nodeById.get(id)
                        return (
                          <Link
                            key={id}
                            to={`/?node=${id}`}
                            className="inline-flex items-center gap-1.5 rounded-sm whitespace-nowrap underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {n ? <StatusDot color={nodeTone(n)} className="size-1.5" /> : null}
                            {n?.name ?? id.slice(0, 8)}
                          </Link>
                        )
                      })}
                    </div>
                  </TableCell>
                  <TableCell className="py-3">
                    <div className="flex flex-col items-start gap-1">
                      <HostStateBadge state={h.state} />
                      {(h.reason === "traffic" || h.reason === "blocked") && (
                        <span className="text-xs text-muted-foreground">{t(h.reason === "traffic" ? "reason.traffic" : "reason.blocked")}</span>
                      )}
                      {h.state === "at_risk" && disableAt && (
                        <span className="text-xs whitespace-nowrap text-yellow-700 tabular-nums dark:text-yellow-400">
                          {disableAt.getTime() > now
                            ? t("state.disableIn", { time: formatDuration(disableAt.getTime() - now, lang) })
                            : t("state.disableSoon")}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="py-3 text-center">
                    <Switch
                      aria-label={t("hosts.exclude")}
                      checked={h.excluded}
                      disabled={exclude.isPending}
                      onCheckedChange={(v) => exclude.mutate({ uuid: h.uuid, excluded: v })}
                    />
                  </TableCell>
                  <TableCell className="py-3 pe-4 text-end">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={t("hosts.refs")} onClick={() => setRefsFor(h)}>
                          <FileCode2Icon />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{t("hosts.refs")}</TooltipContent>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </table>
      </div>
      <ReferencesDialog host={refsFor} onClose={() => setRefsFor(null)} />
    </Card>
  )
}

function ReferencesDialog({ host, onClose }: { host: HostView | null; onClose: () => void }) {
  const { t } = useI18n()
  const { data, isLoading, error } = useQuery({
    queryKey: ["refs", host?.uuid],
    queryFn: () => api<{ templates: TemplateRef[] }>(`/hosts/${host!.uuid}/references`),
    enabled: !!host,
  })

  return (
    <Dialog open={!!host} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("hosts.refsTitle", { host: host?.remark ?? "" })}</DialogTitle>
          <DialogDescription>{t("hosts.refsDesc")}</DialogDescription>
        </DialogHeader>
        {isLoading && <LoaderCircleIcon className="mx-auto size-6 animate-spin text-muted-foreground" />}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && data.templates.length === 0 && <p className="text-sm text-muted-foreground">{t("hosts.refsEmpty")}</p>}
        <div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
          {data?.templates.map((tpl) => (
            <div key={tpl.uuid} className="rounded-md border p-3 text-sm">
              <div className="mb-2 flex items-center gap-2">
                <span className="font-medium">{tpl.name}</span>
                <Badge variant="muted">{tpl.type}</Badge>
              </div>
              {tpl.error && <p className="text-destructive">{tpl.error}</p>}
              {!!tpl.groups?.length && (
                <div className="mb-1">
                  <span className="text-muted-foreground">{t("hosts.groups")}: </span>
                  {tpl.groups.join(", ")}
                </div>
              )}
              {!!tpl.rules?.length && (
                <div>
                  <span className="text-muted-foreground">{t("hosts.rules")}:</span>
                  <ul className="mt-1 space-y-0.5 font-mono text-xs">
                    {tpl.rules.map((r) => (
                      <li key={r} className="break-all">
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
