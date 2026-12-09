import { useMemo, useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  BellIcon,
  BellOffIcon,
  ChartNoAxesColumnIcon,
  CheckCircle2Icon,
  FileCode2Icon,
  GaugeIcon,
  LoaderCircleIcon,
  PlugIcon,
  PlusIcon,
  RotateCcwIcon,
  SendIcon,
  ShieldAlertIcon,
  Trash2Icon,
  UserCogIcon,
  XCircleIcon,
} from "lucide-react"

import { NodeOnline } from "@/components/online"
import { TrafficBar } from "@/components/traffic"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { api, put, post } from "@/lib/api"
import { useNow } from "@/lib/format"
import { useI18n, type TKey } from "@/lib/i18n"
import { useAuthState, useSettings, useStatus } from "@/lib/queries"
import type { BschekAccount, BschekUnit, LatencyLabAccount, PanelInfo, Settings, SettingsResponse, SubscriptionTemplate } from "@/lib/types"
import { cn } from "@/lib/utils"

const placeholders: Record<string, string[]> = {
  node_down: ["node", "node_address", "message", "hosts_count", "down_minutes"],
  node_up: ["node", "node_address", "downtime"],
  node_probe: ["provider", "node", "target", "verdict", "note"],
  hosts_disabled: ["hosts", "count", "down_minutes", "dry_run"],
  traffic_limit: ["hosts", "count", "percent", "dry_run"],
  node_blocked: ["node", "node_address", "online", "usual", "hosts_count", "disable_minutes", "action"],
  node_unblocked: ["node", "node_address", "online", "usual", "duration"],
  hosts_blocked: ["hosts", "count", "disable_minutes", "dry_run"],
  hosts_enabled: ["hosts", "count", "dry_run"],
  mihomo_updated: ["template", "action", "host"],
  panel_unreachable: ["error"],
  panel_restored: ["version"],
  guard_triggered: ["down_nodes", "total_nodes", "percent"],
  block_guard: ["drop_nodes", "total_nodes"],
  error: ["error"],
}

const sections: { tab: string; label: TKey; icon: typeof PlugIcon }[] = [
  { tab: "panel", label: "settings.tab.panel", icon: PlugIcon },
  { tab: "checker", label: "settings.tab.checker", icon: ChartNoAxesColumnIcon },
  { tab: "traffic", label: "settings.tab.traffic", icon: GaugeIcon },
  { tab: "block", label: "settings.tab.block", icon: ShieldAlertIcon },
  { tab: "mihomo", label: "settings.tab.mihomo", icon: FileCode2Icon },
  { tab: "telegram", label: "settings.tab.telegram", icon: BellIcon },
  { tab: "account", label: "settings.tab.account", icon: UserCogIcon },
]

// A settings section, Beszel style: a heading and a muted line, a rule, then the form.
function Section({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("[&+section]:mt-12", className)}>{children}</section>
}
function SectionHeader({ children }: { children: ReactNode }) {
  return <div>{children}</div>
}
function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 text-xl font-medium">{children}</h3>
}
function SectionDescription({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("max-w-3xl text-sm leading-relaxed text-pretty text-muted-foreground", className)}>{children}</p>
}
function SectionContent({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      <Separator className="my-4" />
      <div className={className}>{children}</div>
    </>
  )
}

function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

function SwitchRow({ label, hint, checked, onChange, id }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="grid gap-1">
        <Label htmlFor={id}>{label}</Label>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  )
}

function NumberInput({ value, onChange, min, max, id }: { value: number; onChange: (v: number) => void; min: number; max: number; id: string }) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={Number.isFinite(value) ? value : ""}
      onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
      className="max-w-40"
    />
  )
}

type Draft = Settings & { headerRows: [string, string][]; chatIdsText: string }

function toDraft(s: Settings): Draft {
  return {
    ...structuredClone(s),
    panel: { ...s.panel, token: "" },
    telegram: { ...structuredClone(s.telegram), botToken: "" },
    latencyLab: { ...s.latencyLab, apiKey: "" },
    bschek: { ...s.bschek, apiKey: "", units: [...(s.bschek.units ?? [])] },
    headerRows: Object.entries(s.panel.headers ?? {}),
    chatIdsText: (s.telegram.chatIds ?? []).join(", "),
  }
}

function fromDraft(d: Draft): Settings {
  const { headerRows, chatIdsText, ...rest } = d
  return {
    ...rest,
    panel: { ...rest.panel, headers: Object.fromEntries(headerRows.filter(([k]) => k.trim() !== "")) },
    telegram: {
      ...rest.telegram,
      chatIds: chatIdsText
        .split(/[\s,;]+/)
        .map((v) => v.trim())
        .filter(Boolean),
    },
  }
}

