"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  BotIcon,
  BoxIcon,
  CheckCircle2Icon,
  DownloadIcon,
  EyeIcon,
  FileTextIcon,
  GlobeIcon,
  LayersIcon,
  MoreVerticalIcon,
  PlugZapIcon,
  PrinterIcon,
  RotateCcwIcon,
  RulerIcon,
  XCircleIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"

import { AIChatPanel } from "@/components/ai-chat-panel"
import { AreaInspector } from "@/components/area-inspector"
import { BlueprintPrintSheet } from "@/components/blueprint-print-sheet"
import { FloorPlan2D } from "@/components/floor-plan-2d"
import type { CameraPreset, ViewLevelMode } from "@/components/floor-plan-3d"
import { MCPConnectDialog } from "@/components/mcp-connect-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { FACING_LABELS, formatArea, formatDimensions } from "@/lib/measurements"
import { ROOM_TYPE_MAP } from "@/lib/room-catalog"
import type {
  AreaUnit,
  BrandingConfig,
  PlanAnalysisResponse,
  ProjectRecord,
  ValidationIssue,
} from "@/lib/plan-types"
import { cn } from "@/lib/utils"

const FloorPlan3D = dynamic(
  () => import("@/components/floor-plan-3d").then((m) => m.FloorPlan3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-muted/30">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner /> Loading 3D model…
        </div>
      </div>
    ),
  }
)

type PreviewPane = "2d" | "3d" | "split" | "areas"
type RightTab = "chat" | "checks"
type MobileView = "plan" | "assistant" | "checks"

interface ProjectMetaState {
  title: string
  subtitle: string
  bhkLabel: string
  location: string
  description: string
}

function floorLabel(index: number, name: string) {
  return index === 0 ? "Ground" : index === 1 ? "First" : name
}

function findSelectedSpace(plan: ProjectRecord["plan_data"] | null, roomId: string | null) {
  if (!plan || !roomId) return null
  for (const floor of plan.floors) {
    const space = floor.built_up_area.spaces.find((item) => item.id === roomId)
    if (space) return { floor, space }
  }
  return null
}

function copyText(text: string, success: string) {
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(success))
    .catch(() => toast.info(text))
}

function WorkspaceSkeleton() {
  return (
    <div className="studio-backdrop flex h-dvh flex-col overflow-hidden">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b bg-background/80 px-4">
        <Skeleton className="size-8 rounded-xl" />
        <Skeleton className="h-4 w-48" />
        <div className="ml-auto hidden items-center gap-2 sm:flex">
          <Skeleton className="h-8 w-24 rounded-xl" />
          <Skeleton className="h-8 w-24 rounded-xl" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="workspace-canvas flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-xs text-muted-foreground">
            <Spinner />
            Preparing the review workspace…
          </div>
        </div>
        <aside className="hidden w-[390px] shrink-0 border-l bg-card p-4 lg:flex lg:flex-col lg:gap-3">
          <Skeleton className="h-9 w-48 rounded-xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </aside>
      </div>
    </div>
  )
}

