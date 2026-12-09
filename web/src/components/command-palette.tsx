import { useEffect } from "react"
import { useNavigate } from "react-router"
import { useTheme } from "next-themes"
import {
  BellIcon,
  ChartNoAxesColumnIcon,
  FileCode2Icon,
  GaugeIcon,
  GlobeIcon,
  LanguagesIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  PlugIcon,
  RefreshCwIcon,
  ScrollTextIcon,
  ShieldAlertIcon,
  SunMoonIcon,
  UserCogIcon,
} from "lucide-react"

import { useCheckNow, useLogout } from "@/lib/actions"
import { StatusDot } from "@/components/status"
import { hostTone, nodeTone } from "@/lib/node-state"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { countryFlag } from "@/lib/format"
import { useI18n, type TKey } from "@/lib/i18n"
import { useStatus } from "@/lib/queries"

const settingsTabs: { tab: string; label: TKey; icon: typeof GlobeIcon }[] = [
  { tab: "panel", label: "settings.tab.panel", icon: PlugIcon },
  { tab: "checker", label: "settings.tab.checker", icon: ChartNoAxesColumnIcon },
  { tab: "traffic", label: "settings.tab.traffic", icon: GaugeIcon },
  { tab: "block", label: "settings.tab.block", icon: ShieldAlertIcon },
  { tab: "mihomo", label: "settings.tab.mihomo", icon: FileCode2Icon },
  { tab: "telegram", label: "settings.tab.telegram", icon: BellIcon },
  { tab: "account", label: "settings.tab.account", icon: UserCogIcon },
]

export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  const { t, lang, setLang } = useI18n()
  const navigate = useNavigate()
  const { theme, setTheme } = useTheme()
  const { data } = useStatus()
  const check = useCheckNow()
  const logout = useLogout()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen(!open)
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [open, setOpen])

  const run = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }
  const nodes = data?.snapshot.nodes ?? []
  const hosts = data?.snapshot.hosts ?? []
  const settingsLabel = t("nav.settings")

  return (
    <CommandDialog open={open} onOpenChange={setOpen} title={t("cmd.open")} description={t("cmd.placeholder")}>
      <CommandInput placeholder={t("cmd.placeholder")} />
      <CommandList>
        <CommandEmpty>{t("cmd.empty")}</CommandEmpty>
        {nodes.length > 0 && (
          <CommandGroup heading={t("cmd.nodes")}>
            {nodes.map((n) => (
              <CommandItem
                key={n.uuid}
                value={`node ${n.name} ${n.address} ${n.countryCode}`}
                onSelect={run(() => navigate(`/?node=${n.uuid}`))}
              >
                <StatusDot color={nodeTone(n)} className="mx-1" />
                <span aria-hidden="true">{countryFlag(n.countryCode)}</span>
                <span className="max-w-60 truncate">{n.name}</span>
                <CommandShortcut className="font-mono">{n.address}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {hosts.length > 0 && (
          <CommandGroup heading={t("cmd.hosts")}>
            {hosts.map((h) => (
              <CommandItem
                key={h.uuid}
                value={`host ${h.remark} ${h.address} ${h.tags.join(" ")}`}
                onSelect={run(() => navigate(`/hosts?q=${encodeURIComponent(h.remark)}`))}
              >
                <StatusDot color={hostTone(h.state)} className="mx-1" />
                <span className="max-w-60 truncate">{h.remark}</span>
                <CommandShortcut>{t(`state.${h.state}` as TKey)}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandSeparator className="mb-1.5" />
        <CommandGroup heading={t("cmd.pages")}>
          <CommandItem value="page overview dashboard" onSelect={run(() => navigate("/"))}>
            <LayoutDashboardIcon />
            {t("nav.dashboard")}
          </CommandItem>
          <CommandItem value="page hosts" onSelect={run(() => navigate("/hosts"))}>
            <GlobeIcon />
            {t("nav.hosts")}
          </CommandItem>
          <CommandItem value="page events journal" onSelect={run(() => navigate("/events"))}>
            <ScrollTextIcon />
            {t("nav.events")}
          </CommandItem>
          {settingsTabs.map((s) => (
            <CommandItem
              key={s.tab}
              value={`settings ${s.tab} ${t(s.label)}`}
              onSelect={run(() => navigate(s.tab === "panel" ? "/settings" : `/settings?tab=${s.tab}`))}
            >
              <s.icon />
              {t(s.label)}
              <CommandShortcut>{settingsLabel}</CommandShortcut>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator className="mb-1.5" />
        <CommandGroup heading={t("cmd.actions")}>
          <CommandItem value="action check now" onSelect={run(() => check.mutate())}>
            <RefreshCwIcon />
            {t("header.checkNow")}
          </CommandItem>
          <CommandItem
            value="action theme"
            onSelect={run(() => setTheme(theme === "light" ? "dark" : theme === "dark" ? "system" : "light"))}
          >
            <SunMoonIcon />
            {t("header.switchTheme")}
          </CommandItem>
          <CommandItem value="action language english русский" onSelect={run(() => setLang(lang === "ru" ? "en" : "ru"))}>
            <LanguagesIcon />
            {t("cmd.lang")}
          </CommandItem>
          <CommandItem value="action logout" onSelect={run(() => logout.mutate())}>
            <LogOutIcon />
            {t("header.logout")}
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}

