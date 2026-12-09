import { useMutation, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { GlobeIcon, ScrollTextIcon, SettingsIcon } from "lucide-react"

import { post } from "@/lib/api"
import { clearCheckRequest, markCheckRequested } from "@/lib/check-state"
import type { TKey } from "@/lib/i18n"
import type { StatusResponse } from "@/lib/types"

export const navItems: { to: string; label: TKey; icon: typeof GlobeIcon }[] = [
  { to: "/hosts", label: "nav.hosts", icon: GlobeIcon },
  { to: "/events", label: "nav.events", icon: ScrollTextIcon },
  { to: "/settings", label: "nav.settings", icon: SettingsIcon },
]

export function useCheckNow() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => post("/check"),
    onMutate: () => markCheckRequested(qc.getQueryData<StatusResponse>(["status"])),
    // No success toast: the spinning arrows on the button and on All nodes already show the check.
    onSuccess: () => {
      // Re-arm polling at the faster in-check interval right away.
      qc.invalidateQueries({ queryKey: ["status"] })
    },
    onError: (e: Error) => {
      clearCheckRequest()
      toast.error(e.message)
    },
  })
}

export function useLogout() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => post("/auth/logout"),
    onSettled: () => {
      qc.clear()
      qc.invalidateQueries({ queryKey: ["auth"] })
    },
  })
}
