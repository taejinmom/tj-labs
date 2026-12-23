"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import { toast, Toaster as Sonner, useSonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// 알림 지우기 — 되돌리기 버튼이 있는 알림은 누를 시간이 필요해 자동으로는 바로 지우지 않는다(5초 뒤 사라짐). 바깥을 누르면 모두 지운다
const keep = (t: object) => "action" in t && !!t.action

/** sonner 는 마우스가 알림 위에 있으면 시간이 멈춰 계속 남는다 — 그래서 시간을 직접 재고, 화면을 누르면 바로 지운다 */
function useQuickDismiss() {
  const { toasts } = useSonner()
  const timers = useRef(new Map<string | number, number>())

  useEffect(() => {
    const alive = new Set(toasts.map((t) => t.id))
    for (const [id, timer] of timers.current) {
      if (!alive.has(id)) { window.clearTimeout(timer); timers.current.delete(id) }
    }
    for (const t of toasts) {
      if (keep(t) || t.type === "loading" || timers.current.has(t.id)) continue
      const ms = t.duration ?? (t.type === "error" || t.type === "warning" ? 4000 : 2000)
      timers.current.set(t.id, window.setTimeout(() => toast.dismiss(t.id), ms))
    }
  }, [toasts])

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null
      if (el?.closest?.("[data-sonner-toast]")) {
        if (!el.closest("button")) toast.dismiss() // 되돌리기 버튼은 제 할 일을 하게 둔다
        return
      }
      toast.dismiss() // 다른 곳을 누르면 되돌리기 알림까지 모두 지운다 (위 탭을 가리고 남지 않게)
    }
    document.addEventListener("pointerdown", onDown, true)
    return () => document.removeEventListener("pointerdown", onDown, true)
  }, [])
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  useQuickDismiss()
  const scrim = usePathname().startsWith("/scrim") // 내전 화면은 팀 명단을 가리지 않게 위에

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          fontFamily: "inherit",
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      duration={5000}
      position={scrim ? "top-center" : "bottom-center"}
      // 내전 화면은 위쪽 메뉴·탭 줄 아래에 띄운다 (넓은 화면 한 줄 ≈ 56px, 휴대폰 두 줄 ≈ 104px)
      // 숫자 하나는 네 방향 모두에 붙어 휴대폰에서 알림이 좁아진다 — 위·아래만 띄운다 (2026-12-23 박태진)
      offset={scrim ? { top: 64 } : { bottom: 76 }}
      mobileOffset={scrim ? { top: 112, left: 12, right: 12 } : { bottom: 76, left: 12, right: 12 }}
      toastOptions={{
        style: { fontSize: 14 },
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
