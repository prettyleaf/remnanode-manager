import { useState, type ComponentProps, type FormEvent } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { LoaderCircleIcon, LockIcon, LogInIcon, UserIcon, UserPlusIcon } from "lucide-react"

import { LanguageToggle, ModeToggle } from "@/components/preferences"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { post } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

function IconField({
  id,
  label,
  icon: Icon,
  invalid,
  ...props
}: ComponentProps<"input"> & { id: string; label: string; icon: typeof UserIcon; invalid?: boolean }) {
  return (
    <div className="relative grid gap-1">
      <Icon className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground" />
      <Label className="sr-only" htmlFor={id}>
        {label}
      </Label>
      <Input id={id} placeholder={label} aria-invalid={invalid || undefined} className="ps-9" {...props} />
    </div>
  )
}

export function LoginPage({ setup }: { setup: boolean }) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState("")

  const submit = useMutation({
    mutationFn: () => post(setup ? "/auth/setup" : "/auth/login", { username, password }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["auth"] }),
    onError: (e: Error) => setError(e.message),
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError("")
    if (setup) {
      if (password.length < 8) return setError(t("auth.tooShort"))
      if (password !== confirm) return setError(t("auth.mismatch"))
    }
    submit.mutate()
  }

  const SubmitIcon = setup ? UserPlusIcon : LogInIcon

  return (
    <div className="grid min-h-svh items-center py-12">
      <div className="absolute top-3 right-3 flex items-center">
        <LanguageToggle />
        <ModeToggle />
      </div>
      <div className="mx-auto grid w-full max-w-[21.5em] gap-5 px-4">
        <div className="text-center">
          <h1 className="mb-3 flex items-baseline justify-center gap-2 text-[1.7rem] leading-none tracking-tight">
            <span className="font-bold">remnanode</span>
            <span className="font-medium text-muted-foreground">manager</span>
          </h1>
          <p className="text-sm text-pretty text-muted-foreground">{setup ? t("auth.setupDesc") : t("auth.loginDesc")}</p>
        </div>
        <form onSubmit={onSubmit} className="grid gap-2.5">
          <IconField
            id="username"
            label={t("auth.username")}
            icon={UserIcon}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            autoFocus
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <IconField
            id="password"
            type="password"
            label={t("auth.password")}
            icon={LockIcon}
            invalid={!!error}
            autoComplete={setup ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {setup && (
            <IconField
              id="confirm"
              type="password"
              label={t("auth.passwordConfirm")}
              icon={LockIcon}
              invalid={!!error}
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          )}
          {error && (
            <p role="alert" className="px-1 text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
          <button type="submit" className={cn(buttonVariants(), "mt-1")} disabled={submit.isPending}>
            {submit.isPending ? <LoaderCircleIcon className="animate-spin" /> : <SubmitIcon />}
            {setup ? t("auth.create") : t("auth.signIn")}
          </button>
        </form>
      </div>
    </div>
  )
}
