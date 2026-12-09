import { useState, type ReactNode } from "react"
import { Link, Outlet, useMatch, useNavigate } from "react-router"
import {
  LanguagesIcon,
  LogOutIcon,
  MenuIcon,
  RefreshCwIcon,
  SearchIcon,
  UserCogIcon,
  UserIcon,
} from "lucide-react"

import { CommandPalette } from "@/components/command-palette"
import { FooterLinks } from "@/components/build-info"
import { ModeToggle } from "@/components/preferences"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { navItems, useCheckNow, useLogout } from "@/lib/actions"
import { useI18n, type Lang } from "@/lib/i18n"
import { checkPhase, useCheckRequests } from "@/lib/check-state"
import { useNow } from "@/lib/format"
import { useAuthState, useStatus } from "@/lib/queries"
import { cn } from "@/lib/utils"

const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform)

/** Own wordmark; the page title carries the product name for screen readers. */
function Wordmark() {
  return (
    <span className="flex items-baseline gap-1.5 text-[1.05rem] leading-none tracking-tight md:text-lg">
      <span className="font-bold">remnanode</span>
      <span className="font-medium text-muted-foreground">manager</span>
    </span>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="pointer-events-none inline-flex h-5 items-center rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground select-none">
      {children}
    </kbd>
  )
}

function UserMenu() {
  const { t, lang, setLang } = useI18n()
  const navigate = useNavigate()
  const { data: auth } = useAuthState()
  const logout = useLogout()
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t("header.account")}>
              <UserIcon className="size-[1.2rem]" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{t("header.account")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuLabel className="max-w-48 truncate">{auth?.username}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/settings?tab=account")}>
          <UserCogIcon /> {t("header.account")}
        </DropdownMenuItem>
        <LanguageSub lang={lang} setLang={setLang} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout.mutate()}>
          <LogOutIcon /> {t("header.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function LanguageSub({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const { t } = useI18n()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <LanguagesIcon /> {t("header.language")}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup value={lang} onValueChange={(v) => setLang(v as Lang)}>
          <DropdownMenuRadioItem value="ru">Русский</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="en">English</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function MobileMenu() {
  const { t, lang, setLang } = useI18n()
  const navigate = useNavigate()
  const { data: auth } = useAuthState()
  const logout = useLogout()
  const check = useCheckNow()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("header.menu")}>
          <MenuIcon className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel className="max-w-48 truncate">{auth?.username}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {navItems.map((item) => (
          <DropdownMenuItem key={item.to} onSelect={() => navigate(item.to)}>
            <item.icon /> {t(item.label)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => check.mutate()} disabled={check.isPending}>
          <RefreshCwIcon /> {t("header.checkNow")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/settings?tab=account")}>
          <UserCogIcon /> {t("header.account")}
        </DropdownMenuItem>
        <LanguageSub lang={lang} setLang={setLang} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout.mutate()}>
          <LogOutIcon /> {t("header.logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function NavIcon({ to, label, icon: Icon }: (typeof navItems)[number]) {
  const { t } = useI18n()
  // A className callback (NavLink) does not survive Radix Slot, so match the route here.
  const active = !!useMatch({ path: to, end: false })
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Link
          to={to}
          aria-label={t(label)}
          aria-current={active ? "page" : undefined}
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), active && "bg-accent/70 text-accent-foreground")}
        >
          <Icon className="size-[1.2rem]" strokeWidth={1.75} />
        </Link>
      </TooltipTrigger>
      <TooltipContent>{t(label)}</TooltipContent>
    </Tooltip>
  )
}

function Navbar({ onSearch }: { onSearch: () => void }) {
  const { t } = useI18n()
  const check = useCheckNow()
  const { data } = useStatus()
  const now = useNow()
  useCheckRequests()
  // The arrows keep turning until the cycle lands, the same signal as the indicator on All nodes.
  const checking = check.isPending || checkPhase(data, now).kind === "checking"
  return (
    <header className="my-4 flex h-14 items-center rounded-md border border-border/60 bg-card px-4 pe-3 shadow-xs sm:px-6 md:h-16">
      <Link to="/" aria-label={t("nav.dashboard")} className="me-3 rounded-sm py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Wordmark />
      </Link>
      <Button variant="outline" className="hidden px-4 text-sm text-muted-foreground md:flex" onClick={onSearch}>
        <SearchIcon className="-ms-0.5" />
        {t("cmd.open")}
        <span className="ms-2 flex items-center gap-0.5">
          <Kbd>{isMac ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </Button>

      {/* mobile */}
      <div className="ms-auto flex items-center md:hidden">
        <ModeToggle />
        <Button variant="ghost" size="icon" aria-label={t("cmd.open")} onClick={onSearch}>
          <SearchIcon className="size-[1.2rem]" />
        </Button>
        <MobileMenu />
      </div>

      {/* desktop */}
      <nav className="ms-auto hidden items-center md:flex">
        {navItems.map((item) => (
          <NavIcon key={item.to} {...item} />
        ))}
        <ModeToggle />
        <UserMenu />
        <Button variant="outline" className="ms-2" onClick={() => check.mutate()} disabled={check.isPending}>
          <RefreshCwIcon className={cn("-ms-1", checking && "animate-spin motion-reduce:animate-none")} />
          {t("header.checkNow")}
        </Button>
      </nav>
    </header>
  )
}

export function AppShell() {
  const [searchOpen, setSearchOpen] = useState(false)
  return (
    <div className="min-h-svh">
      <div className="container">
        <Navbar onSearch={() => setSearchOpen(true)} />
      </div>
      <main className="container relative">
        <Outlet />
        <FooterLinks />
      </main>
      <CommandPalette open={searchOpen} setOpen={setSearchOpen} />
    </div>
  )
}

/** Title block for a page card, Beszel style: a large title with a muted line under it. */
export function PageHeader({ title, description, actions, className }: { title: string; description?: string; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 grid w-full items-end gap-x-5 gap-y-3 sm:mb-4 md:flex", className)}>
      <div className="min-w-0 px-2 sm:px-1">
        <h1 className="text-card-title mb-2 leading-none font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-3xl text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="ms-auto flex w-full flex-wrap gap-2 md:w-auto md:flex-nowrap">{actions}</div>}
    </div>
  )
}
