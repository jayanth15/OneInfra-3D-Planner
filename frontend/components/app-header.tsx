"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { LayoutGridIcon, LogOutIcon, MoonIcon, ShieldCheckIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"

import { Button } from "@/components/ui/button"
import type { AuthStatus } from "@/lib/plan-types"

interface AppHeaderProps {
  auth: AuthStatus | null
  onLogout?: () => void
  active?: "gallery" | "admin"
}

export function AppHeader({ auth, onLogout, active = "gallery" }: AppHeaderProps) {
  const { resolvedTheme, setTheme } = useTheme()
  const pathname = usePathname()
  const current = pathname?.startsWith("/admin") ? "admin" : active

  return (
    <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="group flex min-w-0 items-center gap-2.5">
          <Image src="/brand/oneinfra-mark.svg" alt="" width={34} height={34} priority className="size-[34px] shrink-0 rounded-[10px] shadow-sm" />
          <span className="flex min-w-0 flex-col leading-none">
            <span className="truncate text-sm font-semibold tracking-tight">OneInfra</span>
            <span className="mt-0.5 hidden truncate text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground sm:block">
              Architecture Studio
            </span>
          </span>
        </Link>

        <nav className="flex items-center gap-1" aria-label="Primary">
          <Button
            variant={current === "gallery" ? "secondary" : "ghost"}
            size="sm"
            className="rounded-full px-3"
            render={<Link href="/" />}
            nativeButton={false}
          >
            <LayoutGridIcon data-icon="inline-start" />
            <span className="hidden sm:inline">Showcase</span>
          </Button>

          {auth?.authenticated ? (
            <>
              <Button
                variant={current === "admin" ? "secondary" : "ghost"}
                size="sm"
                className="rounded-full px-3"
                render={<Link href="/admin" />}
                nativeButton={false}
              >
                <ShieldCheckIcon data-icon="inline-start" />
                <span>Studio</span>
              </Button>
              {onLogout ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full px-2.5 text-muted-foreground hover:text-foreground"
                  onClick={onLogout}
                  title={auth.email ? `Sign out ${auth.email}` : "Sign out"}
                >
                  <LogOutIcon data-icon="inline-start" />
                  <span className="hidden md:inline">Sign out</span>
                </Button>
              ) : null}
            </>
          ) : (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full px-3"
              render={<Link href="/admin/login" />}
              nativeButton={false}
            >
              <ShieldCheckIcon data-icon="inline-start" />
              <span>Studio login</span>
            </Button>
          )}

          <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
          <Button
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
            aria-label="Toggle color theme"
          >
            <SunIcon className="dark:hidden" />
            <MoonIcon className="hidden dark:block" />
          </Button>
        </nav>
      </div>
    </header>
  )
}