export function SettingsPage() {
  const { t } = useI18n()
  const { data, dataUpdatedAt } = useSettings()
  const [params, setParams] = useSearchParams()
  const raw = params.get("tab") ?? "panel"
  const tab = sections.some((s) => s.tab === raw) ? raw : "panel"
  const setTab = (v: string) => setParams(v === "panel" ? {} : { tab: v }, { replace: true })

  return (
    <Card className="min-h-96 px-4 pt-5 pb-8 sm:px-7 sm:pt-6">
      <CardHeader className="p-0">
        <CardTitle className="mb-1">{t("settings.title")}</CardTitle>
        <CardDescription>{t("settings.desc")}</CardDescription>
      </CardHeader>
      <Separator className="my-5 hidden md:block" />
      <div className="flex flex-col gap-3.5 md:flex-row md:gap-5 lg:gap-12">
        <aside className="min-w-40 md:max-w-52">
          <div className="md:hidden">
            <Select value={tab} onValueChange={setTab}>
              <SelectTrigger className="my-3.5 w-full" aria-label={t("settings.section")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sections.map((s) => (
                  <SelectItem key={s.tab} value={s.tab}>
                    <s.icon />
                    {t(s.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Separator />
          </div>
          <nav aria-label={t("settings.section")} className="sticky top-6 hidden gap-1 md:grid">
            {sections.map((s) => (
              <button
                key={s.tab}
                type="button"
                aria-current={tab === s.tab ? "page" : undefined}
                onClick={() => setTab(s.tab)}
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  "justify-start gap-3 truncate duration-75 active:scale-100",
                  tab === s.tab ? "bg-muted hover:bg-accent/70" : "hover:bg-accent/50",
                )}
              >
                <s.icon className="shrink-0" />
                <span className="truncate">{t(s.label)}</span>
              </button>
            ))}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">
          {tab === "account" ? (
            <AccountCard />
          ) : !data ? (
            <div className="grid gap-4">
              <Skeleton className="h-7 w-48" />
              <Skeleton className="h-4 w-full max-w-xl" />
              <Skeleton className="mt-4 h-64" />
            </div>
          ) : (
            // Remount on fresh data so the draft starts from the saved state.
            <SettingsForm key={dataUpdatedAt} data={data} tab={tab} />
          )}
        </div>
      </div>
    </Card>
  )
}

function SettingsForm({ data, tab }: { data: SettingsResponse; tab: string }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [draft, setDraft] = useState<Draft>(() => toDraft(data.settings))
  const baseline = useMemo(() => JSON.stringify(toDraft(data.settings)), [data])
  const dirty = JSON.stringify(draft) !== baseline

  const update = (fn: (d: Draft) => void) =>
    setDraft((prev) => {
      const next = structuredClone(prev)
      fn(next)
      return next
    })

  const save = useMutation({
    mutationFn: () => put<SettingsResponse>("/settings", fromDraft(draft)),
    onSuccess: (res) => {
      qc.setQueryData(["settings"], res)
      qc.invalidateQueries({ queryKey: ["status"] })
      toast.success(t("common.saved"))
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (tab === "account") return null

  return (
    <div className="pb-24">
      {tab === "panel" && (
        <PanelCard draft={draft} update={update} tokenSaved={data.secrets.panelToken} />
      )}
      {tab === "checker" && (
        <CheckerCard draft={draft} update={update} />
      )}
      {tab === "traffic" && (
        <TrafficCard draft={draft} update={update} />
      )}
      {tab === "block" && (
        <>
          <BlockCard draft={draft} update={update} />
          <LatencyLabCard draft={draft} update={update} keySaved={data.secrets.latencyLabKey} />
          <BschekCard draft={draft} update={update} keySaved={data.secrets.bschekKey} />
        </>
      )}
      {tab === "mihomo" && (
        <MihomoCard draft={draft} update={update} types={data.templateTypes} />
      )}
      {tab === "telegram" && (
        <TelegramCard
          draft={draft}
          update={update}
          tokenSaved={data.secrets.botToken}
          dirty={dirty}
          eventTypes={data.eventTypes}
          defaults={data.defaultTemplates}
        />
      )}

      {dirty && (
        <div className="fixed inset-x-0 bottom-4 z-30">
          <div className="container">
            <div className="ms-auto flex max-w-xl items-center justify-between gap-3 rounded-md border bg-card py-2.5 ps-4 pe-2.5 shadow-lg animate-in fade-in-0 slide-in-from-bottom-2 duration-200 motion-reduce:animate-none">
            <span className="text-sm text-muted-foreground">{t("common.unsaved")}</span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setDraft(toDraft(data.settings))}>
                {t("common.discard")}
              </Button>
              <Button onClick={() => save.mutate()} disabled={save.isPending}>
                {save.isPending && <LoaderCircleIcon className="animate-spin" />}
                {save.isPending ? t("common.saving") : t("common.save")}
              </Button>
            </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

type CardProps = { draft: Draft; update: (fn: (d: Draft) => void) => void }

function PanelCard({ draft, update, tokenSaved }: CardProps & { tokenSaved: boolean }) {
  const { t } = useI18n()
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const test = useMutation({
    mutationFn: () => post<PanelInfo>("/settings/test-panel", { panel: fromDraft(draft).panel }),
    onSuccess: (info) =>
      setResult({
        ok: true,
        text:
          t("panel.testOk", { version: info.version, nodes: info.nodes, hosts: info.hosts, templates: info.templates }) +
          (info.templatesError ? ` (${info.templatesError})` : ""),
      }),
    onError: (e: Error) => setResult({ ok: false, text: e.message }),
  })

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("panel.title")}</SectionTitle>
        <SectionDescription>{t("panel.desc")}</SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <Field label={t("panel.url")} htmlFor="panel-url">
          <Input
            id="panel-url"
            placeholder="https://panel.example.com"
            value={draft.panel.url}
            onChange={(e) => update((d) => void (d.panel.url = e.target.value))}
          />
        </Field>
        <Field label={t("panel.token")} hint={t("panel.tokenHint")} htmlFor="panel-token">
          <Input
            id="panel-token"
            type="password"
            autoComplete="off"
            placeholder={tokenSaved ? t("panel.tokenSaved") : "eyJhbGciOi…"}
            value={draft.panel.token ?? ""}
            onChange={(e) => update((d) => void (d.panel.token = e.target.value))}
          />
        </Field>
        <div className="grid gap-2">
          <Label>{t("panel.headers")}</Label>
          {draft.headerRows.map(([k, v], i) => (
            <div key={i} className="flex gap-2">
              <Input
                placeholder={t("panel.headerName")}
                value={k}
                onChange={(e) => update((d) => void (d.headerRows[i][0] = e.target.value))}
                className="max-w-56"
              />
              <Input
                placeholder={t("panel.headerValue")}
                value={v}
                onChange={(e) => update((d) => void (d.headerRows[i][1] = e.target.value))}
              />
              <Button variant="ghost" size="icon" onClick={() => update((d) => void d.headerRows.splice(i, 1))}>
                <Trash2Icon />
              </Button>
            </div>
          ))}
          <div>
            <Button variant="outline" size="sm" onClick={() => update((d) => void d.headerRows.push(["", ""]))}>
              <PlusIcon /> {t("common.add")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("panel.headersHint")}</p>
        </div>
        <SwitchRow
          id="panel-insecure"
          label={t("panel.insecure")}
          hint={t("panel.insecureHint")}
          checked={draft.panel.insecureTls}
          onChange={(v) => update((d) => void (d.panel.insecureTls = v))}
        />
        <Separator />
        <div className="flex flex-col items-start gap-3">
          <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || !draft.panel.url}>
            {test.isPending && <LoaderCircleIcon className="animate-spin" />}
            {t("common.test")}
          </Button>
          {result && (
            <Alert variant={result.ok ? "default" : "destructive"}>
              {result.ok ? <CheckCircle2Icon className="text-emerald-500" /> : <XCircleIcon />}
              <AlertDescription className="break-all">{result.text}</AlertDescription>
            </Alert>
          )}
        </div>
      </SectionContent>
    </Section>
  )
}

function CheckerCard({ draft, update }: CardProps) {
  const { t } = useI18n()
  const c = draft.checker
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("checker.title")}</SectionTitle>
        <SectionDescription>{t("checker.desc")}</SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <SwitchRow
          id="checker-enabled"
          label={t("checker.enabled")}
          hint={t("checker.enabledHint")}
          checked={c.enabled}
          onChange={(v) => update((d) => void (d.checker.enabled = v))}
        />
        <Separator />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("checker.down")} hint={t("checker.downHint")} htmlFor="checker-down">
            <NumberInput id="checker-down" min={1} max={1440} value={c.downMinutes} onChange={(v) => update((d) => void (d.checker.downMinutes = v))} />
          </Field>
          <Field label={t("checker.recovery")} hint={t("checker.recoveryHint")} htmlFor="checker-recovery">
            <NumberInput
              id="checker-recovery"
              min={0}
              max={1440}
              value={c.recoveryMinutes}
              onChange={(v) => update((d) => void (d.checker.recoveryMinutes = v))}
            />
          </Field>
          <Field label={t("checker.interval")} htmlFor="checker-interval">
            <NumberInput
              id="checker-interval"
              min={10}
              max={3600}
              value={c.intervalSeconds}
              onChange={(v) => update((d) => void (d.checker.intervalSeconds = v))}
            />
          </Field>
          <Field label={t("checker.policy")}>
            <Select value={c.policy} onValueChange={(v) => update((d) => void (d.checker.policy = v as "all" | "any"))}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("checker.policy.all")}</SelectItem>
                <SelectItem value="any">{t("checker.policy.any")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
        <Separator />
        <SwitchRow
          id="checker-autoenable"
          label={t("checker.autoEnable")}
          hint={t("checker.autoEnableHint")}
          checked={c.autoEnable}
          onChange={(v) => update((d) => void (d.checker.autoEnable = v))}
        />
        <SwitchRow
          id="checker-disabled-down"
          label={t("checker.disabledAsDown")}
          hint={t("checker.disabledAsDownHint")}
          checked={c.treatDisabledNodeAsDown}
          onChange={(v) => update((d) => void (d.checker.treatDisabledNodeAsDown = v))}
        />
        <SwitchRow
          id="checker-dryrun"
          label={t("checker.dryRun")}
          hint={t("checker.dryRunHint")}
          checked={c.dryRun}
          onChange={(v) => update((d) => void (d.checker.dryRun = v))}
        />
        <Separator />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("checker.guard")} hint={t("checker.guardHint")} htmlFor="checker-guard">
            <NumberInput
              id="checker-guard"
              min={0}
              max={100}
              value={c.massDownGuardPercent}
              onChange={(v) => update((d) => void (d.checker.massDownGuardPercent = v))}
            />
          </Field>
          <Field label={t("checker.retention")} htmlFor="checker-retention">
            <NumberInput
              id="checker-retention"
              min={1}
              max={3650}
              value={draft.general.eventRetentionDays}
              onChange={(v) => update((d) => void (d.general.eventRetentionDays = v))}
            />
          </Field>
        </div>
      </SectionContent>
    </Section>
  )
}

function TrafficCard({ draft, update }: CardProps) {
  const { t } = useI18n()
  const { data: status } = useStatus()
  const tr = draft.traffic
  const nodes = status?.snapshot.nodes ?? []
  // Closest to the limit first: those are the ones this setting is about to act on.
  const limited = nodes
    .filter((n) => n.traffic.limitBytes > 0)
    .sort((a, b) => b.traffic.usedBytes / b.traffic.limitBytes - a.traffic.usedBytes / a.traffic.limitBytes)

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("traffic.title")}</SectionTitle>
        <SectionDescription className="leading-relaxed">{t("traffic.desc")}</SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <SwitchRow
          id="traffic-enabled"
          label={t("traffic.enabled")}
          hint={t("traffic.enabledHint")}
          checked={tr.enabled}
          onChange={(v) => update((d) => void (d.traffic.enabled = v))}
        />
        <Separator />
        <Field label={t("traffic.percent")} hint={t("traffic.percentHint")} htmlFor="traffic-percent">
          <NumberInput
            id="traffic-percent"
            min={1}
            max={100}
            value={tr.disablePercent}
            onChange={(v) => update((d) => void (d.traffic.disablePercent = v))}
          />
        </Field>
        <Separator />
        <div className="grid gap-2">
          <Label>{t("traffic.nodes")}</Label>
          {limited.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("traffic.nodesEmpty")}</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">{t("traffic.nodesCount", { count: limited.length, total: nodes.length })}</p>
              <ul className="divide-y divide-border/60 rounded-md border">
                {limited.map((n) => (
                  <li key={n.uuid} className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] items-center gap-6 px-4 py-2.5 text-sm">
                    <span className="truncate font-medium">{n.name}</span>
                    <TrafficBar traffic={n.traffic} threshold={tr.enabled ? tr.disablePercent : undefined} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </SectionContent>
    </Section>
  )
}

function BlockCard({ draft, update }: CardProps) {
  const { t } = useI18n()
  const { data: status } = useStatus()
  const now = useNow()
  const b = draft.block
  // Deepest drop first; nodes without a usual level yet go last.
  const share = (n: { online: number | null; block: { usual: number } }) => (n.block.usual > 0 ? (n.online ?? 0) / n.block.usual : Infinity)
  const nodes = (status?.snapshot.nodes ?? []).filter((n) => n.online != null).sort((a, b) => share(a) - share(b) || a.name.localeCompare(b.name))

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("block.title")}</SectionTitle>
        <SectionDescription className="leading-relaxed">{t("block.desc")}</SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <SwitchRow
          id="block-enabled"
          label={t("block.enabled")}
          hint={t("block.enabledHint")}
          checked={b.enabled}
          onChange={(v) => update((d) => void (d.block.enabled = v))}
        />
        <Separator />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t("block.drop")} hint={t("block.dropHint")} htmlFor="block-drop">
            <NumberInput id="block-drop" min={1} max={90} value={b.dropPercent} onChange={(v) => update((d) => void (d.block.dropPercent = v))} />
          </Field>
          <Field label={t("block.minUsers")} hint={t("block.minUsersHint")} htmlFor="block-min">
            <NumberInput id="block-min" min={1} max={100000} value={b.minUsers} onChange={(v) => update((d) => void (d.block.minUsers = v))} />
          </Field>
          <Field label={t("block.confirm")} hint={t("block.confirmHint")} htmlFor="block-confirm">
            <NumberInput
              id="block-confirm"
              min={1}
              max={120}
              value={b.confirmMinutes}
              onChange={(v) => update((d) => void (d.block.confirmMinutes = v))}
            />
          </Field>
          <Field label={t("block.guard")} hint={t("block.guardHint")} htmlFor="block-guard">
            <NumberInput id="block-guard" min={0} max={100} value={b.guardPercent} onChange={(v) => update((d) => void (d.block.guardPercent = v))} />
          </Field>
        </div>
        <Separator />
        <SwitchRow
          id="block-hosts"
          label={t("block.disableHosts")}
          hint={t("block.disableHostsHint")}
          checked={b.disableHosts}
          onChange={(v) => update((d) => void (d.block.disableHosts = v))}
        />
        {b.disableHosts && (
          <Field label={t("block.disableMinutes")} hint={t("block.disableMinutesHint")} htmlFor="block-disable">
            <NumberInput
              id="block-disable"
              min={1}
              max={1440}
              value={b.disableMinutes}
              onChange={(v) => update((d) => void (d.block.disableMinutes = v))}
            />
          </Field>
        )}
        {b.disableHosts && (
          <SwitchRow
            id="block-require-confirm"
            label={t("block.requireConfirm")}
            hint={t("block.requireConfirmHint")}
            checked={b.requireConfirm}
            onChange={(v) => update((d) => void (d.block.requireConfirm = v))}
          />
        )}
        <Separator />
        <div className="grid gap-2">
          <Label>{t("block.nodes")}</Label>
          {nodes.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("block.nodesEmpty")}</p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">{t("block.nodesHint")}</p>
              <ul className="divide-y divide-border/60 rounded-md border">
                {nodes.map((n) => (
                  <li key={n.uuid} className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] items-center gap-6 px-4 py-2.5 text-sm">
                    <span className="grid min-w-0">
                      <span className="truncate font-medium">{n.name}</span>
                      {n.block.usual > 0 && n.block.usual < b.minUsers && (
                        <span className="text-xs text-muted-foreground">{t("block.notWatched")}</span>
                      )}
                    </span>
                    <NodeOnline node={n} now={now} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </SectionContent>
    </Section>
  )
}

function LatencyLabCard({ draft, update, keySaved }: CardProps & { keySaved: boolean }) {
  const { t } = useI18n()
  const ll = draft.latencyLab
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const test = useMutation({
    mutationFn: () => post<LatencyLabAccount>("/settings/test-latencylab", { latencyLab: fromDraft(draft).latencyLab }),
    onSuccess: (acc) => {
      let text = acc.limit > 0 ? t("ll.testOk", { user: acc.username, used: acc.used, limit: acc.limit }) : t("ll.testOkNoStats", { user: acc.username })
      if (acc.balanceRub != null) text += t("ll.balance", { balance: acc.balanceRub })
      setResult({ ok: true, text })
    },
    onError: (e: Error) => setResult({ ok: false, text: e.message }),
  })

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("ll.title")}</SectionTitle>
        <SectionDescription>
          {t("ll.desc")}{" "}
          <a href="https://latencylab.ru/api.html" target="_blank" rel="noopener noreferrer" className="link">
            latencylab.ru
          </a>
        </SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <SwitchRow
          id="ll-enabled"
          label={t("ll.enabled")}
          hint={t("ll.enabledHint")}
          checked={ll.enabled}
          onChange={(v) => update((d) => void (d.latencyLab.enabled = v))}
        />
        <Field label={t("ll.key")} hint={t("ll.keyHint")} htmlFor="ll-key">
          <Input
            id="ll-key"
            type="password"
            autoComplete="off"
            placeholder={keySaved ? t("ll.keySaved") : "ll_…"}
            value={ll.apiKey ?? ""}
            onChange={(e) => update((d) => void (d.latencyLab.apiKey = e.target.value))}
            className="max-w-md"
          />
        </Field>
        <Separator />
        <div className="flex flex-col items-start gap-3">
          <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || (!keySaved && !ll.apiKey)}>
            {test.isPending && <LoaderCircleIcon className="animate-spin" />}
            {t("ll.test")}
          </Button>
          {result && (
            <Alert variant={result.ok ? "default" : "destructive"}>
              {result.ok ? <CheckCircle2Icon className="text-green-600 dark:text-green-500" /> : <XCircleIcon />}
              <AlertDescription className="break-words">{result.text}</AlertDescription>
            </Alert>
          )}
        </div>
      </SectionContent>
    </Section>
  )
}

