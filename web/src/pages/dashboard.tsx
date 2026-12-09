import { Link } from "react-router"
import { ChevronRightIcon, FlaskConicalIcon, PauseCircleIcon, PlugZapIcon, TriangleAlertIcon } from "lucide-react"

import { ManagedActions } from "@/components/managed-actions"
import { NodesTable } from "@/components/nodes-table"
import { HostStateBadge, StatusDot } from "@/components/status"
import { hostTone } from "@/lib/node-state"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatRelative, parseTime, useNow } from "@/lib/format"
import { useI18n } from "@/lib/i18n"
import { useStatus } from "@/lib/queries"
import type { ManagedHost, StatusResponse } from "@/lib/types"

export function DashboardPage() {
  const { data, isLoading } = useStatus()

  return (
    <div className="grid grid-cols-1 gap-4">
      {data && <Banners data={data} />}
      {data && (data.snapshot.managed?.length ?? 0) > 0 && <ManagedCard data={data} />}
      <NodesTable data={data} loading={isLoading} />
    </div>
  )
}

function Banners({ data }: { data: StatusResponse }) {
  const { t } = useI18n()
  const { checker, snapshot: snap } = data
  return (
    <>
      {!checker.configured && (
        <Alert className="items-center gap-3 py-3 has-[>svg]:flex [&>svg]:mt-0 max-sm:flex-wrap">
          <PlugZapIcon className="size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <AlertTitle>{t("dash.notConfigured")}</AlertTitle>
            <AlertDescription>{t("dash.notConfiguredDesc")}</AlertDescription>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0 max-sm:w-full">
            <Link to="/settings">
              {t("dash.openSettings")}
              <ChevronRightIcon className="-me-1" />
            </Link>
          </Button>
        </Alert>
      )}
      {checker.configured && snap.panelErrorCode && (
        <Alert variant="destructive" className="items-center gap-3 py-3 has-[>svg]:flex [&>svg]:mt-0">
          <TriangleAlertIcon className="size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <AlertTitle>{t("dash.panelError")}</AlertTitle>
            <AlertDescription className="break-all">{snap.panelError}</AlertDescription>
          </div>
        </Alert>
      )}
      {checker.dryRun && (
        <Alert variant="warning" className="items-center gap-3 py-3 has-[>svg]:flex [&>svg]:mt-0">
          <FlaskConicalIcon className="size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <AlertTitle>{t("dash.dryRun")}</AlertTitle>
            <AlertDescription>{t(checker.telegram ? "dash.dryRunDesc" : "dash.dryRunDescNoTg")}</AlertDescription>
          </div>
        </Alert>
      )}
      {checker.configured && !checker.enabled && (
        <Alert className="items-center gap-3 py-3 has-[>svg]:flex [&>svg]:mt-0">
          <PauseCircleIcon className="size-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <AlertTitle>{t("dash.automationOff")}</AlertTitle>
            <AlertDescription>{t("dash.automationOffDesc")}</AlertDescription>
          </div>
        </Alert>
      )}
    </>
  )
}

const reasonKey = (m: ManagedHost) =>
  m.reason === "traffic" ? "reason.traffic" : m.reason === "blocked" ? "reason.blocked" : "reason.down"

function ManagedCard({ data }: { data: StatusResponse }) {
  const { t, lang } = useI18n()
  const now = useNow(15_000)
  const managed = data.snapshot.managed ?? []
  const nodeName = new Map((data.snapshot.nodes ?? []).map((n) => [n.uuid, n.name]))

  return (
    <Card className="w-full px-3 py-5 sm:px-6 sm:py-6">
      <CardHeader className="mb-3 p-0 px-2 sm:mb-4 sm:px-1">
        <CardTitle className="mb-0.5 flex items-center gap-2.5">
          {t("dash.managedTitle")}
          <span className="text-muted-foreground tabular-nums">{managed.length}</span>
        </CardTitle>
        <CardDescription>{t("home.managedDesc")}</CardDescription>
      </CardHeader>
      <div className="relative max-w-full overflow-auto rounded-md border">
        <table className="w-full text-sm">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="ps-4 sm:ps-6">{t("managed.host")}</TableHead>
              <TableHead className="hidden md:table-cell">{t("managed.nodes")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("managed.since")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("managed.state")}</TableHead>
              <TableHead className="hidden lg:table-cell">{t("managed.templates")}</TableHead>
              <TableHead className="text-end">
                <span className="sr-only">{t("managed.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {managed.map((m) => {
              const since = parseTime(m.disabledAt)
              const state = m.state === "disabled" ? "managed" : m.state
              return (
                <TableRow key={m.uuid}>
                  <TableCell className="w-full max-w-0 py-3 ps-4 sm:ps-6 md:w-auto md:max-w-none">
                    <div className="flex items-center gap-2.5">
                      <StatusDot color={hostTone(state)} />
                      <div className="min-w-0">
                        <div className="line-clamp-2 font-medium break-words md:truncate" title={m.remark}>{m.remark}</div>
                        <div className="text-xs text-muted-foreground">
                          {t(reasonKey(m))}
                          <span className="sm:hidden">{since && ` · ${formatRelative(since, now, lang)}`}</span>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden py-3 text-muted-foreground md:table-cell">
                    {m.nodes.map((id) => nodeName.get(id) ?? id.slice(0, 8)).join(", ")}
                  </TableCell>
                  <TableCell className="hidden py-3 whitespace-nowrap text-muted-foreground tabular-nums sm:table-cell">
                    {since ? formatRelative(since, now, lang) : "—"}
                  </TableCell>
                  <TableCell className="hidden py-3 sm:table-cell">
                    <HostStateBadge state={state} />
                  </TableCell>
                  <TableCell className="hidden py-3 lg:table-cell">
                    {m.mihomo && m.mihomo.length > 0 ? (
                      <Badge variant="muted">{t("managed.templatesCount", { count: m.mihomo.length })}</Badge>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="py-3 ps-2 pe-3 sm:pe-4">
                    <ManagedActions host={m} />
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </table>
      </div>
    </Card>
  )
}
