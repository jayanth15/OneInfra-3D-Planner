"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BotIcon,
  CopyIcon,
  EyeIcon,
  GlobeIcon,
  LayersIcon,
  MapPinIcon,
  MoreVerticalIcon,
  PlusIcon,
  ShieldCheckIcon,
  SparklesIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"

import { AppHeader } from "@/components/app-header"
import { MiniFloorSvg } from "@/components/mini-floor-svg"
import { NewProjectDialog } from "@/components/new-project-dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { api } from "@/lib/api"
import { FACING_LABELS, formatArea, formatDimensions } from "@/lib/measurements"
import type { AuthStatus, Facing, ProjectRecord } from "@/lib/plan-types"

function ProjectCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="flex flex-col gap-3 p-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="mt-3 h-14 w-full" />
      </div>
    </div>
  )
}

export default function AdminDashboardPage() {
  const router = useRouter()
  const [auth, setAuth] = React.useState<AuthStatus | null>(null)
  const [projects, setProjects] = React.useState<ProjectRecord[]>([])
  const [loading, setLoading] = React.useState(true)
  const [newOpen, setNewOpen] = React.useState(false)
  const [deleteTarget, setDeleteTarget] = React.useState<ProjectRecord | null>(null)

  React.useEffect(() => {
    let active = true
    async function init() {
      try {
        const me = await api.getAuth()
        if (!me.authenticated) {
          router.replace("/admin/login")
          return
        }
        const list = await api.listProjects()
        if (!active) return
        setAuth(me)
        setProjects(list)
      } catch (err) {
        if (active) toast.error(err instanceof Error ? err.message : "Failed to load dashboard")
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => {
      active = false
    }
  }, [router])

  const handleLogout = async () => {
    await api.logout().catch(() => null)
    router.replace("/")
  }

  const handleToggleStatus = async (project: ProjectRecord) => {
    const next = project.status === "published" ? "draft" : "published"
    try {
      const updated = await api.updateProject(project.slug, { status: next })
      setProjects((prev) => prev.map((p) => (p.slug === updated.slug ? updated : p)))
      toast.success(next === "published" ? "Published to customer showcase" : "Moved to drafts")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed")
    }
  }

  const handleDuplicate = async (project: ProjectRecord) => {
    try {
      const copy = await api.duplicateProject(project.slug)
      setProjects((prev) => [copy, ...prev])
      toast.success(`Duplicated as "${copy.title}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Duplicate failed")
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await api.deleteProject(deleteTarget.slug)
      setProjects((prev) => prev.filter((p) => p.slug !== deleteTarget.slug))
      toast.success(`Deleted "${deleteTarget.title}"`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete failed")
    } finally {
      setDeleteTarget(null)
    }
  }

  const copyShareLink = async (slug: string) => {
    const url = `${window.location.origin}/view/${slug}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Customer view-only link copied")
    } catch {
      toast.info(url)
    }
  }

  const publishedCount = projects.filter((p) => p.status === "published").length
  const draftCount = projects.length - publishedCount
  const avgBuiltup =
    projects.length > 0
      ? projects.reduce((s, p) => s + p.total_builtup_sqft, 0) / projects.length
      : 0

  return (
    <div className="studio-backdrop flex min-h-dvh flex-col">
      <AppHeader auth={auth} onLogout={handleLogout} active="admin" />

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-8 px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        {/* Studio hero */}
        <section className="studio-rise relative overflow-hidden rounded-[28px] border bg-card shadow-[0_24px_70px_-48px_color-mix(in_oklab,var(--foreground)_45%,transparent)]">
          <div className="studio-hero-grid pointer-events-none absolute inset-0 opacity-70" />
          <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:p-10">
            <div className="flex max-w-2xl flex-col items-start gap-5">
              <Badge variant="secondary" className="rounded-full px-3 py-1 text-[11px] font-medium">
                <SparklesIcon data-icon="inline-start" />
                AI-managed architecture studio
              </Badge>
              <div className="flex flex-col gap-3">
                <h1 className="text-[clamp(2rem,1.2rem+3.2vw,3.45rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-balance">
                  Plans built with AI.
                  <br />
                  <span className="text-muted-foreground">Reviewed by you.</span>
                </h1>
                <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                  Turn an architect&apos;s drawing or brief into a validated 2D and 3D home plan.
                  Review checks, publish a view-only link and share it with your client — no manual
                  drafting required.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button size="lg" className="rounded-xl px-5" onClick={() => setNewOpen(true)}>
                  <PlusIcon data-icon="inline-start" />
                  New project
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  className="rounded-xl px-5"
                  render={<Link href="/" />}
                  nativeButton={false}
                >
                  View showcase
                  <ArrowUpRightIcon data-icon="inline-end" />
                </Button>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <ShieldCheckIcon className="size-3.5 text-[var(--brand-sage)]" />
                Manual drafting tools are turned off. Every plan change runs through the AI agent.
              </div>
            </div>

            <div className="rounded-2xl border bg-background/75 p-2 shadow-sm backdrop-blur-sm">
              <div className="rounded-xl bg-card px-4 py-2">
                <div className="flex items-center justify-between border-b py-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">
                    How it works
                  </span>
                  <Badge variant="outline" className="rounded-full text-[10px]">3 steps</Badge>
                </div>
                <ol className="divide-y">
                  {[
                    { icon: LayersIcon, title: "Share the architect's plan", text: "A photo, scan or PDF of the drawing — with a known dimension." },
                    { icon: BotIcon, title: "AI builds the 2D & 3D model", text: "The agent transcribes walls, openings and furniture into a live plan." },
                    { icon: EyeIcon, title: "Review, publish, share", text: "Check the report, then send a view-only 3D plan link." },
                  ].map((step, index) => (
                    <li key={step.title} className="flex gap-3 py-3.5">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-secondary-foreground">
                        <step.icon className="size-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-xs font-semibold tabular-nums text-muted-foreground">0{index + 1}</span>
                          <span className="text-[13px] font-semibold">{step.title}</span>
                        </div>
                        <p className="mt-0.5 pl-[1.65rem] text-xs leading-relaxed text-muted-foreground">{step.text}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* At-a-glance metrics */}
        <section aria-label="Studio overview" className="grid gap-3 sm:grid-cols-3">
          {[
            {
              label: "Total projects",
              value: String(projects.length),
              caption: `${draftCount} draft${draftCount === 1 ? "" : "s"} in the studio`,
              icon: LayersIcon,
            },
            {
              label: "Live on showcase",
              value: String(publishedCount),
              caption: `${publishedCount} customer link${publishedCount === 1 ? "" : "s"} active`,
              icon: GlobeIcon,
            },
            {
              label: "Average built-up",
              value: formatArea(avgBuiltup, "sqft"),
              caption: "Across all projects",
              icon: SparklesIcon,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-4 rounded-2xl border bg-card/85 p-4 shadow-[0_12px_35px_-30px_color-mix(in_oklab,var(--foreground)_45%,transparent)] backdrop-blur-sm sm:p-5"
            >
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-secondary text-secondary-foreground">
                <item.icon className="size-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{item.label}</div>
                <div className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{item.value}</div>
                <div className="text-[11px] text-muted-foreground">{item.caption}</div>
              </div>
            </div>
          ))}
        </section>

        {/* Project library */}
        <section className="flex flex-col gap-4" aria-labelledby="projects-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="projects-heading" className="text-xl font-semibold tracking-tight sm:text-2xl">Projects</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Open a workspace to review the model, run the AI assistant and publish.
              </p>
            </div>
            {projects.length > 0 ? (
              <Button variant="outline" className="rounded-xl" onClick={() => setNewOpen(true)}>
                <PlusIcon data-icon="inline-start" />
                New project
              </Button>
            ) : null}
          </div>

          {loading ? (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => <ProjectCardSkeleton key={i} />)}
            </div>
          ) : projects.length === 0 ? (
            <div className="studio-grid flex flex-col items-center justify-center rounded-3xl border border-dashed bg-card/70 px-6 py-16 text-center">
              <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
                <LayersIcon className="size-5" />
              </div>
              <h3 className="text-lg font-semibold tracking-tight">Start your first AI project</h3>
              <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
                Create a draft with the site basics, then let the AI agent build the plan from the
                architect&apos;s drawing or your brief.
              </p>
              <Button className="mt-6 rounded-xl" onClick={() => setNewOpen(true)}>
                <PlusIcon data-icon="inline-start" />
                New project
              </Button>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((p) => {
                const ground = p.plan_data.floors[0]
                const facingLabel = FACING_LABELS[p.facing as Facing] ?? p.facing
                const traced = p.plan_data.floors.some((floor) => floor.traced)
                const errorCount = p.validation?.error_count ?? 0
                const warningCount = p.validation?.warning_count ?? 0

                return (
                  <article
                    key={p.slug}
                    className="project-card studio-rise flex flex-col overflow-hidden rounded-2xl border bg-card shadow-[0_18px_50px_-38px_color-mix(in_oklab,var(--foreground)_45%,transparent)] transition-[border-color,box-shadow]"
                  >
                    <div className="relative overflow-hidden border-b bg-muted/30 p-4">
                      <div className="studio-grid absolute inset-0 opacity-50" />
                      <div className="relative flex items-center justify-between gap-2">
                        <Badge
                          variant={p.status === "published" ? "default" : "secondary"}
                          className="rounded-full px-2.5"
                        >
                          <span className={p.status === "published" ? "mr-1 size-1.5 rounded-full bg-emerald-400" : "mr-1 size-1.5 rounded-full bg-muted-foreground/60"} />
                          {p.status === "published" ? "Live" : "Draft"}
                        </Badge>
                        <Badge variant="outline" className="rounded-full bg-background/80 text-[10px] backdrop-blur-sm">
                          {traced ? "Traced drawing" : "AI brief"}
                        </Badge>
                      </div>
                      <div className="relative mt-3 overflow-hidden rounded-xl border bg-white shadow-[0_14px_30px_-24px_rgba(0,0,0,0.55)]">
                        {ground ? (
                          <MiniFloorSvg
                            plot={p.plan_data.plot}
                            floor={ground}
                            className="aspect-[16/10] w-full"
                          />
                        ) : (
                          <div className="flex aspect-[16/10] items-center justify-center text-xs text-muted-foreground">
                            No floors yet
                          </div>
                        )}
                      </div>
                      <span className="absolute bottom-2 right-2 rounded-md bg-background/85 px-2 py-1 text-[10px] font-medium text-muted-foreground backdrop-blur-sm">
                        {ground?.name ?? "Plan"} · {p.floor_count} floor{p.floor_count === 1 ? "" : "s"}
                      </span>
                    </div>

                    <header className="flex flex-col gap-1.5 px-5 pt-5">
                      <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                        <span>{p.bhk_label}</span>
                        <span aria-hidden>·</span>
                        <span>{facingLabel}-facing</span>
                      </div>
                      <h3 className="text-lg font-semibold leading-snug tracking-tight">
                        <Link
                          href={`/admin/projects/${p.slug}`}
                          className="project-card-link rounded-sm after:rounded-2xl focus-visible:outline-none"
                        >
                          {p.title}
                        </Link>
                      </h3>
                      {p.subtitle ? (
                        <p className="line-clamp-1 text-xs text-muted-foreground">{p.subtitle}</p>
                      ) : null}
                      {p.location ? (
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <MapPinIcon className="size-3.5" />
                          <span className="line-clamp-1">{p.location}</span>
                        </div>
                      ) : null}
                    </header>

                    <div className="flex-1 px-5 py-4">
                      <dl className="grid grid-cols-3 gap-2 rounded-xl border bg-muted/25 p-3">
                        <div>
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Plot</dt>
                          <dd className="mt-0.5 text-xs font-semibold tabular-nums">{formatArea(p.plot_width_ft * p.plot_depth_ft, "sqft")}</dd>
                          <dd className="text-[10px] text-muted-foreground tabular-nums">{formatDimensions(p.plot_width_ft, p.plot_depth_ft)}</dd>
                        </div>
                        <div className="border-l pl-3">
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Built-up</dt>
                          <dd className="mt-0.5 text-xs font-semibold tabular-nums">{formatArea(p.total_builtup_sqft, "sqft")}</dd>
                          <dd className="text-[10px] text-muted-foreground">Total</dd>
                        </div>
                        <div className="border-l pl-3">
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Checks</dt>
                          <dd className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold">
                            {errorCount > 0 ? (
                              <><span className="size-1.5 rounded-full bg-destructive" />{errorCount} error{errorCount === 1 ? "" : "s"}</>
                            ) : warningCount > 0 ? (
                              <><span className="size-1.5 rounded-full bg-[var(--brand-brass)]" />{warningCount} warning{warningCount === 1 ? "" : "s"}</>
                            ) : (
                              <><span className="size-1.5 rounded-full bg-emerald-500" />All clear</>
                            )}
                          </dd>
                          <dd className="text-[10px] text-muted-foreground">Validation</dd>
                        </div>
                      </dl>
                    </div>

                    <footer className="flex items-center gap-2 border-t bg-muted/15 p-3.5">
                      <Button
                        className="flex-1 rounded-xl"
                        render={<Link href={`/admin/projects/${p.slug}`} />}
                        nativeButton={false}
                      >
                        Open workspace
                        <ArrowRightIcon data-icon="inline-end" />
                      </Button>
                      <Button
                        size="icon"
                        variant="outline"
                        className="rounded-xl"
                        render={<Link href={`/view/${p.slug}`} target="_blank" rel="noreferrer" />}
                        nativeButton={false}
                        aria-label={`View ${p.title} customer page`}
                        title="View customer page"
                      >
                        <EyeIcon />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<Button size="icon" variant="ghost" className="rounded-xl" aria-label={`More actions for ${p.title}`} />}
                        >
                          <MoreVerticalIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuGroup>
                            <DropdownMenuItem onClick={() => copyShareLink(p.slug)}>
                              <CopyIcon />
                              Copy customer link
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleToggleStatus(p)}>
                              <GlobeIcon />
                              {p.status === "published" ? "Unpublish to draft" : "Publish live"}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => handleDuplicate(p)}>
                              <PlusIcon />
                              Duplicate project
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                          <DropdownMenuSeparator />
                          <DropdownMenuGroup>
                            <DropdownMenuItem variant="destructive" onClick={() => setDeleteTarget(p)}>
                              <Trash2Icon />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </footer>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </main>

      <NewProjectDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        onCreated={(created) => router.push(`/admin/projects/${created.slug}`)}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete &ldquo;{deleteTarget?.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the project and all floor plans. Customer view links will stop working.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete project</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
