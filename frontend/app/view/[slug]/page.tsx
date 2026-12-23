"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useParams } from "next/navigation"
import {
  ArrowLeftIcon,
  BoxIcon,
  Building2Icon,
  CompassIcon,
  EyeIcon,
  LayersIcon,
  ListTreeIcon,
  MailIcon,
  PanelRightIcon,
  PhoneIcon,
  PrinterIcon,
  RouteIcon,
  ScissorsIcon,
  Share2Icon,
  TagIcon,
} from "lucide-react"
import { toast } from "sonner"

import { AreaInspector } from "@/components/area-inspector"
import { BlueprintPrintSheet } from "@/components/blueprint-print-sheet"
import { FloorPlan2D } from "@/components/floor-plan-2d"
import type { CameraPreset, ViewLevelMode } from "@/components/floor-plan-3d"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { FACING_LABELS, formatArea, formatDimensions } from "@/lib/measurements"
import type { AreaUnit, Facing, ProjectRecord } from "@/lib/plan-types"

const FloorPlan3D = dynamic(
  () => import("@/components/floor-plan-3d").then((m) => m.FloorPlan3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-muted/40">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner />
          Loading 3D view...
        </div>
      </div>
    ),
  }
)

type DisplayMode = "3d" | "split" | "2d"