export default function AdminReviewWorkspacePage() {
  const params = useParams<{ slug: string }>()
  const router = useRouter()
  const slug = params.slug

  const [loading, setLoading] = React.useState(true)
  const [project, setProject] = React.useState<ProjectRecord | null>(null)
  const [analysis, setAnalysis] = React.useState<PlanAnalysisResponse | null>(null)
  const [meta, setMeta] = React.useState<ProjectMetaState>({
    title: "",
    subtitle: "",
    bhkLabel: "",
    location: "",
    description: "",
  })
  const [branding, setBranding] = React.useState<BrandingConfig>({})
  const [liveConnected, setLiveConnected] = React.useState(false)

  const [previewPane, setPreviewPane] = React.useState<PreviewPane>("3d")
  const [levelMode, setLevelMode] = React.useState<ViewLevelMode>("all")
  const [cutaway, setCutaway] = React.useState(true)
  const [showLabels, setShowLabels] = React.useState(true)
  const [unit, setUnit] = React.useState<AreaUnit>("sqft")
  const [selection, setSelection] = React.useState<{ floorId: string | null; roomId: string | null }>({
    floorId: null,
    roomId: null,
  })
  const [focusRoom, setFocusRoom] = React.useState<{ floorId: string; roomId: string; seq: number } | null>(null)
  const [cameraRequest, setCameraRequest] = React.useState<{ preset: CameraPreset; seq: number } | null>(null)

  const [rightTab, setRightTab] = React.useState<RightTab>("chat")
  const [mobileView, setMobileView] = React.useState<MobileView>("plan")

  const [metaOpen, setMetaOpen] = React.useState(false)
  const [mcpOpen, setMcpOpen] = React.useState(false)
  const [blueprintOpen, setBlueprintOpen] = React.useState(false)
  const [savingMeta, setSavingMeta] = React.useState(false)
  const [savingLive, setSavingLive] = React.useState(false)

  const projectRef = React.useRef<ProjectRecord | null>(null)
  React.useEffect(() => {
    projectRef.current = project
  }, [project])

  const refreshAnalysis = React.useCallback((targetSlug: string) => {
    api
      .getProjectAnalysis(targetSlug)
      .then((res) => setAnalysis(res))
      .catch(() => null)
  }, [])

  const syncProject = React.useCallback(
    (data: ProjectRecord) => {
      setProject(data)
      setMeta({
        title: data.title,
        subtitle: data.subtitle,
        bhkLabel: data.bhk_label,
        location: data.location,
        description: data.description,
      })
      setBranding(data.plan_data.branding ?? {})
      setSelection((prev) => {
        const floorId = data.plan_data.floors.some((floor) => floor.id === prev.floorId)
          ? prev.floorId
          : data.plan_data.floors[0]?.id ?? null
        const roomExists = data.plan_data.floors.some((floor) =>
          floor.built_up_area.spaces.some((space) => space.id === prev.roomId)
        )
        return { floorId, roomId: roomExists ? prev.roomId : null }
      })
      refreshAnalysis(data.slug)
    },
    [refreshAnalysis]
  )

  const syncRef = React.useRef(syncProject)
  React.useEffect(() => {
    syncRef.current = syncProject
  })

  // Initial load + auth gate.
  React.useEffect(() => {
    let active = true
    async function init() {
      try {
        const me = await api.getAuth()
        if (!me.authenticated) {
          router.replace("/admin/login")
          return
        }
        const data = await api.getProject(slug)
        if (!active) return
        syncRef.current(data)
        setSelection({
          floorId: data.plan_data.floors[0]?.id ?? null,
          roomId: null,
        })
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load project")
        router.replace("/admin")
      } finally {
        if (active) setLoading(false)
      }
    }
    init()
    return () => {
      active = false
    }
  }, [slug, router])

  // Live sync from the AI chat / MCP tools / stdio MCP watcher.
  React.useEffect(() => {
    if (loading || !slug) return
    const es = new EventSource(api.getProjectEventsUrl(slug), { withCredentials: true })
    es.onopen = () => setLiveConnected(true)
    es.onerror = () => setLiveConnected(false)
    es.addEventListener("connected", () => setLiveConnected(true))
    es.addEventListener("plan_updated", (evt: MessageEvent) => {
      let payload: { source?: string; updated_at?: string } = {}
      try {
        payload = JSON.parse(evt.data) as { source?: string; updated_at?: string }
      } catch {
        // Ignore malformed event payloads.
      }
      const updatedAt = payload.updated_at ?? ""
      if (updatedAt && updatedAt === projectRef.current?.updated_at) return
      const sourceLabel =
        payload.source === "mcp_stdio" ? "MCP (stdio)" : payload.source === "mcp" ? "MCP" : "the AI agent"
      api
        .getProject(slug)
        .then((fresh) => {
          if (fresh.updated_at === projectRef.current?.updated_at) return
          syncRef.current(fresh)
          toast.info(`Plan synced from ${sourceLabel}`)
        })
        .catch(() => null)
    })
    return () => {
      setLiveConnected(false)
      es.close()
    }
  }, [slug, loading])

  const plan = project?.plan_data ?? null

  const errorSpaceIds = React.useMemo(() => {
    const ids = new Set<string>()
    for (const issue of project?.validation.issues ?? []) {
      if (issue.severity === "error" && issue.space_id) ids.add(issue.space_id)
    }
    return ids
  }, [project])

  const selectedSpaceInfo = findSelectedSpace(plan, selection.roomId)

  let active2dFloorIdx = 0
  if (plan) {
    if (levelMode !== "all" && levelMode !== "exploded") {
      active2dFloorIdx = Math.max(0, plan.floors.findIndex((floor) => floor.id === levelMode))
    } else if (selection.floorId) {
      active2dFloorIdx = Math.max(0, plan.floors.findIndex((floor) => floor.id === selection.floorId))
    }
  }

  const active2dFloor = plan?.floors[active2dFloorIdx] ?? plan?.floors[0] ?? null

  const clearSelection = () => {
    setSelection((prev) => ({ ...prev, roomId: null }))
  }

  const handleSelectRoom = (floorId: string, roomId: string) => {
    setSelection({ floorId, roomId })
    if (levelMode !== "all" && levelMode !== "exploded" && levelMode !== floorId) {
      setLevelMode(floorId)
    }
    setFocusRoom((prev) => ({ floorId, roomId, seq: (prev?.seq ?? 0) + 1 }))
  }

  const handleSelectIssue = (issue: ValidationIssue) => {
    if (issue.floor_id) {
      setSelection((prev) => ({ floorId: issue.floor_id!, roomId: issue.space_id ?? prev.roomId }))
      if (levelMode !== "all" && levelMode !== "exploded" && levelMode !== issue.floor_id) {
        setLevelMode(issue.floor_id)
      }
    }
    if (issue.space_id && issue.floor_id) {
      setFocusRoom((prev) => ({
        floorId: issue.floor_id!,
        roomId: issue.space_id!,
        seq: (prev?.seq ?? 0) + 1,
      }))
    }
    if (previewPane === "areas") setPreviewPane("3d")
    setMobileView("plan")
  }

  const handleProjectUpdated = React.useCallback(
    (updated: ProjectRecord) => {
      syncRef.current(updated)
    },
    []
  )

  const handleToggleLive = async () => {
    if (!project) return
    const next = project.status === "published" ? "draft" : "published"
    setSavingLive(true)
    try {
      const updated = await api.updateProject(project.slug, { status: next })
      syncRef.current(updated)
      toast.success(next === "published" ? "Published to customer showcase" : "Moved back to draft")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update status")
    } finally {
      setSavingLive(false)
    }
  }

  const openSettings = () => {
    if (!project) return
    setMeta({
      title: project.title,
      subtitle: project.subtitle,
      bhkLabel: project.bhk_label,
      location: project.location,
      description: project.description,
    })
    setBranding(project.plan_data.branding ?? {})
    setMetaOpen(true)
  }

  const handleSaveMeta = async () => {
    if (!project) return
    if (meta.title.trim().length < 2) {
      toast.error("Project title must be at least 2 characters.")
      return
    }
    setSavingMeta(true)
    try {
      const cleanBranding = Object.fromEntries(
        Object.entries(branding).filter(([, value]) => typeof value === "string" && value.trim().length > 0)
      ) as BrandingConfig
      const updated = await api.updateProject(project.slug, {
        title: meta.title.trim(),
        subtitle: meta.subtitle.trim(),
        bhk_label: meta.bhkLabel.trim() || project.bhk_label,
        location: meta.location.trim(),
        description: meta.description.trim(),
        plan_data: {
          ...project.plan_data,
          branding: Object.keys(cleanBranding).length > 0 ? cleanBranding : null,
        },
      })
      syncRef.current(updated)
      setMetaOpen(false)
      toast.success("Project details saved")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save project details")
    } finally {
      setSavingMeta(false)
    }
  }

  const handleExportDxf = () => {
    if (!project) return
    const a = document.createElement("a")
    a.href = api.getDxfExportUrl(project.slug)
    a.download = `${project.slug}.dxf`
    document.body.appendChild(a)
    a.click()
    a.remove()
    toast.success(`Exported layered AutoCAD ${project.slug}.dxf`)
  }

  const handleResetView = () => {
    setCameraRequest((prev) => ({ preset: "reset", seq: (prev?.seq ?? 0) + 1 }))
  }

  const setPreview = (next: PreviewPane) => {
    setPreviewPane(next)
    if (next !== "areas" && next !== "3d") {
      const floor = active2dFloor
      if (floor && (levelMode === "all" || levelMode === "exploded")) {
        setLevelMode(floor.id)
      }
    }
  }

  if (loading || !project || !plan) return <WorkspaceSkeleton />

  const traced = plan.floors.some((floor) => floor.traced)
  const validation = project.validation
  const issues = validation.issues
  const errorCount = validation.error_count
  const warningCount = validation.warning_count
  const floorCount = plan.floors.length
  const published = project.status === "published"
  const facingLabel = FACING_LABELS[plan.plot.facing] ?? plan.plot.facing

  return (
    <div className="studio-backdrop flex h-dvh flex-col overflow-hidden">
      {/* Compact workspace top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/85 px-2.5 backdrop-blur-xl sm:px-4 lg:px-5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <Button
            variant="ghost"
            size="icon"
            className="size-9 rounded-xl"
            render={<Link href="/admin" />}
            nativeButton={false}
            aria-label="Back to Studio projects"
          >
            <ArrowLeftIcon />
          </Button>
          <nav aria-label="Breadcrumbs" className="studio-breadcrumbs hidden min-w-0 text-xs text-muted-foreground md:block">
            <ol>
              <li>
                <Link href="/admin" className="rounded-sm px-1 py-0.5 hover:text-foreground">Studio</Link>
              </li>
              <li>
                <Link href="/admin" className="rounded-sm px-1 py-0.5 hover:text-foreground">Projects</Link>
              </li>
              <li className="min-w-0">
                <Link
                  href={`/admin/projects/${project.slug}`}
                  aria-current="page"
                  className="block max-w-[28ch] truncate rounded-sm px-1 py-0.5 font-semibold text-foreground xl:max-w-[42ch]"
                >
                  {project.title}
                </Link>
              </li>
            </ol>
          </nav>
          <div className="flex min-w-0 flex-col leading-tight md:hidden">
            <span className="max-w-[46vw] truncate text-sm font-semibold tracking-tight">{project.title}</span>
            <span className="max-w-[46vw] truncate text-[10px] text-muted-foreground">
              {project.bhk_label} · {floorCount} floor{floorCount === 1 ? "" : "s"} · {published ? "Live" : "Draft"}
            </span>
          </div>
          <Badge
            variant={published ? "default" : "secondary"}
            className="hidden rounded-full px-2.5 sm:inline-flex"
          >
            <span className={cn("mr-1 size-1.5 rounded-full", published ? "bg-emerald-400" : "bg-muted-foreground/50")} />
            {published ? "Live" : "Draft"}
          </Badge>
          <Badge variant="outline" className="hidden rounded-full bg-card/70 text-[10px] xl:inline-flex">
            {traced ? "Traced drawing" : "AI-managed plan"}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            size="sm"
            variant={published ? "secondary" : "default"}
            className="h-9 rounded-xl px-2.5 sm:px-3"
            disabled={savingLive}
            onClick={() => void handleToggleLive()}
            aria-label={published ? "Unpublish from customer showcase" : "Publish to customer showcase"}
            title={published ? "Unpublish from the customer showcase" : "Publish a view-only customer link"}
          >
            {savingLive ? <Spinner data-icon="inline-start" /> : <GlobeIcon data-icon="inline-start" />}
            <span className="hidden sm:inline">{published ? "Unpublish" : "Publish"}</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-9 rounded-xl px-2.5 sm:px-3"
            render={<Link href={`/view/${project.slug}`} target="_blank" rel="noreferrer" />}
            nativeButton={false}
            aria-label="Open customer viewer"
            title="Open customer view in a new tab"
          >
            <EyeIcon data-icon="inline-start" />
            <span className="hidden md:inline">Viewer</span>
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-9 rounded-xl"
                  aria-label="Project actions and exports"
                />
              }
            >
              <MoreVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={openSettings}>
                  <FileTextIcon />
                  Project details &amp; branding
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => copyText(`${window.location.origin}/view/${project.slug}`, "Customer view-only link copied")}>
                  <EyeIcon />
                  Copy customer link
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setBlueprintOpen(true)}>
                  <PrinterIcon />
                  Print blueprint PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportDxf}>
                  <DownloadIcon />
                  Export AutoCAD DXF
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setMcpOpen(true)}>
                  <PlugZapIcon />
                  Connect AI client via MCP
                  <span className={cn("ml-auto size-1.5 rounded-full", liveConnected ? "bg-emerald-500" : "bg-muted-foreground/40")} />
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main read-only preview */}
        <main
          className={cn(
            "relative min-h-0 min-w-0 flex-1 flex-col",
            mobileView === "plan" ? "flex" : "hidden lg:flex"
          )}
        >
          {/* Preview toolbar */}
          <div className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background/70 px-3 py-2 backdrop-blur sm:px-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <ToggleGroup
                value={[levelMode]}
                onValueChange={(value) => {
                  if (!value[0]) return
                  setLevelMode(value[0])
                  if (value[0] !== "all" && value[0] !== "exploded") {
                    setSelection((prev) => ({ ...prev, floorId: value[0] }))
                  }
                }}
                variant="outline"
                size="sm"
                className="rounded-xl bg-card"
              >
                <ToggleGroupItem value="all" className="rounded-lg px-2.5 text-xs">All</ToggleGroupItem>
                {plan.floors.map((floor) => (
                  <ToggleGroupItem key={floor.id} value={floor.id} className="rounded-lg px-2.5 text-xs">
                    {floorLabel(floor.level_index, floor.name)}
                  </ToggleGroupItem>
                ))}
                {floorCount > 1 ? (
                  <ToggleGroupItem value="exploded" className="rounded-lg px-2.5 text-xs">Exploded</ToggleGroupItem>
                ) : null}
              </ToggleGroup>
            </div>

            <ToggleGroup
              value={[previewPane]}
              onValueChange={(value) => {
                const next = value[0] as PreviewPane | undefined
                if (next) setPreview(next)
              }}
              variant="outline"
              size="sm"
              className="rounded-xl bg-card"
            >
              <ToggleGroupItem value="3d" className="rounded-lg px-2.5 text-xs">
                <BoxIcon data-icon="inline-start" />3D
              </ToggleGroupItem>
              <ToggleGroupItem value="2d" className="rounded-lg px-2.5 text-xs">
                <LayersIcon data-icon="inline-start" />2D
              </ToggleGroupItem>
              <ToggleGroupItem value="split" className="hidden rounded-lg px-2.5 text-xs sm:inline-flex">Split</ToggleGroupItem>
              <ToggleGroupItem value="areas" className="rounded-lg px-2.5 text-xs">
                <RulerIcon data-icon="inline-start" />Areas
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="workspace-canvas relative min-h-0 flex-1 overflow-hidden">
            {previewPane === "areas" ? (
              <ScrollArea className="h-full">
                <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold tracking-tight">Areas &amp; dimensions</h2>
                      <p className="text-xs text-muted-foreground">Calculated from the current plan. Tap a room to locate it.</p>
                    </div>
                    <ToggleGroup
                      value={[unit]}
                      onValueChange={(value) => {
                        const next = value[0] as AreaUnit | undefined
                        if (next) setUnit(next)
                      }}
                      variant="outline"
                      size="sm"
                      className="rounded-xl bg-card"
                    >
                      <ToggleGroupItem value="sqft" className="rounded-lg text-xs">sq.ft</ToggleGroupItem>
                      <ToggleGroupItem value="sqyd" className="rounded-lg text-xs">gaj</ToggleGroupItem>
                      <ToggleGroupItem value="sqm" className="rounded-lg text-xs">m²</ToggleGroupItem>
                    </ToggleGroup>
                  </div>
                  <div className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5">
                    <AreaInspector
                      plan={plan}
                      unit={unit}
                      selectedRoomId={selection.roomId}
                      errorSpaceIds={errorSpaceIds}
                      activeFloorId={active2dFloor?.id ?? null}
                      onSelectRoom={handleSelectRoom}
                    />
                  </div>
                </div>
              </ScrollArea>
            ) : previewPane === "2d" ? (
              <div className="relative h-full w-full">
                {active2dFloor ? (
                  <FloorPlan2D
                    plan={plan}
                    floorIndex={active2dFloorIdx}
                    unit={unit}
                    selectedRoomId={selection.roomId}
                    errorSpaceIds={errorSpaceIds}
                    editable={false}
                    onSelectRoom={handleSelectRoom}
                    onDeselect={clearSelection}
                    className="h-full w-full"
                  />
                ) : null}
              </div>
            ) : previewPane === "split" ? (
              <div className="grid h-full grid-rows-2">
                <div className="relative min-h-0 border-b bg-white">
                  {active2dFloor ? (
                    <FloorPlan2D
                      plan={plan}
                      floorIndex={active2dFloorIdx}
                      unit={unit}
                      selectedRoomId={selection.roomId}
                      errorSpaceIds={errorSpaceIds}
                      editable={false}
                      onSelectRoom={handleSelectRoom}
                      onDeselect={clearSelection}
                      className="h-full w-full"
                    />
                  ) : null}
                </div>
                <div className="relative min-h-0">
                  <FloorPlan3D
                    projectSlug={slug}
                    plan={plan}
                    levelMode={levelMode}
                    cutaway={cutaway}
                    showLabels={showLabels}
                    unit={unit}
                    selectedRoomId={selection.roomId}
                    errorSpaceIds={errorSpaceIds}
                    cameraRequest={cameraRequest}
                    focusRoom={focusRoom}
                    onSelectRoom={handleSelectRoom}
                  />
                </div>
              </div>
            ) : (
              <div className="relative h-full w-full">
                <FloorPlan3D
                  projectSlug={slug}
                  plan={plan}
                  levelMode={levelMode}
                  cutaway={cutaway}
                  showLabels={showLabels}
                  unit={unit}
                  selectedRoomId={selection.roomId}
                  errorSpaceIds={errorSpaceIds}
                  cameraRequest={cameraRequest}
                  focusRoom={focusRoom}
                  onSelectRoom={handleSelectRoom}
                />
              </div>
            )}

            {/* Floating view controls (3D only) */}
            {(previewPane === "3d" || previewPane === "split") ? (
              <div className="pointer-events-auto absolute left-3 top-3 z-10 flex flex-wrap items-center justify-end gap-1.5 rounded-xl border bg-card/90 p-1.5 shadow-sm backdrop-blur">
                <Button size="xs" variant="ghost" className="rounded-lg text-[11px]"
                  onClick={() => {
                    setFocusRoom(null)
                    setCameraRequest(prev => ({preset:"top",seq:(prev?.seq ?? 0)+1}))
                  }}>Top</Button>
                <Button
                  size="xs"
                  variant={cutaway ? "secondary" : "ghost"}
                  className="rounded-lg text-[11px]"
                  onClick={() => setCutaway((v) => !v)}
                  aria-pressed={cutaway}
                >
                  Cutaway
                </Button>
                <Button
                  size="xs"
                  variant={showLabels ? "secondary" : "ghost"}
                  className="rounded-lg text-[11px]"
                  onClick={() => setShowLabels((v) => !v)}
                  aria-pressed={showLabels}
                >
                  Labels
                </Button>
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="rounded-lg"
                  onClick={handleResetView}
                  aria-label="Reset camera view"
                  title="Reset camera view"
                >
                  <RotateCcwIcon />
                </Button>
              </div>
            ) : null}

            {/* Read-only room summary — no editable inspector in Studio */}
            {selectedSpaceInfo && previewPane !== "areas" ? (
              <div className="pointer-events-auto absolute bottom-3 left-3 z-10 w-[min(18rem,calc(100%-1.5rem))] rounded-2xl border bg-card/95 p-3.5 shadow-[0_18px_45px_-25px_rgba(0,0,0,0.55)] backdrop-blur">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      {selectedSpaceInfo.floor.name}
                    </div>
                    <h3 className="truncate text-sm font-semibold tracking-tight">{selectedSpaceInfo.space.name}</h3>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    className="-mr-1 -mt-1 rounded-lg"
                    onClick={clearSelection}
                    aria-label="Close room summary"
                  >
                    <XIcon />
                  </Button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-muted/50 px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">Dimensions</div>
                    <div className="mt-0.5 font-semibold tabular-nums">
                      {formatDimensions(selectedSpaceInfo.space.size.width_ft, selectedSpaceInfo.space.size.length_ft)}
                    </div>
                  </div>
                  <div className="rounded-xl bg-muted/50 px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">Floor area</div>
                    <div className="mt-0.5 font-semibold tabular-nums">
                      {formatArea(selectedSpaceInfo.space.size.width_ft * selectedSpaceInfo.space.size.length_ft, unit)}
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="rounded-full text-[10px] font-normal">
                    {ROOM_TYPE_MAP[selectedSpaceInfo.space.type]?.label ?? selectedSpaceInfo.space.type}
                  </Badge>
                  <Badge variant="outline" className="rounded-full text-[10px] font-normal">
                    {selectedSpaceInfo.space.doors.length + selectedSpaceInfo.space.windows.length} openings
                  </Badge>
                  <Badge variant="outline" className="rounded-full text-[10px] font-normal">
                    {selectedSpaceInfo.space.furniture.length} furniture items
                  </Badge>
                </div>
              </div>
            ) : null}
          </div>
        </main>

        {/* AI Assistant + read-only plan checks */}
        <aside
          className={cn(
            "min-h-0 shrink-0 flex-col border-l bg-card",
            mobileView !== "plan" ? "flex w-full" : "hidden",
            "lg:flex lg:w-[380px] xl:w-[420px]"
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted/20 px-2.5 py-2">
            <ToggleGroup
              value={[rightTab]}
              onValueChange={(value) => {
                const next = value[0] as RightTab | undefined
                if (!next) return
                setRightTab(next)
                setMobileView(next === "checks" ? "checks" : "assistant")
              }}
              variant="outline"
              size="sm"
              className="rounded-xl bg-card"
            >
              <ToggleGroupItem value="chat" className="rounded-lg px-3 text-xs">
                <BotIcon data-icon="inline-start" />
                Assistant
              </ToggleGroupItem>
              <ToggleGroupItem value="checks" className="rounded-lg px-3 text-xs">
                {errorCount > 0 ? (
                  <XCircleIcon data-icon="inline-start" className="text-destructive" />
                ) : (
                  <CheckCircle2Icon data-icon="inline-start" className="text-emerald-600" />
                )}
                Checks
                {errorCount + warningCount > 0 ? (
                  <span className="ml-1 rounded-full bg-muted px-1.5 text-[10px] tabular-nums">
                    {errorCount + warningCount}
                  </span>
                ) : null}
              </ToggleGroupItem>
            </ToggleGroup>
            <span
              className="hidden items-center gap-1.5 pr-1 text-[11px] text-muted-foreground sm:flex"
              title={liveConnected ? "Live updates from AI and MCP are connected" : "Reconnecting to live updates"}
            >
              <span className={cn("size-1.5 rounded-full", liveConnected ? "bg-emerald-500" : "bg-muted-foreground/40")} />
              {liveConnected ? "Live" : "Offline"}
            </span>
          </div>

          <div className={cn("min-h-0 flex-1 flex-col", rightTab === "chat" ? "flex" : "hidden")}>
            <AIChatPanel
              slug={project.slug}
              currentPlan={plan}
              dirty={false}
              onProjectUpdated={handleProjectUpdated}
            />
          </div>

          <div className={cn("min-h-0 flex-1", rightTab === "checks" ? "block" : "hidden")}>
            <ScrollArea className="h-full">
              <div className="flex flex-col gap-4 p-4">
                <div className="flex items-start gap-3 rounded-2xl border bg-background p-3.5">
                  <div
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl",
                      errorCount > 0
                        ? "bg-destructive/10 text-destructive"
                        : warningCount > 0
                          ? "bg-[var(--brand-brass)]/15 text-[var(--brand-brass)]"
                          : "bg-emerald-500/10 text-emerald-600"
                    )}
                  >
                    {errorCount > 0 ? (
                      <XCircleIcon className="size-4" />
                    ) : warningCount > 0 ? (
                      <AlertTriangleIcon className="size-4" />
                    ) : (
                      <CheckCircle2Icon className="size-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold tracking-tight">Plan health</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {errorCount > 0
                        ? `${errorCount} blocking error${errorCount === 1 ? "" : "s"}${warningCount > 0 ? ` and ${warningCount} warning${warningCount === 1 ? "" : "s"}` : ""} to review with the AI.`
                        : warningCount > 0
                          ? `No blocking errors. ${warningCount} advisory warning${warningCount === 1 ? "" : "s"} to check.`
                          : "Every automated check passed for geometry, openings, connectivity and ventilation."}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge variant={errorCount > 0 ? "destructive" : "secondary"} className="rounded-full text-[10px]">
                        {errorCount} error{errorCount === 1 ? "" : "s"}
                      </Badge>
                      <Badge variant="outline" className="rounded-full text-[10px]">
                        {warningCount} warning{warningCount === 1 ? "" : "s"}
                      </Badge>
                    </div>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl border bg-background p-3">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Built-up</dt>
                    <dd className="mt-0.5 text-sm font-semibold tabular-nums">{formatArea(validation.areas.total_built_up_sqft, unit)}</dd>
                  </div>
                  <div className="rounded-xl border bg-background p-3">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Carpet</dt>
                    <dd className="mt-0.5 text-sm font-semibold tabular-nums">{formatArea(validation.areas.total_carpet_sqft, unit)}</dd>
                  </div>
                  <div className="rounded-xl border bg-background p-3">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Plot</dt>
                    <dd className="mt-0.5 text-sm font-semibold tabular-nums">{formatArea(plan.plot.width_ft * plan.plot.length_ft, unit)}</dd>
                  </div>
                  <div className="rounded-xl border bg-background p-3">
                    <dt className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Facing · road</dt>
                    <dd className="mt-0.5 text-sm font-semibold">{facingLabel} · {plan.plot.road.width_ft}&apos;</dd>
                  </div>
                </dl>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <h3 className="text-xs font-semibold">Review notes</h3>
                    <span className="text-[10px] text-muted-foreground">Tap a note to locate it</span>
                  </div>
                  {issues.length === 0 ? (
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-3 text-xs text-muted-foreground">
                      All checks passed. Nothing needs attention.
                    </div>
                  ) : (
                    issues.map((issue, index) => (
                      <button
                        key={`${issue.code}-${index}`}
                        type="button"
                        onClick={() => handleSelectIssue(issue)}
                        className={cn(
                          "group flex w-full flex-col gap-1.5 rounded-xl border p-3 text-left text-xs transition-colors",
                          issue.severity === "error"
                            ? "border-destructive/25 bg-destructive/5 hover:border-destructive/45"
                            : "border-[var(--brand-brass)]/25 bg-[var(--brand-brass)]/5 hover:border-[var(--brand-brass)]/50"
                        )}
                      >
                        <div className="flex items-center gap-2">
                          {issue.severity === "error" ? (
                            <XCircleIcon className="size-3.5 shrink-0 text-destructive" />
                          ) : (
                            <AlertTriangleIcon className="size-3.5 shrink-0 text-[var(--brand-brass)]" />
                          )}
                          <span className="font-mono text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {issue.code.replaceAll("_", " ")}
                          </span>
                        </div>
                        <span className="leading-relaxed text-foreground">{issue.message}</span>
                        {issue.suggestion ? (
                          <span className="text-[11px] leading-relaxed text-muted-foreground">
                            Fix direction: {issue.suggestion}
                          </span>
                        ) : null}
                      </button>
                    ))
                  )}
                  <p className="px-0.5 text-[11px] leading-relaxed text-muted-foreground">
                    Ask the assistant to resolve any note. It can update the model and rerun checks directly.
                  </p>
                </div>

                {analysis ? (
                  <div className="rounded-2xl border bg-background p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-semibold">Vastu snapshot</h3>
                        <p className="text-[10px] text-muted-foreground">Orientation &amp; planning review</p>
                      </div>
                      <Badge variant="secondary" className="rounded-full tabular-nums">
                        {analysis.vastu.score}/{analysis.vastu.max_score} · {analysis.vastu.grade}
                      </Badge>
                    </div>
                    <div className="mt-3 flex flex-col gap-1.5">
                      {analysis.vastu.checks.slice(0, 4).map((check) => (
                        <div key={check.id} className="flex items-start gap-2 text-[11px] leading-relaxed">
                          <span
                            className={cn(
                              "mt-1 size-1.5 shrink-0 rounded-full",
                              check.status === "pass" ? "bg-emerald-500" : check.status === "advisory" ? "bg-[var(--brand-brass)]" : "bg-muted-foreground/35"
                            )}
                          />
                          <span className="text-muted-foreground">
                            <span className="font-medium text-foreground">{check.title}:</span> {check.detail}
                          </span>
                        </div>
                      ))}
                    </div>
                    <Separator className="my-3" />
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      Indicative cost tiers
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                      {analysis.cost_tiers.map((tier) => (
                        <div key={tier.tier} className="rounded-lg bg-muted/40 px-1.5 py-2">
                          <div className="truncate text-[10px] capitalize text-muted-foreground">{tier.tier}</div>
                          <div className="mt-0.5 text-xs font-semibold tabular-nums">₹{tier.estimated_lakhs.toFixed(1)} L</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </ScrollArea>
          </div>
        </aside>
      </div>

      {/* Mobile workspace navigation */}
      <footer className="flex shrink-0 items-center gap-1 border-t bg-card/95 p-1.5 backdrop-blur lg:hidden">
        {(
          [
            { id: "plan", label: "Plan", icon: BoxIcon },
            { id: "assistant", label: "Assistant", icon: BotIcon },
            { id: "checks", label: "Checks", icon: CheckCircle2Icon },
          ] as const
        ).map((item) => {
          const active = mobileView === item.id
          return (
            <Button
              key={item.id}
              type="button"
              size="sm"
              variant={active ? "secondary" : "ghost"}
              className="h-11 flex-1 rounded-xl text-xs"
              aria-pressed={active}
              onClick={() => {
                setMobileView(item.id)
                if (item.id === "assistant") setRightTab("chat")
                if (item.id === "checks") setRightTab("checks")
              }}
            >
              <item.icon data-icon="inline-start" />
              {item.label}
              {item.id === "checks" && errorCount > 0 ? (
                <span className="ml-0.5 rounded-full bg-destructive px-1.5 text-[10px] text-white tabular-nums">
                  {errorCount}
                </span>
              ) : null}
            </Button>
          )
        })}
      </footer>

      {/* Read-only project details & branding */}
      <Dialog open={metaOpen} onOpenChange={setMetaOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-lg">
          <div className="border-b bg-muted/25 px-5 py-4 pr-12">
            <DialogHeader>
              <DialogTitle>Project details &amp; branding</DialogTitle>
              <DialogDescription>
                Showcase information and builder title-block details shown on the viewer and PDF.
              </DialogDescription>
            </DialogHeader>
          </div>
          <ScrollArea className="max-h-[68dvh]">
            <div className="px-5 py-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="ws-title">Project title</FieldLabel>
                  <Input
                    id="ws-title"
                    value={meta.title}
                    onChange={(e) => setMeta((m) => ({ ...m, title: e.target.value }))}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="ws-sub">Subtitle</FieldLabel>
                  <Input
                    id="ws-sub"
                    placeholder="e.g., 55' × 18' East-facing residence"
                    value={meta.subtitle}
                    onChange={(e) => setMeta((m) => ({ ...m, subtitle: e.target.value }))}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel htmlFor="ws-bhk">Configuration</FieldLabel>
                    <Input
                      id="ws-bhk"
                      value={meta.bhkLabel}
                      onChange={(e) => setMeta((m) => ({ ...m, bhkLabel: e.target.value }))}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="ws-loc">City / location</FieldLabel>
                    <Input
                      id="ws-loc"
                      value={meta.location}
                      onChange={(e) => setMeta((m) => ({ ...m, location: e.target.value }))}
                    />
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="ws-desc">Client description</FieldLabel>
                  <Textarea
                    id="ws-desc"
                    rows={2}
                    value={meta.description}
                    onChange={(e) => setMeta((m) => ({ ...m, description: e.target.value }))}
                  />
                </Field>

                <details className="group rounded-xl border bg-muted/20 p-3 open:bg-card">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold [&::-webkit-details-marker]:hidden">
                    White-label builder branding
                    <span className="text-[11px] font-normal text-muted-foreground group-open:hidden">Optional</span>
                  </summary>
                  <div className="mt-4 flex flex-col gap-3">
                    <div className="grid grid-cols-2 gap-3">
                      <Field>
                        <FieldLabel htmlFor="ws-company">Company name</FieldLabel>
                        <Input
                          id="ws-company"
                          placeholder="Apex Civil & Builders"
                          value={branding.company_name ?? ""}
                          onChange={(e) => setBranding((b) => ({ ...b, company_name: e.target.value }))}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="ws-prepared">Prepared by</FieldLabel>
                        <Input
                          id="ws-prepared"
                          placeholder="Jayanth — OneInfra"
                          value={branding.prepared_by ?? ""}
                          onChange={(e) => setBranding((b) => ({ ...b, prepared_by: e.target.value }))}
                        />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel htmlFor="ws-tagline">Company tagline</FieldLabel>
                      <Input
                        id="ws-tagline"
                        placeholder="Turnkey residential construction & 3D design"
                        value={branding.tagline ?? ""}
                        onChange={(e) => setBranding((b) => ({ ...b, tagline: e.target.value }))}
                      />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                      <Field>
                        <FieldLabel htmlFor="ws-phone">Phone</FieldLabel>
                        <Input
                          id="ws-phone"
                          placeholder="+91 98765 43210"
                          value={branding.phone ?? ""}
                          onChange={(e) => setBranding((b) => ({ ...b, phone: e.target.value }))}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="ws-email">Email</FieldLabel>
                        <Input
                          id="ws-email"
                          placeholder="plans@company.com"
                          value={branding.email ?? ""}
                          onChange={(e) => setBranding((b) => ({ ...b, email: e.target.value }))}
                        />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel htmlFor="ws-logo">Logo URL <span className="font-normal text-muted-foreground">(optional)</span></FieldLabel>
                      <Input
                        id="ws-logo"
                        placeholder="https://…"
                        value={branding.logo_url ?? ""}
                        onChange={(e) => setBranding((b) => ({ ...b, logo_url: e.target.value }))}
                      />
                    </Field>
                  </div>
                </details>
              </FieldGroup>
            </div>
          </ScrollArea>
          <DialogFooter className="border-t bg-muted/20 px-5 py-3.5">
            <Button variant="ghost" onClick={() => setMetaOpen(false)}>Cancel</Button>
            <Button onClick={() => void handleSaveMeta()} disabled={savingMeta}>
              {savingMeta ? <Spinner data-icon="inline-start" /> : null}
              Save details
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MCPConnectDialog
        open={mcpOpen}
        onOpenChange={setMcpOpen}
        currentSlug={project.slug}
        liveConnected={liveConnected}
      />

      <BlueprintPrintSheet
        open={blueprintOpen}
        onOpenChange={setBlueprintOpen}
        slug={project.slug}
        title={meta.title || project.title}
        subtitle={meta.subtitle}
        location={meta.location}
        bhkLabel={meta.bhkLabel}
        plan={plan}
      />
    </div>
  )
}