function formatRub(kopecks: number, lang: string) {
  return new Intl.NumberFormat(lang, { style: "currency", currency: "RUB", maximumFractionDigits: 2 }).format(kopecks / 100)
}

function BschekCard({ draft, update, keySaved }: CardProps & { keySaved: boolean }) {
  const { t, lang } = useI18n()
  const bs = draft.bschek
  const hasKey = keySaved || !!bs.apiKey
  const body = () => ({ bschek: fromDraft(draft).bschek })
  const [account, setAccount] = useState<{ ok: boolean; text: string } | null>(null)
  const [units, setUnits] = useState<BschekUnit[] | null>(null)

  const test = useMutation({
    mutationFn: () => post<BschekAccount>("/settings/bschek/test", body()),
    onSuccess: (acc) =>
      setAccount({ ok: true, text: t("bs.testOk", { tier: acc.tier || "—", balance: formatRub(acc.balanceCredits, lang) }) }),
    onError: (e: Error) => setAccount({ ok: false, text: e.message }),
  })
  const load = useMutation({
    mutationFn: () => post<{ units: BschekUnit[] }>("/settings/bschek/units", body()),
    onSuccess: (res) => setUnits(res.units),
    onError: (e: Error) => toast.error(e.message),
  })
  const selected = bs.units
  const price = useQuery({
    queryKey: ["bschek-preview", selected],
    queryFn: () => post<{ cost: number }>("/settings/bschek/preview", body()),
    enabled: hasKey && selected.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  })

  const toggle = (key: string, on: boolean) =>
    update((d) => void (d.bschek.units = on ? [...d.bschek.units, key] : d.bschek.units.filter((u) => u !== key)))
  // Keep chosen units visible even when the live list no longer has them.
  const known = new Set((units ?? []).map((u) => u.op_key))
  const stale = selected.filter((k) => !known.has(k))

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("bs.title")}</SectionTitle>
        <SectionDescription>
          {t("bs.desc")}{" "}
          <a href="https://bsbord.com/v1/docs" target="_blank" rel="noopener noreferrer" className="link">
            bsbord.com
          </a>
        </SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <SwitchRow
          id="bs-enabled"
          label={t("bs.enabled")}
          hint={t("bs.enabledHint")}
          checked={bs.enabled}
          onChange={(v) => update((d) => void (d.bschek.enabled = v))}
        />
        <Field label={t("bs.key")} hint={t("bs.keyHint")} htmlFor="bs-key">
          <div className="flex max-w-xl flex-wrap gap-2">
            <Input
              id="bs-key"
              type="password"
              autoComplete="off"
              placeholder={keySaved ? t("ll.keySaved") : "bsk_live_…"}
              value={bs.apiKey ?? ""}
              onChange={(e) => update((d) => void (d.bschek.apiKey = e.target.value))}
              className="min-w-0 flex-1"
            />
            <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending || !hasKey}>
              {test.isPending && <LoaderCircleIcon className="animate-spin" />}
              {t("ll.test")}
            </Button>
          </div>
        </Field>
        {account && (
          <Alert variant={account.ok ? "default" : "destructive"}>
            {account.ok ? <CheckCircle2Icon className="text-green-600 dark:text-green-500" /> : <XCircleIcon />}
            <AlertDescription className="break-words">{account.text}</AlertDescription>
          </Alert>
        )}
        <Separator />
        <div className="grid gap-3">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="grid gap-1">
              <Label>{t("bs.units")}</Label>
              <p className="max-w-2xl text-xs text-pretty text-muted-foreground">{t("bs.unitsHint")}</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => load.mutate()} disabled={load.isPending || !hasKey}>
              {load.isPending && <LoaderCircleIcon className="animate-spin" />}
              {units ? t("bs.reload") : t("bs.load")}
            </Button>
          </div>
          {(units?.length ?? 0) + stale.length > 0 && (
            <ul className="grid divide-y divide-border/60 rounded-md border sm:grid-cols-2 sm:divide-y-0">
              {[...(units ?? []).map((u) => ({ key: u.op_key, label: `${u.name || u.operator} · ${u.region}`, probeable: u.probeable })),
                ...stale.map((k) => ({ key: k, label: k, probeable: false }))].map((u) => (
                <li key={u.key} className="border-border/60 sm:border-b sm:odd:border-r">
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm">
                    <Checkbox checked={selected.includes(u.key)} onCheckedChange={(v) => toggle(u.key, v === true)} />
                    <span className="min-w-0 flex-1 truncate">{u.label}</span>
                    {!u.probeable && <span className="shrink-0 text-xs text-muted-foreground">{t("bs.unitDown")}</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-muted-foreground tabular-nums">
            {selected.length === 0
              ? t("bs.noneSelected")
              : [
                  t("bs.selected", { count: selected.length }),
                  price.data && t("bs.price", { price: formatRub(price.data.cost, lang) }),
                  price.isError && t("bs.priceFailed"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </div>
      </SectionContent>
    </Section>
  )
}

function MihomoCard({ draft, update, types }: CardProps & { types: string[] }) {
  const { t } = useI18n()
  const m = draft.mihomo
  const templates = useQuery({
    queryKey: ["templates"],
    queryFn: () => api<{ templates: SubscriptionTemplate[] }>("/templates"),
    enabled: m.enabled,
    retry: false,
  })
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v))

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("mihomo.title")}</SectionTitle>
        <SectionDescription className="leading-relaxed">{t("mihomo.desc")}</SectionDescription>
      </SectionHeader>
      <SectionContent className="grid gap-5">
        <SwitchRow id="mihomo-enabled" label={t("mihomo.enabled")} checked={m.enabled} onChange={(v) => update((d) => void (d.mihomo.enabled = v))} />
        {m.enabled && (
          <>
            <Separator />
            <div className="grid gap-2">
              <Label>{t("mihomo.types")}</Label>
              <div className="flex flex-wrap gap-4">
                {types.map((type) => (
                  <label key={type} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={m.templateTypes.includes(type)}
                      onCheckedChange={(v) => update((d) => void (d.mihomo.templateTypes = toggle(d.mihomo.templateTypes, type, v === true)))}
                    />
                    {type}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-2">
              <Label>{t("mihomo.templates")}</Label>
              {templates.isLoading && <Skeleton className="h-16" />}
              {templates.error && (
                <p className="text-sm text-destructive">{t("mihomo.templatesError", { error: (templates.error as Error).message })}</p>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                {templates.data?.templates
                  .filter((tpl) => m.templateTypes.includes(tpl.templateType))
                  .map((tpl) => (
                    <label key={tpl.uuid} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                      <Checkbox
                        checked={m.templateUuids.includes(tpl.uuid)}
                        onCheckedChange={(v) =>
                          update((d) => void (d.mihomo.templateUuids = toggle(d.mihomo.templateUuids, tpl.uuid, v === true)))
                        }
                      />
                      <span className="flex-1 truncate">{tpl.name}</span>
                      <Badge variant="secondary">{tpl.templateType}</Badge>
                    </label>
                  ))}
              </div>
              <p className="text-xs text-muted-foreground">{t("mihomo.templatesHint")}</p>
            </div>
            <Separator />
            <SwitchRow
              id="mihomo-rules"
              label={t("mihomo.cleanRules")}
              hint={t("mihomo.cleanRulesHint")}
              checked={m.cleanRules}
              onChange={(v) => update((d) => void (d.mihomo.cleanRules = v))}
            />
            <Field label={t("mihomo.fallback")} hint={t("mihomo.fallbackHint")} htmlFor="mihomo-fallback">
              <Input
                id="mihomo-fallback"
                className="max-w-56 font-mono"
                value={m.emptyGroupFallback}
                onChange={(e) => update((d) => void (d.mihomo.emptyGroupFallback = e.target.value))}
              />
            </Field>
          </>
        )}
      </SectionContent>
    </Section>
  )
}

function TelegramCard({
  draft,
  update,
  tokenSaved,
  dirty,
  eventTypes,
  defaults,
}: CardProps & { tokenSaved: boolean; dirty: boolean; eventTypes: string[]; defaults: Record<string, string> }) {
  const { t } = useI18n()
  const tg = draft.telegram
  const test = useMutation({
    mutationFn: () => post("/settings/test-telegram", { telegram: fromDraft(draft).telegram }),
    // The test ignores the switch and uses unsaved values, events do not.
    onSuccess: () => {
      if (!tg.enabled) toast.warning(t("tg.testSent"), { description: t("tg.testSentOff") })
      else if (dirty) toast.success(t("tg.testSent"), { description: t("tg.testSentUnsaved") })
      else toast.success(t("tg.testSent"))
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <>
      <Section>
        <SectionHeader>
          <SectionTitle>{t("tg.title")}</SectionTitle>
          <SectionDescription>{t("tg.desc")}</SectionDescription>
        </SectionHeader>
        <SectionContent className="grid gap-5">
          <SwitchRow id="tg-enabled" label={t("tg.enabled")} checked={tg.enabled} onChange={(v) => update((d) => void (d.telegram.enabled = v))} />
          {!tg.enabled && (
            <Alert>
              <BellOffIcon />
              <AlertTitle>{t("tg.off")}</AlertTitle>
              <AlertDescription>{t("tg.offDesc")}</AlertDescription>
            </Alert>
          )}
          <Separator />
          <Field label={t("tg.token")} htmlFor="tg-token">
            <Input
              id="tg-token"
              type="password"
              autoComplete="off"
              placeholder={tokenSaved ? t("tg.tokenSaved") : "123456:ABC-DEF…"}
              value={tg.botToken ?? ""}
              onChange={(e) => update((d) => void (d.telegram.botToken = e.target.value))}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t("tg.chats")} hint={t("tg.chatsHint")} htmlFor="tg-chats">
              <Input
                id="tg-chats"
                placeholder="-1001234567890"
                value={draft.chatIdsText}
                onChange={(e) => update((d) => void (d.chatIdsText = e.target.value))}
              />
            </Field>
            <Field label={t("tg.thread")} hint={t("tg.threadHint")} htmlFor="tg-thread">
              <Input id="tg-thread" inputMode="numeric" value={tg.threadId} onChange={(e) => update((d) => void (d.telegram.threadId = e.target.value))} />
            </Field>
            <Field label={t("tg.apiUrl")} hint={t("tg.apiUrlHint")} htmlFor="tg-api">
              <Input id="tg-api" value={tg.apiUrl} onChange={(e) => update((d) => void (d.telegram.apiUrl = e.target.value))} />
            </Field>
            <Field label={t("tg.proxy")} hint={t("tg.proxyHint")} htmlFor="tg-proxy">
              <Input
                id="tg-proxy"
                placeholder="socks5://127.0.0.1:1080"
                value={tg.proxy}
                onChange={(e) => update((d) => void (d.telegram.proxy = e.target.value))}
              />
            </Field>
          </div>
          <SwitchRow id="tg-silent" label={t("tg.silent")} checked={tg.silent} onChange={(v) => update((d) => void (d.telegram.silent = v))} />
          <Separator />
          <div>
            <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
              {test.isPending ? <LoaderCircleIcon className="animate-spin" /> : <SendIcon />}
              {t("tg.sendTest")}
            </Button>
          </div>
        </SectionContent>
      </Section>

      <Section>
        <SectionHeader>
          <SectionTitle>{t("tg.events")}</SectionTitle>
        </SectionHeader>
        <SectionContent className="grid gap-4">
          {eventTypes.map((type) => {
            const ev = tg.events[type] ?? { enabled: false, template: defaults[type] ?? "" }
            return (
              <div key={type} className="rounded-md border p-4">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor={`tg-ev-${type}`} className="text-sm font-medium">
                    {t(`tg.event.${type}` as TKey)}
                  </Label>
                  <Switch
                    id={`tg-ev-${type}`}
                    checked={ev.enabled}
                    onCheckedChange={(v) => update((d) => void (d.telegram.events[type] = { ...ev, enabled: v }))}
                  />
                </div>
                {ev.enabled && (
                  <div className="mt-3 grid gap-2">
                    <Textarea
                      rows={4}
                      className="font-mono text-xs"
                      value={ev.template}
                      onChange={(e) => update((d) => void (d.telegram.events[type] = { ...ev, template: e.target.value }))}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">{t("tg.placeholders")}:</span>
                      {(placeholders[type] ?? []).map((p) => (
                        <Badge key={p} variant="muted" className="font-mono text-[10px] font-medium">{`{${p}}`}</Badge>
                      ))}
                      <div className="flex-1" />
                      {ev.template !== defaults[type] && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => update((d) => void (d.telegram.events[type] = { ...ev, template: defaults[type] }))}
                        >
                          <RotateCcwIcon /> {t("tg.resetTemplate")}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </SectionContent>
      </Section>
    </>
  )
}

function AccountCard() {
  const { t } = useI18n()
  const { data: auth } = useAuthState()
  const qc = useQueryClient()
  const [username, setUsername] = useState(auth?.username ?? "")
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState("")

  const save = useMutation({
    mutationFn: () => put<{ username: string }>("/me", { username, currentPassword: current, newPassword: next }),
    onSuccess: () => {
      toast.success(t("account.updated"))
      setCurrent("")
      setNext("")
      setConfirm("")
      qc.invalidateQueries({ queryKey: ["auth"] })
    },
    onError: (e: Error) => setError(e.message),
  })

  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("account.title")}</SectionTitle>
        <SectionDescription>{t("account.desc")}</SectionDescription>
      </SectionHeader>
      <SectionContent>
        <form
          className="grid max-w-md gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            setError("")
            if (next && next.length < 8) return setError(t("auth.tooShort"))
            if (next !== confirm) return setError(t("auth.mismatch"))
            save.mutate()
          }}
        >
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <Field label={t("account.username")} htmlFor="acc-username">
            <Input id="acc-username" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </Field>
          <Field label={t("account.current")} htmlFor="acc-current">
            <Input id="acc-current" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label={t("account.new")} hint={t("account.newHint")} htmlFor="acc-new">
            <Input id="acc-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label={t("account.confirm")} htmlFor="acc-confirm">
            <Input id="acc-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <div>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <LoaderCircleIcon className="animate-spin" />}
              {t("common.save")}
            </Button>
          </div>
        </form>
      </SectionContent>
    </Section>
  )
}
