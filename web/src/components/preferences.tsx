import { useTheme } from "next-themes"
import { MoonStarIcon, SunIcon, SunMoonIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useI18n, type TKey } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const themes = ["light", "dark", "system"] as const
const icons = [SunIcon, MoonStarIcon, SunMoonIcon] as const
const labels: TKey[] = ["header.light", "header.dark", "header.system"]

/** Beszel's theme toggle: one button cycling light → dark → system. "System" follows the OS live. */
export function ModeToggle() {
  const { t } = useI18n()
  const { theme = "system", setTheme } = useTheme()
  const index = Math.max(0, themes.indexOf(theme as (typeof themes)[number]))
  const Icon = icons[index]
  const label = `${t("header.switchTheme")} · ${t(labels[index])}`
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} onClick={() => setTheme(themes[(index + 1) % themes.length])}>
          <Icon
            key={index}
            strokeWidth={1.75}
            className={cn(
              "animate-in duration-200 fade-in spin-in-[-30deg] motion-reduce:animate-none",
              index === 2 ? "size-[1.35rem]" : "size-[1.2rem]",
            )}
          />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** RU ⇄ EN as a single ghost button, for screens without the user menu. */
export function LanguageToggle() {
  const { lang, setLang } = useI18n()
  const next = lang === "ru" ? "en" : "ru"
  return (
    <Button
      variant="ghost"
      size="icon"
      className="text-xs font-semibold tracking-wide"
      aria-label={next === "en" ? "Switch to English" : "Переключить на русский"}
      onClick={() => setLang(next)}
    >
      {lang.toUpperCase()}
    </Button>
  )
}
