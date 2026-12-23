"use client"

import * as React from "react"
import Link from "next/link"
import {
  ArrowRightIcon,
  BoxIcon,
  CompassIcon,
  EyeIcon,
  LayersIcon,
  MapPinIcon,
  RulerIcon,
  SparklesIcon,
} from "lucide-react"
import { toast } from "sonner"

import { AppHeader } from "@/components/app-header"
import { MiniFloorSvg } from "@/components/mini-floor-svg"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { FACING_LABELS, formatArea, formatDimensions } from "@/lib/measurements"
import type { AreaUnit, AuthStatus, Facing, ProjectRecord } from "@/lib/plan-types"

function ShowcaseSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div key={i} className="overflow-hidden rounded-3xl border bg-card">
          <Skeleton className="aspect-[16/9] w-full rounded-none" />
          <div className="flex flex-col gap-3 p-5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="mt-2 h-16 w-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function ShowcasePage() {
  const [projects, setProjects] = React.useState<ProjectRecord[]>([])
  const [auth, setAuth] = React.useState<AuthStatus | null>(null)
  const [loading, setLoading] = React.useState(true)
  const [unit, setUnit] = React.useState<AreaUnit>("sqft")

  React.useEffect(() => {
    let active = true
    async function init() {
      try {
        const [authData, projectList] = await Promise.all([
          api.getAuth().catch(() => null),
          api.listProjects(),
        ])
        if (!active) return
        setAuth(authData)
        setProjects(projectList)
      } catch (err) {
        if (active) toast.error(err instanceof Error ? err.message : "Could not load projects")
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [])

  const handleLogout = async () => {
    await api.logout().catch(() => null)
    toast.success("Signed out")
    const [authData, projectList] = await Promise.all([
      api.getAuth().catch(() => null),
      api.listProjects().catch(() => []),
    ])
    setAuth(authData)
    setProjects(projectList)
  }

  return (
    <div className="studio-backdrop flex min-h-dvh flex-col">
      <AppHeader auth={auth} onLogout={handleLogout} active="gallery" />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-10 px-4 pb-20 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        {/* Customer hero */}
        <section className="studio-rise relative overflow-hidden rounded-[30px] border bg-card shadow-[0_26px_75px_-50px_color-mix(in_oklab,var(--foreground)_45%,transparent)]">
          <div className="studio-hero-grid pointer-events-none absolute inset-0 opacity-65" />
          <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.18fr_0.82fr] lg:items-end lg:p-11">
            <div className="flex max-w-2xl flex-col items-start gap-5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="rounded-full px-3 py-1 text-[11px]">
                  <EyeIcon data-icon="inline-start" />
                  View-only showcase
                </Badge>
                <Badge variant="outline" className="rounded-full bg-card/60 px-3 py-1 text-[11px]">
                  <RulerIcon data-icon="inline-start" />
                  Feet &amp; square feet
                </Badge>
              </div>
              <div className="flex flex-col gap-3">
                <h1 className="text-[clamp(2.1rem,1.35rem+3.5vw,3.9rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-balance">
                  See the home
                  <br />
                  <span className="text-muted-foreground">before it is built.</span>
                </h1>
                <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                  Explore residential plans in interactive 3D. Zoom into rooms, switch
                  floors, and understand carpet area, built-up area, dimensions and Vastu orientation
                  at a glance.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <SparklesIcon className="size-3.5 text-[var(--brand-brass)]" />
                View plans on your phone, tablet or desktop.
              </div>
            </div>

            <div className="rounded-2xl border bg-background/75 p-4 shadow-sm backdrop-blur-sm sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold">Area units</div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Switch the display across all plans.</p>
                </div>
                <Badge variant="outline" className="rounded-full text-[10px]">
                  {projects.length} plan{projects.length === 1 ? "" : "s"}
                </Badge>
              </div>
              <ToggleGroup
                value={[unit]}
                onValueChange={(v) => {
                  const next = v[0] as AreaUnit | undefined
                  if (next) setUnit(next)
                }}
                variant="outline"
                size="sm"
                className="mt-4 rounded-xl bg-card"
              >
                <ToggleGroupItem value="sqft" className="flex-1 rounded-lg text-xs">sq.ft</ToggleGroupItem>
                <ToggleGroupItem value="sqyd" className="flex-1 rounded-lg text-xs">sq.yd (gaj)</ToggleGroupItem>
                <ToggleGroupItem value="sqm" className="flex-1 rounded-lg text-xs">sq.m</ToggleGroupItem>
              </ToggleGroup>
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-dashed bg-muted/25 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                <LayersIcon className="size-4 shrink-0 text-[var(--brand-sage)]" />
                Every link is read-only. Your architect&apos;s drawing stays the source of truth.
              </div>
            </div>
          </div>
        </section>

        {/* Published plans */}
        <section className="flex flex-col gap-5" aria-labelledby="plans-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Customer collection
              </div>
              <h2 id="plans-heading" className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                Published home plans
              </h2>
            </div>
            {!loading && projects.length > 0 ? (
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground sm:text-right">
                Select a home, choose a floor and use <span className="font-medium text-foreground">Top</span> to see its layout from above.
              </p>
            ) : null}
          </div>

          {loading ? (
            <ShowcaseSkeleton />
          ) : projects.length === 0 ? (
            <div className="studio-grid flex flex-col items-center justify-center rounded-3xl border border-dashed bg-card/70 px-6 py-20 text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground">
                <LayersIcon className="size-5" />
              </div>
              <h3 className="text-lg font-semibold tracking-tight">No published plans yet</h3>
              <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
                Sign in to the Studio to review an AI-built plan and publish it to this showcase.
              </p>
              <Button className="mt-6 rounded-xl" render={<Link href="/admin/login" />} nativeButton={false}>
                Studio sign in
              </Button>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {projects.map((project) => {
                const floors = project.plan_data.floors.slice(0, 2)
                const plotSqFt = project.plot_width_ft * project.plot_depth_ft
                const facingLabel = FACING_LABELS[project.facing as Facing] ?? project.facing

                return (
                  <article
                    key={project.slug}
                    className="project-card studio-rise flex flex-col overflow-hidden rounded-3xl border bg-card shadow-[0_22px_60px_-44px_color-mix(in_oklab,var(--foreground)_45%,transparent)] transition-[border-color,box-shadow]"
                  >
                    <div className="relative overflow-hidden border-b bg-muted/30 p-3.5 sm:p-4">
                      <div className="studio-grid pointer-events-none absolute inset-0 opacity-45" />
                      <div className="relative flex items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge>{project.bhk_label}</Badge>
                          <Badge variant="outline" className="bg-card/70 backdrop-blur-sm">
                            <CompassIcon data-icon="inline-start" />
                            {facingLabel}-facing
                          </Badge>
                        </div>
                        {project.status === "draft" ? (
                          <Badge variant="secondary" className="rounded-full">Draft preview</Badge>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border bg-card/75 px-2.5 py-1 text-[10px] font-medium text-muted-foreground backdrop-blur-sm">
                            <span className="size-1.5 rounded-full bg-emerald-500" />
                            Ready to explore
                          </span>
                        )}
                      </div>

                      <div className={floors.length > 1 ? "relative mt-3.5 grid gap-3 sm:grid-cols-2" : "relative mt-3.5"}>
                        {floors.map((floor) => (
                          <div key={floor.id} className="overflow-hidden rounded-xl border bg-card shadow-[0_12px_28px_-24px_rgba(0,0,0,0.5)]">
                            <div className="flex items-center justify-between border-b bg-muted/25 px-3 py-1.5 text-[10px] font-medium text-muted-foreground">
                              <span>{floor.name}</span>
                              <span>{floor.built_up_area.spaces.length} spaces</span>
                            </div>
                            <MiniFloorSvg
                              plot={project.plan_data.plot}
                              floor={floor}
                              className="aspect-[16/10] w-full bg-white"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <header className="flex flex-col gap-1.5 px-5 pt-5 sm:px-6">
                      <h3 className="text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
                        <Link
                          href={`/view/${project.slug}`}
                          className="project-card-link rounded-sm after:rounded-3xl focus-visible:outline-none"
                        >
                          {project.title}
                        </Link>
                      </h3>
                      {project.subtitle ? (
                        <p className="text-sm text-muted-foreground">{project.subtitle}</p>
                      ) : null}
                    </header>

                    <div className="flex flex-1 flex-col gap-4 px-5 pb-5 pt-4 sm:px-6">
                      {project.description ? (
                        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {project.description}
                        </p>
                      ) : null}

                      <dl className="grid grid-cols-3 gap-2 rounded-2xl border bg-muted/25 p-3.5">
                        <div>
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Plot</dt>
                          <dd className="mt-1 text-sm font-semibold tabular-nums">{formatArea(plotSqFt, unit)}</dd>
                          <dd className="text-[10px] text-muted-foreground tabular-nums">{formatDimensions(project.plot_width_ft, project.plot_depth_ft)}</dd>
                        </div>
                        <div className="border-l pl-3">
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Built-up</dt>
                          <dd className="mt-1 text-sm font-semibold tabular-nums">{formatArea(project.total_builtup_sqft, unit)}</dd>
                          <dd className="text-[10px] text-muted-foreground">{project.floor_count} floor{project.floor_count === 1 ? "" : "s"}</dd>
                        </div>
                        <div className="border-l pl-3">
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Carpet</dt>
                          <dd className="mt-1 text-sm font-semibold tabular-nums">{formatArea(project.total_carpet_sqft, unit)}</dd>
                          <dd className="text-[10px] text-muted-foreground">Usable area</dd>
                        </div>
                      </dl>

                      {project.location ? (
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPinIcon className="size-3.5" />
                          <span>{project.location}</span>
                        </div>
                      ) : null}
                    </div>

                    <footer className="flex flex-wrap items-center gap-2 border-t bg-muted/15 p-3.5 sm:px-5">
                      <Button
                        className="min-w-36 flex-1 rounded-xl"
                        render={<Link href={`/view/${project.slug}`} />}
                        nativeButton={false}
                      >
                        Explore 3D
                        <ArrowRightIcon data-icon="inline-end" />
                      </Button>
                      {auth?.authenticated ? (
                        <Button
                          variant="ghost"
                          className="rounded-xl px-3"
                          render={<Link href={`/admin/projects/${project.slug}`} />}
                          nativeButton={false}
                        >
                          <BoxIcon data-icon="inline-start" />
                          Workspace
                        </Button>
                      ) : null}
                    </footer>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