export default function CustomerViewPage() {
  const params = useParams<{ slug: string }>()
  const slug = params.slug

  const [loadState, setLoadState] = React.useState<{
    slug: string | null
    project: ProjectRecord | null
    error: string | null
  }>({ slug: null, project: null, error: null })

  const [displayMode, setDisplayMode] = React.useState<DisplayMode>("3d")
  const [levelMode, setLevelMode] = React.useState<ViewLevelMode>("all")
  const [cutaway, setCutaway] = React.useState(true)
  const [showLabels, setShowLabels] = React.useState(true)
  const [unit, setUnit] = React.useState<AreaUnit>("sqft")
  const [inspectorOpen, setInspectorOpen] = React.useState(true)
  const [mobileSheetOpen, setMobileSheetOpen] = React.useState(false)
  const [blueprintOpen, setBlueprintOpen] = React.useState(false)

  const [selectedRoomId, setSelectedRoomId] = React.useState<string | null>(null)
  const [cameraRequest, setCameraRequest] = React.useState<{ preset: CameraPreset; seq: number } | null>(null)
  const [focusRoom, setFocusRoom] = React.useState<{ floorId: string; roomId: string; seq: number } | null>(null)

  React.useEffect(() => {
    if (!slug) return
    let active = true
    api
      .getProject(slug)
      .then((data) => {
        if (!active) return
        const query = new URLSearchParams(window.location.search)
        const floor = data.plan_data.floors.find(f => f.id === query.get("floor"))
        if (floor) {
          setLevelMode(floor.id)
          setShowLabels(query.get("labels") !== "off")
          const room = floor.built_up_area.spaces.find(r => r.id === query.get("room"))
          if (room) setFocusRoom({ floorId: floor.id, roomId: room.id, seq: 1 })
          else if (query.get("camera") === "top") setCameraRequest({ preset: "top", seq: 1 })
        }
        setLoadState({ slug, project: data, error: null })
      })
      .catch((err) => {
        if (active) {
          setLoadState({
            slug,
            project: null,
            error: err instanceof Error ? err.message : "Plan not found",
          })
        }
      })
    return () => {
      active = false
    }
  }, [slug])

  const loading = loadState.slug !== slug
  const project = loading ? null : loadState.project
  const error = loading ? null : loadState.error

  const triggerPreset = (preset: CameraPreset) => {
    setFocusRoom(null)
    setCameraRequest((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }))
  }

  const handleSelectRoom = (floorId: string, roomId: string) => {
    setSelectedRoomId(roomId)
    if (levelMode !== "exploded" && levelMode !== floorId) {
      setLevelMode(floorId)
    }
    setFocusRoom((prev) => ({ floorId, roomId, seq: (prev?.seq ?? 0) + 1 }))
    setMobileSheetOpen(false)
  }

  const handleShare = async () => {
    const shareUrl = window.location.origin + window.location.pathname
    const shareTitle = project?.title ?? "3D Floor Plan"
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title: shareTitle,
          text: `Explore ${shareTitle} in 3D`,
          url: shareUrl,
        })
        return
      }
      await navigator.clipboard.writeText(shareUrl)
      toast.success("Customer view-only link copied!")
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return
      try {
        await navigator.clipboard.writeText(shareUrl)
        toast.success("Customer view-only link copied!")
      } catch {
        toast.info(shareUrl)
      }
    }
  }

  if (loading) {
    return (
      <div className="flex h-dvh flex-col">
        <div className="flex h-14 items-center gap-4 border-b px-4">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-48" />
        </div>
        <div className="flex flex-1 items-center justify-center"><Spinner /></div>
      </div>
    )
  }

  if (error || !project) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-xl font-semibold">{error || "Floor plan unavailable"}</h1>
        <p className="text-sm text-muted-foreground">This plan may be private or removed.</p>
        <Button render={<Link href="/" />} nativeButton={false}>
          <ArrowLeftIcon data-icon="inline-start" />
          Back to Showcase
        </Button>
      </div>
    )
  }

  const plan = project.plan_data
  const branding = plan.branding
  const active2dFloorIndex =
    levelMode !== "all" && levelMode !== "exploded"
      ? Math.max(0, plan.floors.findIndex((f) => f.id === levelMode))
      : 0

  const renderInspectorBody = () => (
    <div className="flex flex-col gap-4 p-4">
      <AreaInspector
        plan={plan}
        unit={unit}
        selectedRoomId={selectedRoomId}
        activeFloorId={levelMode === "all" || levelMode === "exploded" ? null : levelMode}
        onSelectRoom={handleSelectRoom}
      />

      {branding && (branding.company_name || branding.phone || branding.email || branding.prepared_by) ? (
        <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
          <div className="font-semibold text-foreground">
            {branding.company_name || "Prepared By"}
          </div>
          {branding.tagline ? (
            <p className="text-[11px] text-muted-foreground">{branding.tagline}</p>
          ) : null}
          {branding.phone ? (
            <a
              href={`tel:${branding.phone.replace(/\s+/g, "")}`}
              className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <PhoneIcon className="size-3.5" />
              <span>{branding.phone}</span>
            </a>
          ) : null}
          {branding.email ? (
            <a
              href={`mailto:${branding.email}`}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
            >
              <MailIcon className="size-3.5" />
              <span>{branding.email}</span>
            </a>
          ) : null}
          {branding.prepared_by ? (
            <div className="text-[10px] text-muted-foreground/80">
              Prepared by {branding.prepared_by}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {/* Mobile-First Responsive Header */}
      <header className="shrink-0 border-b bg-background/95 backdrop-blur">
        {/* Top Row: Title + Primary Customer Actions */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-2 sm:px-3">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon-sm"
              render={<Link href="/" />}
              nativeButton={false}
              aria-label="Back to gallery"
              className="shrink-0"
            >
              <ArrowLeftIcon />
            </Button>
            <Separator orientation="vertical" className="hidden h-6 sm:block" />
            {branding?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={branding.logo_url}
                alt={branding.company_name || "Builder Logo"}
                className="hidden h-7 w-auto shrink-0 rounded object-contain sm:block"
              />
            ) : null}
            <div className="flex min-w-0 flex-col leading-tight">
              <div className="flex items-center gap-1.5">
                {branding?.company_name ? (
                  <Badge variant="outline" className="hidden gap-1 border-primary/40 text-[10px] font-semibold text-primary sm:inline-flex">
                    <Building2Icon className="size-3" />
                    {branding.company_name}
                  </Badge>
                ) : null}
                <h1 className="truncate text-sm font-semibold">{project.title}</h1>
                <Badge variant="secondary" className="hidden md:inline-flex">
                  <EyeIcon data-icon="inline-start" />
                  View Only
                </Badge>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                <span className="truncate">
                  {formatDimensions(plan.plot.width_ft, plan.plot.length_ft)} ·{" "}
                  {formatArea(plan.plot.width_ft * plan.plot.length_ft, unit)}
                </span>
                <span className="hidden items-center gap-0.5 sm:inline-flex">
                  · <CompassIcon className="size-3" /> {FACING_LABELS[plan.plot.facing as Facing] ?? plan.plot.facing}
                </span>
                <span className="hidden items-center gap-0.5 lg:inline-flex">
                  · <RouteIcon className="size-3" /> {plan.plot.road.width_ft}&apos;W × {plan.plot.road.length_ft}&apos;L Road
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => setBlueprintOpen(true)}
              title="Print / Save Blueprint PDF"
              aria-label="Blueprint PDF"
            >
              <PrinterIcon data-icon="inline-start" />
              <span className="hidden sm:inline">PDF</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-8"
              onClick={handleShare}
              aria-label="Share floor plan"
            >
              <Share2Icon data-icon="inline-start" />
              <span className="hidden sm:inline">Share</span>
            </Button>

            {/* Keep the canvas full width on landscape phones. */}
            <Button
              variant="outline"
              size="sm"
              className="h-8 lg:hidden"
              onClick={() => setMobileSheetOpen(true)}
              aria-label="Open rooms and measurements"
            >
              <ListTreeIcon data-icon="inline-start" />
              <span className="hidden xs:inline">Rooms</span>
            </Button>

            {/* Desktop sidebar toggle */}
            <Button
              variant={inspectorOpen ? "secondary" : "outline"}
              size="icon-sm"
              className="hidden lg:inline-flex"
              onClick={() => setInspectorOpen((v) => !v)}
              aria-label="Toggle area inspector"
            >
              <PanelRightIcon />
            </Button>
          </div>
        </div>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t bg-muted/20 px-2.5 py-1.5 sm:px-3">
          <ToggleGroup
            value={[displayMode]}
            onValueChange={(v) => {
              const next = v[0] as DisplayMode | undefined
              if (!next) return
              setDisplayMode(next)
            }}
            variant="outline"
            size="sm"
            className="shrink-0"
          >
            <ToggleGroupItem value="3d">
              <BoxIcon data-icon="inline-start" />
              3D
            </ToggleGroupItem>
            <ToggleGroupItem value="split" className="hidden md:inline-flex">
              Split
            </ToggleGroupItem>
            <ToggleGroupItem value="2d">
              <LayersIcon data-icon="inline-start" />
              2D Plan
            </ToggleGroupItem>
          </ToggleGroup>

              <ToggleGroup
                value={[levelMode]}
                onValueChange={(v) => {
                  if (!v[0]) return
                  setFocusRoom(null)
                  setSelectedRoomId(null)
                  setLevelMode(v[0])
                }}
                variant="outline"
                size="sm"
                className="shrink-0"
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                {plan.floors.map((floor) => (
                  <ToggleGroupItem key={floor.id} value={floor.id}>
                    {floor.level_index === 0 ? "Ground" : floor.level_index === 1 ? "First" : floor.name}
                  </ToggleGroupItem>
                ))}
                {plan.floors.length > 1 ? <ToggleGroupItem value="exploded">Exploded</ToggleGroupItem> : null}
              </ToggleGroup>

              {displayMode !== "2d" ? (
                <>
                  <Button
                    variant={cutaway ? "secondary" : "outline"}
                    size="sm"
                    className="h-7 shrink-0 text-xs"
                    onClick={() => setCutaway((v) => !v)}
                  >
                    <ScissorsIcon data-icon="inline-start" />
                    Cutaway
                  </Button>
                  <Button
                    variant={showLabels ? "secondary" : "outline"}
                    size="sm"
                    className="h-7 shrink-0 text-xs"
                    onClick={() => setShowLabels((v) => !v)}
                  >
                    <TagIcon data-icon="inline-start" />
                    Labels
                  </Button>
                </>
              ) : null}

          <div className="ml-auto hidden shrink-0 sm:flex">
            <ToggleGroup
              value={[unit]}
              onValueChange={(v) => { const next = v[0] as AreaUnit | undefined; if (next) setUnit(next) }}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="sqft">sq.ft</ToggleGroupItem>
              <ToggleGroupItem value="sqyd">sq.yd</ToggleGroupItem>
              <ToggleGroupItem value="sqm">sq.m</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      </header>

      {/* Main Viewport */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div className={`grid min-h-0 flex-1 ${displayMode === "split" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}>
          {displayMode !== "3d" ? (
            <div className="relative min-h-0 border-r">
              <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-md border bg-background/90 px-2 py-1 text-xs font-medium shadow-sm">
                2D Blueprint · {plan.floors[active2dFloorIndex]?.name}
              </div>
              <FloorPlan2D
                plan={plan}
                floorIndex={active2dFloorIndex}
                unit={unit}
                selectedRoomId={selectedRoomId}
                onSelectRoom={handleSelectRoom}
              />
            </div>
          ) : null}

          {displayMode !== "2d" ? (
            <div className="relative min-h-0">
              <FloorPlan3D
                projectSlug={project.slug}
                plan={plan}
                levelMode={levelMode}
                cutaway={cutaway}
                showLabels={showLabels}
                unit={unit}
                selectedRoomId={selectedRoomId}
                cameraRequest={cameraRequest}
                focusRoom={focusRoom}
                onSelectRoom={handleSelectRoom}
                allowWalkthrough={false}
              />
                <div className="no-scrollbar absolute bottom-3 left-1/2 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border bg-background/90 p-1 shadow-md backdrop-blur-sm sm:bottom-4">
                  {(["iso", "top", "front", "side", "reset"] as CameraPreset[]).map((preset) => (
                    <Button
                      key={preset}
                      variant="ghost"
                      size="xs"
                      className="min-h-7 shrink-0 px-2.5 capitalize"
                      onClick={() => triggerPreset(preset)}
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
            </div>
          ) : null}
        </div>

        {/* Desktop Measurements & Rooms Sidebar */}
        {inspectorOpen ? (
          <aside className="hidden w-80 shrink-0 flex-col border-l bg-background lg:flex">
            <div className="border-b px-4 py-3">
              <h2 className="text-sm font-semibold">Measurements &amp; Rooms</h2>
              <p className="text-[11px] text-muted-foreground">
                Click any room to zoom in 3D.
              </p>
            </div>
            <ScrollArea className="min-h-0 flex-1">
              {renderInspectorBody()}
            </ScrollArea>
          </aside>
        ) : null}
      </div>

      {/* Mobile Bottom Sheet: Measurements, Rooms, Units & Builder Contact (< md) */}
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[82dvh] flex-col gap-0 rounded-t-2xl p-0 lg:hidden"
        >
          <SheetHeader className="border-b px-4 py-3 text-left">
            <div className="flex items-center justify-between pr-8">
              <div>
                <SheetTitle className="text-sm font-semibold">
                  Measurements &amp; Rooms
                </SheetTitle>
                <SheetDescription className="text-[11px]">
                  Tap any room to focus in 3D.
                </SheetDescription>
              </div>
              <ToggleGroup
                value={[unit]}
                onValueChange={(v) => { const next = v[0] as AreaUnit | undefined; if (next) setUnit(next) }}
                variant="outline"
                size="sm"
              >
                <ToggleGroupItem value="sqft">ft²</ToggleGroupItem>
                <ToggleGroupItem value="sqyd">yd²</ToggleGroupItem>
                <ToggleGroupItem value="sqm">m²</ToggleGroupItem>
              </ToggleGroup>
            </div>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {renderInspectorBody()}
          </div>
        </SheetContent>
      </Sheet>

      {/* Customer Read-Only Printable Blueprint PDF Sheet */}
      <BlueprintPrintSheet
        open={blueprintOpen}
        onOpenChange={setBlueprintOpen}
        slug={project.slug}
        title={project.title}
        subtitle={project.subtitle}
        location={project.location}
        bhkLabel={project.bhk_label}
        plan={plan}
      />
    </div>
  )
}
