"use client"

import * as React from "react"
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Columns3Icon,
  CompassIcon,
  CopyIcon,
  CrosshairIcon,
  DoorOpenIcon,
  GridIcon,
  LayersIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  SearchIcon,
  Settings2Icon,
  SofaIcon,
  Trash2Icon,
} from "lucide-react"

import { ElementDetailsPanel } from "@/components/element-details-panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NumberInput } from "@/components/ui/number-input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import type { CanvasSelection } from "@/lib/canvas-selection"
import { formatArea, formatDimensions, makeId } from "@/lib/measurements"
import { computePlanAreasClient } from "@/lib/plan-compiler"
import {
  cloneFloorSpec,
  duplicateSpaceSpec,
  findFreeRoomPosition,
  getDefaultDoorProps,
  getDefaultWindowProps,
  getWallLength,
  rotatePlan90,
  roundHalf,
  roundQuarter,
  roundTenth,
  updateOverallBuiltUpSize,
  updatePlotSmart,
  updatePlotTotalArea,
  updateSpaceGeometrySmart,
} from "@/lib/plan-mutations"
import type {
  ArchitecturalPlanDocument,
  AreaUnit,
  BuiltUpAreaSpec,
  DoorKind,
  Facing,
  FloorMaterial,
  FloorSpec,
  FurnitureKind,
  RoomType,
  Side,
  SpaceSpec,
  StairStyle,
  ValidationIssue,
  WallKind,
  WindowKind,
} from "@/lib/plan-types"
import {
  DOOR_KIND_OPTIONS,
  FLOOR_MATERIALS,
  FURNITURE_CATALOG,
  FURNITURE_MAP,
  ROOM_TYPE_MAP,
  ROOM_TYPES,
} from "@/lib/room-catalog"
import { cn } from "@/lib/utils"

const FACING_OPTIONS: Array<{ label: string; value: Facing }> = [
  { label: "North (N)", value: "N" },
  { label: "North-East (NE)", value: "NE" },
  { label: "East (E)", value: "E" },
  { label: "South-East (SE)", value: "SE" },
  { label: "South (S)", value: "S" },
  { label: "South-West (SW)", value: "SW" },
  { label: "West (W)", value: "W" },
  { label: "North-West (NW)", value: "NW" },
]

const SIDE_OPTIONS: Array<{ label: string; value: Side }> = [
  { label: "North (Top)", value: "N" },
  { label: "East (Right)", value: "E" },
  { label: "South (Bottom)", value: "S" },
  { label: "West (Left)", value: "W" },
]

const DOOR_SWING_OPTIONS: Array<{ label: string; value: "in" | "out" | "left" | "right" }> = [
  { label: "Inward", value: "in" },
  { label: "Outward", value: "out" },
  { label: "Left", value: "left" },
  { label: "Right", value: "right" },
]

const WINDOW_KIND_OPTIONS: Array<{ label: string; value: WindowKind }> = [
  { label: "Window", value: "window" },
  { label: "French", value: "french_window" },
  { label: "Ventilator", value: "ventilator" },
]

const STAIR_STYLE_OPTIONS: Array<{ label: string; value: StairStyle }> = [
  { label: "U-Turn", value: "u_turn" },
  { label: "Straight", value: "straight" },
  { label: "L-Turn", value: "l_turn" },
]

const WALL_KIND_OPTIONS: Array<{ label: string; value: WallKind }> = [
  { label: "Exterior (9\")", value: "exterior" },
  { label: "Interior (4.5\")", value: "interior" },
  { label: "Parapet (3.5')", value: "parapet" },
  { label: "Glass", value: "glass" },
]

const ROOM_COLOR_SWATCHES = [
  "#eef2ff",
  "#fef3c7",
  "#fee2e2",
  "#e0f2fe",
  "#dcfce7",
  "#ffedd5",
  "#f5f3ff",
  "#f1f5f9",
]

const QUICK_ROOM_PRESETS: Array<{ type: RoomType; label: string; w: number; l: number }> = [
  { type: "living", label: "Living Hall", w: 14, l: 12 },
  { type: "living", label: "Mini Hall", w: 12, l: 10 },
  { type: "bedroom", label: "Bedroom", w: 12, l: 12 },
  { type: "kitchen", label: "Kitchen", w: 10, l: 10 },
  { type: "bathroom", label: "Bathroom", w: 6, l: 5 },
  { type: "dining", label: "Dining", w: 11, l: 10 },
  { type: "pooja", label: "Pooja Room", w: 5, l: 5 },
  { type: "balcony", label: "Balcony", w: 12, l: 5 },
  { type: "parking", label: "Car Parking", w: 12, l: 14 },
  { type: "utility", label: "Utility", w: 4, l: 8 },
  { type: "study", label: "Study / WFH", w: 8, l: 8 },
  { type: "cutout", label: "Double-Height Void", w: 10, l: 10 },
]

const ROOM_TYPE_ITEMS = ROOM_TYPES.map((r) => ({ label: r.label, value: r.type }))
const MATERIAL_ITEMS = FLOOR_MATERIALS.map((m) => ({ label: m.label, value: m.value }))
const FURN_ITEMS = FURNITURE_CATALOG.map((f) => ({ label: f.label, value: f.kind }))

export interface VisualPlanEditorHandle {
  focusSpace: (floorId: string, spaceId: string) => void
  focusElement: (sel: CanvasSelection) => void
  focusFloor: (floorId: string) => void
  focusIssue: (issue: ValidationIssue) => void
  clearSelection: () => void
}

interface VisualPlanEditorProps {
  plan: ArchitecturalPlanDocument
  unit: AreaUnit
  selection?: CanvasSelection | null
  errorSpaceIds?: Set<string>
  onChange: (next: ArchitecturalPlanDocument, opts?: { coalesceKey?: string }) => void
  onSelectSpace?: (floorId: string, spaceId: string) => void
  onSelectElement?: (sel: CanvasSelection | null) => void
  onDeselectSpace?: () => void
  onActiveFloorChange?: (floorId: string | null) => void
}

function Disclosure({
  label,
  summary,
  icon,
  open,
  onToggle,
  children,
  action,
}: {
  label: string
  summary?: string
  icon?: React.ReactNode
  open: boolean
  onToggle: () => void
  children: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs font-medium"
        >
          {open ? (
            <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          {icon}
          <span className="truncate">{label}</span>
          {summary ? (
            <span className="truncate text-[11px] font-normal text-muted-foreground">{summary}</span>
          ) : null}
        </button>
        {action}
      </div>
      {open ? <div className="border-t px-3 py-3">{children}</div> : null}
    </div>
  )
}

export const VisualPlanEditor = React.forwardRef<VisualPlanEditorHandle, VisualPlanEditorProps>(
  function VisualPlanEditor(
    {
      plan,
      unit,
      selection = null,
      errorSpaceIds,
      onChange,
      onSelectSpace,
      onSelectElement,
      onDeselectSpace,
      onActiveFloorChange,
    },
    ref
  ) {
    const areas = React.useMemo(() => computePlanAreasClient(plan), [plan])

    // Navigation: "plot" or a specific floor ID
    const [activeTab, setActiveTab] = React.useState<string>(() => plan.floors[0]?.id ?? "plot")
    const [editingSpaceId, setEditingSpaceId] = React.useState<string | null>(null)
    const [presetOpen, setPresetOpen] = React.useState(false)
    const [roomQuery, setRoomQuery] = React.useState("")

    // Progressive disclosure flags
    const [showMorePlot, setShowMorePlot] = React.useState(false)
    const [showFloorSettings, setShowFloorSettings] = React.useState(false)
    const [showFloorExtras, setShowFloorExtras] = React.useState(false)
    const [showColumns, setShowColumns] = React.useState(false)
    const [openDoors, setOpenDoors] = React.useState(false)
    const [openWindows, setOpenWindows] = React.useState(false)
    const [openFurn, setOpenFurn] = React.useState(false)
    const [openAdvancedRoom, setOpenAdvancedRoom] = React.useState(false)

    // Normalize activeTab if floors were deleted/replaced (e.g. via AI or JSON)
    const resolvedTab =
      activeTab === "plot" || plan.floors.some((f) => f.id === activeTab)
        ? activeTab
        : plan.floors[0]?.id ?? "plot"

    React.useImperativeHandle(
      ref,
      () => ({
        focusSpace(floorId: string, spaceId: string) {
          setActiveTab(floorId)
          setEditingSpaceId(spaceId)
        },
        focusElement(sel: CanvasSelection) {
          setActiveTab(sel.floorId)
          if (sel.kind === "room") {
            setEditingSpaceId(sel.spaceId)
          } else {
            setEditingSpaceId(null)
          }
        },
        focusFloor(floorId: string) {
          setActiveTab(floorId)
          setEditingSpaceId(null)
        },
        clearSelection() {
          setEditingSpaceId(null)
        },
        focusIssue(issue: ValidationIssue) {
          const p = issue.json_path
          if (p.startsWith("plot")) {
            setActiveTab("plot")
            setEditingSpaceId(null)
            if (p.includes("setbacks") || p.includes("total_area") || p.includes("boundary")) {
              setShowMorePlot(true)
            }
            return
          }
          const targetFloor =
            (issue.floor_id && plan.floors.find((f) => f.id === issue.floor_id)) ||
            (() => {
              const m = p.match(/^floors\[(\d+)\]/)
              return m ? plan.floors[Number(m[1])] : undefined
            })()
          if (!targetFloor) return
          setActiveTab(targetFloor.id)

          if (issue.space_id) {
            setEditingSpaceId(issue.space_id)
            setOpenDoors(p.includes(".doors"))
            setOpenWindows(p.includes(".windows"))
            setOpenFurn(p.includes(".furniture"))
            setOpenAdvancedRoom(
              p.includes("ceiling_height") || p.includes("area_sqft") || p.includes("wall_thickness")
            )
            return
          }

          setEditingSpaceId(null)
          if (p.includes("footprint") || p.includes("default_wall_height") || p.includes("target_sqft")) {
            setShowFloorSettings(true)
          } else if (p.includes("stairs") || p.includes("custom_walls")) {
            setShowFloorExtras(true)
          } else if (p.includes("columns")) {
            setShowColumns(true)
          }
        },
      }),
      [plan.floors]
    )

    const updatePlot = (patch: Partial<ArchitecturalPlanDocument["plot"]>, coalesceKey?: string) => {
      onChange(updatePlotSmart(plan, patch), coalesceKey ? { coalesceKey } : undefined)
    }

    const updateFloor = (
      fIdx: number,
      updater: (f: FloorSpec) => FloorSpec,
      coalesceKey?: string
    ) => {
      onChange(
        { ...plan, floors: plan.floors.map((f, i) => (i === fIdx ? updater(f) : f)) },
        coalesceKey ? { coalesceKey } : undefined
      )
    }

    const updateBuiltUp = (
      fIdx: number,
      updater: (b: BuiltUpAreaSpec) => BuiltUpAreaSpec,
      coalesceKey?: string
    ) => {
      updateFloor(fIdx, (f) => ({ ...f, built_up_area: updater(f.built_up_area) }), coalesceKey)
    }

    const updateSpace = (
      fIdx: number,
      sIdx: number,
      updater: (s: SpaceSpec) => SpaceSpec,
      coalesceKey?: string
    ) => {
      updateBuiltUp(
        fIdx,
        (b) => ({
          ...b,
          spaces: b.spaces.map((s, i) => (i === sIdx ? updater(s) : s)),
        }),
        coalesceKey
      )
    }

    const addFloor = () => {
      const idx = plan.floors.length
      const names = ["Ground Floor", "First Floor", "Second Floor", "Terrace Floor"]
      const id = makeId("floor")
      const baseFp = plan.floors[0]?.built_up_area.footprint ?? {
        x_ft: 2,
        z_ft: 2,
        width_ft: Math.max(10, plan.plot.width_ft - 4),
        length_ft: Math.max(12, plan.plot.length_ft - 4),
      }
      onChange({
        ...plan,
        floors: [
          ...plan.floors,
          {
            id,
            name: names[idx] ?? `Floor ${idx}`,
            level_index: idx,
            default_wall_height_ft: 10,
            slab_thickness_ft: 0.5,
            built_up_area: {
              footprint: { ...baseFp },
              spaces: [],
              custom_walls: [],
              stairs: [],
              columns: [],
            },
          },
        ],
      })
      setActiveTab(id)
      setEditingSpaceId(null)
      onActiveFloorChange?.(id)
    }

    const cloneActiveFloorAsNew = (sourceIdx: number) => {
      const source = plan.floors[sourceIdx]
      if (!source || plan.floors.length >= 6) return
      const cloned = cloneFloorSpec(source, plan.floors.length)
      onChange({ ...plan, floors: [...plan.floors, cloned] })
      setActiveTab(cloned.id)
      setEditingSpaceId(null)
      onActiveFloorChange?.(cloned.id)
    }

    const deleteFloor = (targetIdx: number) => {
      if (plan.floors.length <= 1) return
      const nextFloors = plan.floors
        .filter((_, i) => i !== targetIdx)
        .map((f, i) => ({ ...f, level_index: i }))
      onChange({ ...plan, floors: nextFloors })
      const fallbackId = nextFloors[Math.max(0, targetIdx - 1)]?.id ?? "plot"
      setActiveTab(fallbackId)
      setEditingSpaceId(null)
      onActiveFloorChange?.(fallbackId === "plot" ? null : fallbackId)
    }

    const addPresetRoom = (fIdx: number, preset: (typeof QUICK_ROOM_PRESETS)[number]) => {
      const floor = plan.floors[fIdx]
      const meta = ROOM_TYPE_MAP[preset.type] ?? ROOM_TYPE_MAP.custom
      const fp = floor.built_up_area.footprint
      const w = Math.min(preset.w, fp.width_ft)
      const l = Math.min(preset.l, fp.length_ft)
      const freePos = findFreeRoomPosition(floor, w, l)
      const id = makeId("sp")
      const newSpace: SpaceSpec = {
        id,
        name: preset.label,
        type: preset.type,
        position: freePos,
        size: { width_ft: w, length_ft: l },
        area_sqft: roundTenth(w * l),
        ceiling_height_ft: preset.type === "balcony" ? 3.5 : floor.default_wall_height_ft,
        floor_material: meta.defaultMaterial,
        include_in_carpet: meta.defaultIncludeInCarpet,
        show_label: true,
        doors: [],
        windows: [],
        furniture: [],
      }
      updateBuiltUp(fIdx, (b) => ({ ...b, spaces: [...b.spaces, newSpace] }))
      setPresetOpen(false)
      setEditingSpaceId(id)
      setOpenDoors(false)
      setOpenWindows(false)
      setOpenFurn(false)
      setOpenAdvancedRoom(false)
      onSelectSpace?.(floor.id, id)
    }

    const computedPlotSqFt = roundTenth(plan.plot.width_ft * plan.plot.length_ft)
    const fIdx = resolvedTab === "plot" ? -1 : plan.floors.findIndex((f) => f.id === resolvedTab)
    const activeFloor = fIdx >= 0 ? plan.floors[fIdx] : null
    const activeFloorArea = fIdx >= 0 ? areas.floors[fIdx] : null
    const editingIdx =
      activeFloor && editingSpaceId
        ? activeFloor.built_up_area.spaces.findIndex((s) => s.id === editingSpaceId)
        : -1
    const editingSpace = activeFloor && editingIdx >= 0 ? activeFloor.built_up_area.spaces[editingIdx] : null

    const filteredSpaces = React.useMemo(() => {
      if (!activeFloor) return []
      const q = roomQuery.trim().toLowerCase()
      if (!q) return activeFloor.built_up_area.spaces
      return activeFloor.built_up_area.spaces.filter(
        (s) => s.name.toLowerCase().includes(q) || s.type.toLowerCase().includes(q)
      )
    }, [activeFloor, roomQuery])

    return (
      <div className="flex h-full min-h-0 flex-col bg-background">
        {/* Step Strip: Plot | Ground | First | + */}
        <div className="flex items-center gap-1 overflow-x-auto border-b bg-muted/15 px-3 py-2">
          <Button
            variant={resolvedTab === "plot" && (!selection || selection.kind === "room") ? "secondary" : "ghost"}
            size="sm"
            onClick={() => {
              setActiveTab("plot")
              setEditingSpaceId(null)
              onDeselectSpace?.()
              onSelectElement?.(null)
            }}
          >
            <CompassIcon data-icon="inline-start" />
            Plot &amp; Size
          </Button>

          {plan.floors.map((floor, idx) => {
            const hasErr = floor.built_up_area.spaces.some((s) => errorSpaceIds?.has(s.id))
            return (
              <Button
                key={floor.id}
                variant={resolvedTab === floor.id ? "secondary" : "ghost"}
                size="sm"
                onClick={() => {
                  setActiveTab(floor.id)
                  setEditingSpaceId(null)
                  setRoomQuery("")
                  onDeselectSpace?.()
                  onSelectElement?.(null)
                  onActiveFloorChange?.(floor.id)
                }}
                className={cn(hasErr && "text-destructive")}
              >
                <LayersIcon data-icon="inline-start" />
                <span>{idx === 0 ? "Ground Floor" : idx === 1 ? "First Floor" : floor.name}</span>
                {hasErr ? <span className="size-1.5 rounded-full bg-destructive" /> : null}
              </Button>
            )
          })}

          {plan.floors.length < 6 ? (
            <Button variant="ghost" size="icon-sm" onClick={addFloor} title="Add another floor">
              <PlusIcon />
            </Button>
          ) : null}
        </div>

        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col gap-4 p-4">
            {/* ==================== FOCUSED ELEMENT DETAILS (WALL / DOOR / WINDOW / FURNITURE / STAIR / COLUMN) ==================== */}
            {selection && selection.kind !== "room" ? (
              <ElementDetailsPanel
                plan={plan}
                selection={selection}
                onChange={onChange}
                onSelectElement={(next) => {
                  if (!next) {
                    setEditingSpaceId(null)
                    onDeselectSpace?.()
                    onSelectElement?.(null)
                    return
                  }
                  setActiveTab(next.floorId)
                  if (next.kind === "room") {
                    setEditingSpaceId(next.spaceId)
                    onSelectSpace?.(next.floorId, next.spaceId)
                  } else {
                    setEditingSpaceId(null)
                  }
                  onSelectElement?.(next)
                }}
                onBackToFloor={(fid) => {
                  setActiveTab(fid)
                  setEditingSpaceId(null)
                  onDeselectSpace?.()
                  onSelectElement?.(null)
                }}
              />
            ) : resolvedTab === "plot" ? (
              /* ==================== TAB 1: PLOT & OVERALL SIZE ==================== */
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">Overall Plot &amp; Built-up Size</h2>
                    <p className="text-xs text-muted-foreground">
                      Edit total sq.ft, plot W×L, or built-up size directly.
                    </p>
                  </div>
                  <Badge variant="secondary" className="tabular-nums">
                    {formatArea(computedPlotSqFt, unit)}
                  </Badge>
                </div>

                <FieldGroup>
                  <Field>
                    <FieldLabel>Total Plot Area (sq.ft)</FieldLabel>
                    <NumberInput
                      value={roundTenth(computedPlotSqFt)}
                      min={100}
                      max={90000}
                      step={100}
                      unit="ft²"
                      stepper
                      onChange={(v) =>
                        v != null && onChange(updatePlotTotalArea(plan, v), { coalesceKey: "plot-area" })
                      }
                    />
                  </Field>

                  <div className="grid grid-cols-2 gap-3">
                    <Field>
                      <FieldLabel>Plot Width (W–E)</FieldLabel>
                      <NumberInput
                        value={plan.plot.width_ft}
                        min={10}
                        max={300}
                        step={1}
                        unit="ft"
                        stepper
                        onChange={(v) => v != null && updatePlot({ width_ft: v }, "plot-w")}
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Plot Length (N–S)</FieldLabel>
                      <NumberInput
                        value={plan.plot.length_ft}
                        min={10}
                        max={300}
                        step={1}
                        unit="ft"
                        stepper
                        onChange={(v) => v != null && updatePlot({ length_ft: v }, "plot-l")}
                      />
                    </Field>
                  </div>

                  {plan.floors[0] ? (
                    <div className="rounded-lg border bg-muted/25 p-2.5">
                      <div className="mb-2 flex items-center justify-between text-xs">
                        <span className="font-semibold">Built-up Footprint (All Floors)</span>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {formatArea(
                            plan.floors[0].built_up_area.footprint.width_ft *
                              plan.floors[0].built_up_area.footprint.length_ft,
                            unit
                          )}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <Field>
                          <FieldLabel className="text-[11px]">Built-up Width</FieldLabel>
                          <NumberInput
                            value={plan.floors[0].built_up_area.footprint.width_ft}
                            min={4}
                            max={plan.plot.width_ft}
                            step={0.5}
                            unit="ft"
                            onChange={(v) =>
                              v != null &&
                              onChange(
                                updateOverallBuiltUpSize(
                                  plan,
                                  v,
                                  plan.floors[0].built_up_area.footprint.length_ft
                                ),
                                { coalesceKey: "bu-w" }
                              )
                            }
                          />
                        </Field>
                        <Field>
                          <FieldLabel className="text-[11px]">Built-up Length</FieldLabel>
                          <NumberInput
                            value={plan.floors[0].built_up_area.footprint.length_ft}
                            min={4}
                            max={plan.plot.length_ft}
                            step={0.5}
                            unit="ft"
                            onChange={(v) =>
                              v != null &&
                              onChange(
                                updateOverallBuiltUpSize(
                                  plan,
                                  plan.floors[0].built_up_area.footprint.width_ft,
                                  v
                                ),
                                { coalesceKey: "bu-l" }
                              )
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/25 px-2.5 py-2">
                    <div className="text-xs">
                      <div className="font-semibold">Rotate Building Model</div>
                      <div className="text-[11px] text-muted-foreground">
                        Keeps True North at top &amp; updates facing
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => onChange(rotatePlan90(plan, "ccw"))}
                        title="Rotate entire building 90° counter-clockwise (True North stays top)"
                      >
                        <RotateCcwIcon data-icon="inline-start" />
                        90°
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => onChange(rotatePlan90(plan, "cw"))}
                        title="Rotate entire building 90° clockwise (True North stays top)"
                      >
                        <RotateCwIcon data-icon="inline-start" />
                        90°
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <Field>
                      <FieldLabel>Plot Facing</FieldLabel>
                      <Select
                        items={FACING_OPTIONS}
                        value={plan.plot.facing}
                        onValueChange={(v) => v && updatePlot({ facing: v as Facing })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {FACING_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field>
                      <FieldLabel>Road Side</FieldLabel>
                      <Select
                        items={SIDE_OPTIONS}
                        value={plan.plot.road.side}
                        onValueChange={(v) => v && updatePlot({ road: { ...plan.plot.road, side: v as Side } })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectGroup>
                            {SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <Field>
                      <FieldLabel>Road Width</FieldLabel>
                      <NumberInput
                        value={plan.plot.road.width_ft}
                        min={8}
                        max={150}
                        step={2}
                        unit="ft"
                        onChange={(v) =>
                          v != null && updatePlot({ road: { ...plan.plot.road, width_ft: v } }, "road-w")
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Road Length</FieldLabel>
                      <NumberInput
                        value={plan.plot.road.length_ft}
                        min={1}
                        max={300}
                        step={1}
                        unit="ft"
                        onChange={(v) =>
                          v != null && updatePlot({ road: { ...plan.plot.road, length_ft: v } }, "road-l")
                        }
                      />
                    </Field>
                  </div>
                </FieldGroup>

                <Disclosure
                  label="More plot options"
                  summary="Setbacks, compound wall, road label, notes"
                  icon={<Settings2Icon className="size-3.5 text-muted-foreground" />}
                  open={showMorePlot}
                  onToggle={() => setShowMorePlot((v) => !v)}
                >
                  <FieldGroup>
                    <div className="grid grid-cols-4 gap-2">
                      <Field>
                        <FieldLabel>Front</FieldLabel>
                        <NumberInput
                          value={plan.plot.setbacks_ft.front}
                          min={0}
                          step={0.5}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updatePlot({ setbacks_ft: { ...plan.plot.setbacks_ft, front: v } }, "sb-f")
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Back</FieldLabel>
                        <NumberInput
                          value={plan.plot.setbacks_ft.back}
                          min={0}
                          step={0.5}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updatePlot({ setbacks_ft: { ...plan.plot.setbacks_ft, back: v } }, "sb-b")
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Left</FieldLabel>
                        <NumberInput
                          value={plan.plot.setbacks_ft.left}
                          min={0}
                          step={0.5}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updatePlot({ setbacks_ft: { ...plan.plot.setbacks_ft, left: v } }, "sb-l")
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Right</FieldLabel>
                        <NumberInput
                          value={plan.plot.setbacks_ft.right}
                          min={0}
                          step={0.5}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updatePlot({ setbacks_ft: { ...plan.plot.setbacks_ft, right: v } }, "sb-r")
                          }
                        />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Field>
                        <FieldLabel>Compound Wall Height</FieldLabel>
                        <NumberInput
                          value={plan.plot.boundary_wall_height_ft}
                          min={0}
                          max={15}
                          step={0.5}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updatePlot({ boundary_wall_height_ft: v }, "plot-bh")
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel className="flex items-center justify-between">
                          <span>Declared Area</span>
                          {plan.plot.total_area_sqft != null && Math.abs(plan.plot.total_area_sqft - computedPlotSqFt) > 1 ? (
                            <button
                              type="button"
                              className="text-[10px] font-semibold text-primary underline"
                              onClick={() => updatePlot({ total_area_sqft: computedPlotSqFt })}
                            >
                              Sync
                            </button>
                          ) : null}
                        </FieldLabel>
                        <NumberInput
                          value={plan.plot.total_area_sqft}
                          allowEmpty
                          min={1}
                          step={10}
                          unit="ft²"
                          placeholder={`${computedPlotSqFt}`}
                          onChange={(v) => updatePlot({ total_area_sqft: v }, "plot-area")}
                        />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel>Road Label (optional)</FieldLabel>
                      <Input
                        placeholder="e.g., 30 ft Main Road"
                        value={plan.plot.road.label ?? ""}
                        onChange={(e) =>
                          updatePlot({ road: { ...plan.plot.road, label: e.target.value || null } }, "road-lbl")
                        }
                      />
                    </Field>
                    <Field>
                      <FieldLabel>Notes / Vastu Remarks</FieldLabel>
                      <Textarea
                        rows={2}
                        value={plan.notes ?? ""}
                        onChange={(e) => onChange({ ...plan, notes: e.target.value }, { coalesceKey: "notes" })}
                      />
                    </Field>
                  </FieldGroup>
                </Disclosure>

                <Separator />
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Continue editing a floor</span>
                  <div className="grid grid-cols-2 gap-2">
                    {plan.floors.map((floor, idx) => (
                      <Button
                        key={floor.id}
                        variant="outline"
                        className="justify-between"
                        onClick={() => {
                          setActiveTab(floor.id)
                          onActiveFloorChange?.(floor.id)
                        }}
                      >
                        <span className="truncate">{floor.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {formatArea(areas.floors[idx]?.built_up_sqft ?? 0, unit)}
                        </span>
                      </Button>
                    ))}
                  </div>
                </div>
              </>
            ) : activeFloor && editingSpace ? (
              /* ==================== DRILL-IN: ONE FOCUSED ROOM ==================== */
              (() => {
                const sp = editingSpace
                const sIdx = editingIdx
                const meta = ROOM_TYPE_MAP[sp.type] ?? ROOM_TYPE_MAP.custom
                const matMeta = FLOOR_MATERIALS.find((m) => m.value === sp.floor_material)
                const spArea = roundTenth(sp.size.width_ft * sp.size.length_ft)
                const spErr = Boolean(errorSpaceIds?.has(sp.id))

                const nudge = (dx: number, dz: number) => {
                  updateSpace(
                    fIdx,
                    sIdx,
                    (s) => ({
                      ...s,
                      position: {
                        x_ft: Math.max(0, roundHalf(s.position.x_ft + dx)),
                        z_ft: Math.max(0, roundHalf(s.position.z_ft + dz)),
                      },
                    }),
                    `nudge-${sp.id}`
                  )
                }

                return (
                  <div className="flex flex-col gap-4">
                    {/* Back Header */}
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingSpaceId(null)
                          onDeselectSpace?.()
                        }}
                      >
                        <ArrowLeftIcon data-icon="inline-start" />
                        All {activeFloor.name} rooms
                      </Button>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title="Duplicate room (auto-placed in free slot)"
                          onClick={() => {
                            const copy = duplicateSpaceSpec(activeFloor, sp)
                            updateBuiltUp(fIdx, (b) => ({ ...b, spaces: [...b.spaces, copy] }))
                            setEditingSpaceId(copy.id)
                            onSelectSpace?.(activeFloor.id, copy.id)
                          }}
                        >
                          <CopyIcon />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title="Delete room"
                          onClick={() => {
                            updateBuiltUp(fIdx, (b) => ({
                              ...b,
                              spaces: b.spaces.filter((_, i) => i !== sIdx),
                            }))
                            setEditingSpaceId(null)
                            onDeselectSpace?.()
                          }}
                        >
                          <Trash2Icon className="text-destructive" />
                        </Button>
                      </div>
                    </div>

                    {/* Identity Card */}
                    <div className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2", spErr ? "border-destructive bg-destructive/5" : "bg-muted/30")}>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="size-3 shrink-0 rounded-full border" style={{ backgroundColor: sp.color || meta.fill2d, borderColor: spErr ? "#dc2626" : meta.stroke2d }} />
                        <span className="truncate text-sm font-semibold">{sp.name}</span>
                      </div>
                      <Badge variant={spErr ? "destructive" : "secondary"} className="tabular-nums">
                        {formatDimensions(sp.size.width_ft, sp.size.length_ft)} · {formatArea(spArea, unit)}
                      </Badge>
                    </div>

                    {/* Essential Fields */}
                    <FieldGroup>
                      <Field>
                        <FieldLabel>Room Name</FieldLabel>
                        <Input
                          value={sp.name}
                          onChange={(e) =>
                            updateSpace(fIdx, sIdx, (s) => ({ ...s, name: e.target.value }), `name-${sp.id}`)
                          }
                        />
                      </Field>

                      <div className="grid grid-cols-2 gap-3">
                        <Field>
                          <FieldLabel>Room Type</FieldLabel>
                          <Select
                            items={ROOM_TYPE_ITEMS}
                            value={sp.type}
                            onValueChange={(v) => {
                              if (!v) return
                              const t = v as RoomType
                              const m = ROOM_TYPE_MAP[t]
                              updateSpace(fIdx, sIdx, (s) => ({
                                ...s,
                                type: t,
                                floor_material: m?.defaultMaterial ?? s.floor_material,
                                include_in_carpet: m?.defaultIncludeInCarpet ?? s.include_in_carpet,
                                ceiling_height_ft:
                                  t === "balcony" || t === "terrace"
                                    ? 3.5
                                    : s.ceiling_height_ft === 3.5
                                      ? activeFloor.default_wall_height_ft
                                      : s.ceiling_height_ft,
                              }))
                            }}
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent alignItemWithTrigger={false}>
                              <SelectGroup>
                                {ROOM_TYPES.map((rt) => (
                                  <SelectItem key={rt.type} value={rt.type}>
                                    <span className="inline-flex items-center gap-2">
                                      <span className="size-2.5 rounded-full border" style={{ backgroundColor: rt.fill2d, borderColor: rt.stroke2d }} />
                                      {rt.label}
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        </Field>

                        <Field>
                          <FieldLabel>Floor Material</FieldLabel>
                          <Select
                            items={MATERIAL_ITEMS}
                            value={sp.floor_material}
                            onValueChange={(v) =>
                              v && updateSpace(fIdx, sIdx, (s) => ({ ...s, floor_material: v as FloorMaterial }))
                            }
                          >
                            <SelectTrigger>
                              <span className="flex items-center gap-2 truncate">
                                {matMeta ? <span className="size-2.5 shrink-0 rounded-sm border" style={{ backgroundColor: matMeta.swatch }} /> : null}
                                <SelectValue />
                              </span>
                            </SelectTrigger>
                            <SelectContent alignItemWithTrigger={false}>
                              <SelectGroup>
                                {FLOOR_MATERIALS.map((m) => (
                                  <SelectItem key={m.value} value={m.value}>
                                    <span className="inline-flex items-center gap-2">
                                      <span className="size-3 rounded-sm border" style={{ backgroundColor: m.swatch }} />
                                      {m.label}
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        </Field>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <Field>
                          <FieldLabel>Width (W–E)</FieldLabel>
                          <NumberInput
                            value={sp.size.width_ft}
                            min={1}
                            max={plan.plot.width_ft}
                            step={0.5}
                            unit="ft"
                            stepper
                            onChange={(v) =>
                              v != null &&
                              updateSpace(
                                fIdx,
                                sIdx,
                                (s) => updateSpaceGeometrySmart(s, s.position, { ...s.size, width_ft: v }),
                                `size-w-${sp.id}`
                              )
                            }
                          />
                        </Field>
                        <Field>
                          <FieldLabel>Length (N–S)</FieldLabel>
                          <NumberInput
                            value={sp.size.length_ft}
                            min={1}
                            max={plan.plot.length_ft}
                            step={0.5}
                            unit="ft"
                            stepper
                            onChange={(v) =>
                              v != null &&
                              updateSpace(
                                fIdx,
                                sIdx,
                                (s) => updateSpaceGeometrySmart(s, s.position, { ...s.size, length_ft: v }),
                                `size-l-${sp.id}`
                              )
                            }
                          />
                        </Field>
                      </div>

                      {/* Position + Nudge Pad */}
                      <div className="flex flex-col gap-2 rounded-lg border bg-muted/20 p-3">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span>Position on plot</span>
                          <span className="text-[11px] font-normal text-muted-foreground">
                            Drag on 2D or nudge 0.5&apos;
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="grid flex-1 grid-cols-2 gap-2">
                            <Field>
                              <FieldLabel className="text-[11px]">Left / West</FieldLabel>
                              <NumberInput
                                value={sp.position.x_ft}
                                min={0}
                                step={0.5}
                                unit="ft"
                                onChange={(v) =>
                                  v != null &&
                                  updateSpace(
                                    fIdx,
                                    sIdx,
                                    (s) => ({ ...s, position: { ...s.position, x_ft: v } }),
                                    `pos-x-${sp.id}`
                                  )
                                }
                              />
                            </Field>
                            <Field>
                              <FieldLabel className="text-[11px]">Top / North</FieldLabel>
                              <NumberInput
                                value={sp.position.z_ft}
                                min={0}
                                step={0.5}
                                unit="ft"
                                onChange={(v) =>
                                  v != null &&
                                  updateSpace(
                                    fIdx,
                                    sIdx,
                                    (s) => ({ ...s, position: { ...s.position, z_ft: v } }),
                                    `pos-z-${sp.id}`
                                  )
                                }
                              />
                            </Field>
                          </div>
                          <div className="grid grid-cols-3 gap-0.5 pt-4">
                            <div />
                            <Button variant="outline" size="icon-xs" onClick={() => nudge(0, -0.5)} title="Move North"><ArrowUpIcon /></Button>
                            <div />
                            <Button variant="outline" size="icon-xs" onClick={() => nudge(-0.5, 0)} title="Move West"><ArrowLeftIcon /></Button>
                            <Button variant="outline" size="icon-xs" onClick={() => nudge(0, 0.5)} title="Move South"><ArrowDownIcon /></Button>
                            <Button variant="outline" size="icon-xs" onClick={() => nudge(0.5, 0)} title="Move East"><ArrowRightIcon /></Button>
                          </div>
                        </div>
                      </div>
                    </FieldGroup>

                    {/* Sub-sections: Doors, Windows, Furniture, Advanced */}
                    <div className="flex flex-col gap-2">
                      {/* DOORS */}
                      <Disclosure
                        label="Doors"
                        summary={sp.doors.length ? `${sp.doors.length} added` : "None"}
                        icon={<DoorOpenIcon className="size-3.5 text-muted-foreground" />}
                        open={openDoors}
                        onToggle={() => setOpenDoors((v) => !v)}
                        action={
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              setOpenDoors(true)
                              updateSpace(fIdx, sIdx, (s) => ({
                                ...s,
                                doors: [
                                  ...s.doors,
                                  {
                                    id: makeId("d"),
                                    wall: "N",
                                    offset_ft: roundQuarter(s.size.width_ft / 2),
                                    width_ft: Math.min(3, Math.max(1.5, s.size.width_ft - 0.5)),
                                    height_ft: 7,
                                    kind: "door",
                                    swing: "in",
                                  },
                                ],
                              }))
                            }}
                          >
                            <PlusIcon data-icon="inline-start" />
                            Add
                          </Button>
                        }
                      >
                        <div className="flex flex-col gap-2.5">
                          {sp.doors.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No doors on this room yet.</p>
                          ) : null}
                          {sp.doors.map((d, dIdx) => {
                            const wallLen = getWallLength(sp.size, d.wall)
                            return (
                              <div key={d.id} className="flex flex-col gap-2 rounded-md border bg-muted/15 p-2.5">
                                <div className="grid grid-cols-2 gap-2">
                                  <Field>
                                    <FieldLabel className="text-[11px]">Wall Side ({wallLen}&apos;)</FieldLabel>
                                    <Select
                                      items={SIDE_OPTIONS}
                                      value={d.wall}
                                      onValueChange={(v) => {
                                        if (!v) return
                                        const nextWall = v as Side
                                        const nextLen = getWallLength(sp.size, nextWall)
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          doors: s.doors.map((x, i) =>
                                            i === dIdx
                                              ? { ...x, wall: nextWall, offset_ft: roundQuarter(nextLen / 2) }
                                              : x
                                          ),
                                        }))
                                      }}
                                    >
                                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                      <SelectContent alignItemWithTrigger={false}><SelectGroup>{SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                                    </Select>
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-[11px]">Door Style</FieldLabel>
                                    <Select
                                      items={DOOR_KIND_OPTIONS}
                                      value={d.kind}
                                      onValueChange={(v) => {
                                        if (!v) return
                                        const kind = v as DoorKind
                                        const defs = getDefaultDoorProps(kind)
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          doors: s.doors.map((x, i) =>
                                            i === dIdx
                                              ? { ...x, kind, width_ft: Math.min(defs.width_ft, Math.max(1.5, wallLen - 0.5)), height_ft: defs.height_ft }
                                              : x
                                          ),
                                        }))
                                      }}
                                    >
                                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                      <SelectContent alignItemWithTrigger={false}><SelectGroup>{DOOR_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                                    </Select>
                                  </Field>
                                </div>

                                <div className="grid grid-cols-3 gap-2">
                                  <Field>
                                    <FieldLabel className="flex items-center justify-between text-[11px]">
                                      <span>Offset</span>
                                      <button
                                        type="button"
                                        className="text-[10px] text-primary hover:underline"
                                        onClick={() =>
                                          updateSpace(fIdx, sIdx, (s) => ({
                                            ...s,
                                            doors: s.doors.map((x, i) =>
                                              i === dIdx ? { ...x, offset_ft: roundQuarter(wallLen / 2) } : x
                                            ),
                                          }))
                                        }
                                      >
                                        Center
                                      </button>
                                    </FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={d.offset_ft}
                                      min={0}
                                      max={wallLen}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          doors: s.doors.map((x, i) => (i === dIdx ? { ...x, offset_ft: v } : x)),
                                        }), `door-off-${d.id}`)
                                      }
                                    />
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-[11px]">Width</FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={d.width_ft}
                                      min={1}
                                      max={20}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          doors: s.doors.map((x, i) => (i === dIdx ? { ...x, width_ft: v } : x)),
                                        }), `door-w-${d.id}`)
                                      }
                                    />
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-[11px]">Height</FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={d.height_ft}
                                      min={2}
                                      max={16}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          doors: s.doors.map((x, i) => (i === dIdx ? { ...x, height_ft: v } : x)),
                                        }), `door-h-${d.id}`)
                                      }
                                    />
                                  </Field>
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] text-muted-foreground">Swing</span>
                                    <Select
                                      items={DOOR_SWING_OPTIONS}
                                      value={d.swing ?? "in"}
                                      onValueChange={(v) =>
                                        v &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          doors: s.doors.map((x, i) =>
                                            i === dIdx ? { ...x, swing: v as "in" | "out" | "left" | "right" } : x
                                          ),
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="h-7 w-28 text-xs"><SelectValue /></SelectTrigger>
                                      <SelectContent alignItemWithTrigger={false}><SelectGroup>{DOOR_SWING_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                                    </Select>
                                  </div>
                                  <Button
                                    variant="ghost"
                                    size="xs"
                                    className="text-destructive"
                                    onClick={() =>
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        doors: s.doors.filter((_, i) => i !== dIdx),
                                      }))
                                    }
                                  >
                                    <Trash2Icon data-icon="inline-start" />
                                    Remove
                                  </Button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </Disclosure>

                      {/* WINDOWS */}
                      <Disclosure
                        label="Windows & Ventilators"
                        summary={sp.windows.length ? `${sp.windows.length} added` : "None"}
                        icon={<GridIcon className="size-3.5 text-muted-foreground" />}
                        open={openWindows}
                        onToggle={() => setOpenWindows((v) => !v)}
                        action={
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              setOpenWindows(true)
                              updateSpace(fIdx, sIdx, (s) => ({
                                ...s,
                                windows: [
                                  ...s.windows,
                                  {
                                    id: makeId("w"),
                                    wall: "E",
                                    offset_ft: roundQuarter(s.size.length_ft / 2),
                                    width_ft: Math.min(4.5, Math.max(1.5, s.size.length_ft - 0.5)),
                                    height_ft: 4.5,
                                    sill_height_ft: 3,
                                    kind: "window",
                                  },
                                ],
                              }))
                            }}
                          >
                            <PlusIcon data-icon="inline-start" />
                            Add
                          </Button>
                        }
                      >
                        <div className="flex flex-col gap-2.5">
                          {sp.windows.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No windows on this room yet.</p>
                          ) : null}
                          {sp.windows.map((w, wIdx) => {
                            const wallLen = getWallLength(sp.size, w.wall)
                            return (
                              <div key={w.id} className="flex flex-col gap-2 rounded-md border bg-muted/15 p-2.5">
                                <div className="grid grid-cols-2 gap-2">
                                  <Field>
                                    <FieldLabel className="text-[11px]">Wall Side ({wallLen}&apos;)</FieldLabel>
                                    <Select
                                      items={SIDE_OPTIONS}
                                      value={w.wall}
                                      onValueChange={(v) => {
                                        if (!v) return
                                        const nextWall = v as Side
                                        const nextLen = getWallLength(sp.size, nextWall)
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.map((x, i) =>
                                            i === wIdx
                                              ? { ...x, wall: nextWall, offset_ft: roundQuarter(nextLen / 2) }
                                              : x
                                          ),
                                        }))
                                      }}
                                    >
                                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                      <SelectContent alignItemWithTrigger={false}><SelectGroup>{SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                                    </Select>
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-[11px]">Type</FieldLabel>
                                    <Select
                                      items={WINDOW_KIND_OPTIONS}
                                      value={w.kind}
                                      onValueChange={(v) => {
                                        if (!v) return
                                        const kind = v as WindowKind
                                        const defs = getDefaultWindowProps(kind)
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.map((x, i) =>
                                            i === wIdx
                                              ? {
                                                  ...x,
                                                  kind,
                                                  width_ft: Math.min(defs.width_ft, Math.max(1, wallLen - 0.5)),
                                                  height_ft: defs.height_ft,
                                                  sill_height_ft: defs.sill_height_ft,
                                                }
                                              : x
                                          ),
                                        }))
                                      }}
                                    >
                                      <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                      <SelectContent alignItemWithTrigger={false}><SelectGroup>{WINDOW_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                                    </Select>
                                  </Field>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <Field>
                                    <FieldLabel className="flex items-center justify-between text-[11px]">
                                      <span>Offset</span>
                                      <button
                                        type="button"
                                        className="text-[10px] text-primary hover:underline"
                                        onClick={() =>
                                          updateSpace(fIdx, sIdx, (s) => ({
                                            ...s,
                                            windows: s.windows.map((x, i) =>
                                              i === wIdx ? { ...x, offset_ft: roundQuarter(wallLen / 2) } : x
                                            ),
                                          }))
                                        }
                                      >
                                        Center
                                      </button>
                                    </FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={w.offset_ft}
                                      min={0}
                                      max={wallLen}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.map((x, i) => (i === wIdx ? { ...x, offset_ft: v } : x)),
                                        }), `win-off-${w.id}`)
                                      }
                                    />
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-[11px]">Width</FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={w.width_ft}
                                      min={0.75}
                                      max={24}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.map((x, i) => (i === wIdx ? { ...x, width_ft: v } : x)),
                                        }), `win-w-${w.id}`)
                                      }
                                    />
                                  </Field>
                                </div>

                                <div className="grid grid-cols-3 items-end gap-2">
                                  <Field>
                                    <FieldLabel className="text-[11px]">Height</FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={w.height_ft}
                                      min={0.75}
                                      max={14}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.map((x, i) => (i === wIdx ? { ...x, height_ft: v } : x)),
                                        }), `win-h-${w.id}`)
                                      }
                                    />
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-[11px]">Sill Height</FieldLabel>
                                    <NumberInput
                                      className="h-8"
                                      value={w.sill_height_ft}
                                      min={0}
                                      max={12}
                                      step={0.25}
                                      unit="ft"
                                      onChange={(v) =>
                                        v != null &&
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.map((x, i) =>
                                            i === wIdx ? { ...x, sill_height_ft: v } : x
                                          ),
                                        }), `win-sill-${w.id}`)
                                      }
                                    />
                                  </Field>
                                  <div className="flex justify-end">
                                    <Button
                                      variant="ghost"
                                      size="icon-sm"
                                      title="Delete window"
                                      onClick={() =>
                                        updateSpace(fIdx, sIdx, (s) => ({
                                          ...s,
                                          windows: s.windows.filter((_, i) => i !== wIdx),
                                        }))
                                      }
                                    >
                                      <Trash2Icon className="text-destructive" />
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </Disclosure>

                      {/* FURNITURE */}
                      <Disclosure
                        label="Furniture"
                        summary={sp.furniture.length ? `${sp.furniture.length} item${sp.furniture.length === 1 ? "" : "s"}` : "None"}
                        icon={<SofaIcon className="size-3.5 text-muted-foreground" />}
                        open={openFurn}
                        onToggle={() => setOpenFurn((v) => !v)}
                        action={
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => {
                              setOpenFurn(true)
                              const def = FURNITURE_MAP.sofa_3
                              updateSpace(fIdx, sIdx, (s) => ({
                                ...s,
                                furniture: [
                                  ...s.furniture,
                                  {
                                    id: makeId("fn"),
                                    kind: def.kind,
                                    x_ft: roundQuarter(s.size.width_ft / 2),
                                    z_ft: roundQuarter(s.size.length_ft / 2),
                                    width_ft: Math.min(def.widthFt, Math.max(1.5, s.size.width_ft - 1)),
                                    depth_ft: Math.min(def.depthFt, Math.max(1.5, s.size.length_ft - 1)),
                                    height_ft: def.heightFt,
                                    rotation_deg: 0,
                                  },
                                ],
                              }))
                            }}
                          >
                            <PlusIcon data-icon="inline-start" />
                            Add
                          </Button>
                        }
                      >
                        <div className="flex flex-col gap-2">
                          {sp.furniture.length === 0 ? (
                            <p className="text-xs text-muted-foreground">No furniture in this room yet.</p>
                          ) : null}
                          {sp.furniture.map((fn, fnIdx) => (
                            <div key={fn.id} className="flex flex-col gap-2 rounded-md border bg-muted/15 p-2.5">
                              <div className="flex items-end gap-1.5">
                                <Field className="flex-1">
                                  <FieldLabel className="text-[11px]">Item</FieldLabel>
                                  <Select
                                    items={FURN_ITEMS}
                                    value={fn.kind}
                                    onValueChange={(v) => {
                                      if (!v) return
                                      const cat = FURNITURE_MAP[v as FurnitureKind]
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        furniture: s.furniture.map((x, i) =>
                                          i === fnIdx
                                            ? {
                                                ...x,
                                                kind: v as FurnitureKind,
                                                width_ft: cat.widthFt,
                                                depth_ft: cat.depthFt,
                                                height_ft: cat.heightFt,
                                                mount_height_ft: cat.defaultMountHeightFt ?? 0,
                                              }
                                            : x
                                        ),
                                      }))
                                    }}
                                  >
                                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                                    <SelectContent alignItemWithTrigger={false}><SelectGroup>{FURN_ITEMS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                                  </Select>
                                </Field>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-8 px-2 text-xs tabular-nums"
                                  title="Rotate 90°"
                                  onClick={() =>
                                    updateSpace(fIdx, sIdx, (s) => ({
                                      ...s,
                                      furniture: s.furniture.map((x, i) =>
                                        i === fnIdx ? { ...x, rotation_deg: (x.rotation_deg + 90) % 360 } : x
                                      ),
                                    }))
                                  }
                                >
                                  <RotateCwIcon data-icon="inline-start" />
                                  {fn.rotation_deg}°
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Center in room"
                                  onClick={() =>
                                    updateSpace(fIdx, sIdx, (s) => ({
                                      ...s,
                                      furniture: s.furniture.map((x, i) =>
                                        i === fnIdx
                                          ? {
                                              ...x,
                                              x_ft: roundQuarter(s.size.width_ft / 2),
                                              z_ft: roundQuarter(s.size.length_ft / 2),
                                            }
                                          : x
                                      ),
                                    }))
                                  }
                                >
                                  <CrosshairIcon />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  title="Delete furniture"
                                  onClick={() =>
                                    updateSpace(fIdx, sIdx, (s) => ({
                                      ...s,
                                      furniture: s.furniture.filter((_, i) => i !== fnIdx),
                                    }))
                                  }
                                >
                                  <Trash2Icon className="text-destructive" />
                                </Button>
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <Field>
                                  <FieldLabel className="text-[11px]">X (from room left)</FieldLabel>
                                  <NumberInput
                                    className="h-8"
                                    value={fn.x_ft}
                                    step={0.25}
                                    unit="ft"
                                    onChange={(v) =>
                                      v != null &&
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        furniture: s.furniture.map((x, i) => (i === fnIdx ? { ...x, x_ft: v } : x)),
                                      }), `fn-x-${fn.id}`)
                                    }
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel className="text-[11px]">Z (from room top)</FieldLabel>
                                  <NumberInput
                                    className="h-8"
                                    value={fn.z_ft}
                                    step={0.25}
                                    unit="ft"
                                    onChange={(v) =>
                                      v != null &&
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        furniture: s.furniture.map((x, i) => (i === fnIdx ? { ...x, z_ft: v } : x)),
                                      }), `fn-z-${fn.id}`)
                                    }
                                  />
                                </Field>
                              </div>

                              <div className="grid grid-cols-3 gap-2">
                                <Field>
                                  <FieldLabel className="text-[10px]">Width</FieldLabel>
                                  <NumberInput
                                    className="h-7"
                                    value={fn.width_ft}
                                    min={0.5}
                                    max={40}
                                    step={0.25}
                                    unit="ft"
                                    onChange={(v) =>
                                      v != null &&
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        furniture: s.furniture.map((x, i) => (i === fnIdx ? { ...x, width_ft: v } : x)),
                                      }), `fn-w-${fn.id}`)
                                    }
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel className="text-[10px]">Depth</FieldLabel>
                                  <NumberInput
                                    className="h-7"
                                    value={fn.depth_ft}
                                    min={0.5}
                                    max={40}
                                    step={0.25}
                                    unit="ft"
                                    onChange={(v) =>
                                      v != null &&
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        furniture: s.furniture.map((x, i) => (i === fnIdx ? { ...x, depth_ft: v } : x)),
                                      }), `fn-d-${fn.id}`)
                                    }
                                  />
                                </Field>
                                <Field>
                                  <FieldLabel className="text-[10px]">Height</FieldLabel>
                                  <NumberInput
                                    className="h-7"
                                    value={fn.height_ft}
                                    min={0.3}
                                    max={20}
                                    step={0.25}
                                    unit="ft"
                                    onChange={(v) =>
                                      v != null &&
                                      updateSpace(fIdx, sIdx, (s) => ({
                                        ...s,
                                        furniture: s.furniture.map((x, i) => (i === fnIdx ? { ...x, height_ft: v } : x)),
                                      }), `fn-h-${fn.id}`)
                                    }
                                  />
                                </Field>
                              </div>
                            </div>
                          ))}
                        </div>
                      </Disclosure>

                      {/* ADVANCED & APPEARANCE */}
                      <Disclosure
                        label="Advanced & appearance"
                        summary={`Height ${sp.ceiling_height_ft ?? activeFloor.default_wall_height_ft}'`}
                        icon={<Settings2Icon className="size-3.5 text-muted-foreground" />}
                        open={openAdvancedRoom}
                        onToggle={() => setOpenAdvancedRoom((v) => !v)}
                      >
                        <FieldGroup>
                          <div className="grid grid-cols-2 gap-2.5">
                            <Field>
                              <FieldLabel>Wall Height</FieldLabel>
                              <NumberInput
                                value={sp.ceiling_height_ft}
                                allowEmpty
                                min={1}
                                max={30}
                                step={0.5}
                                unit="ft"
                                placeholder={`${activeFloor.default_wall_height_ft}`}
                                onChange={(v) =>
                                  updateSpace(fIdx, sIdx, (s) => ({ ...s, ceiling_height_ft: v }), `ch-${sp.id}`)
                                }
                              />
                            </Field>
                            <Field>
                              <FieldLabel>Wall Thickness</FieldLabel>
                              <NumberInput
                                value={sp.wall_thickness_in}
                                allowEmpty
                                min={2}
                                max={36}
                                step={0.5}
                                unit="in"
                                placeholder='9 / 4.5'
                                onChange={(v) =>
                                  updateSpace(fIdx, sIdx, (s) => ({ ...s, wall_thickness_in: v }), `wt-${sp.id}`)
                                }
                              />
                            </Field>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-center justify-between rounded-md border px-2.5 py-2 text-xs">
                              <span>Count in Carpet</span>
                              <Switch
                                checked={sp.include_in_carpet}
                                onCheckedChange={(checked) =>
                                  updateSpace(fIdx, sIdx, (s) => ({ ...s, include_in_carpet: checked }))
                                }
                              />
                            </div>
                            <div className="flex items-center justify-between rounded-md border px-2.5 py-2 text-xs">
                              <span>Double Height</span>
                              <Switch
                                checked={Boolean(sp.double_height)}
                                onCheckedChange={(checked) =>
                                  updateSpace(fIdx, sIdx, (s) => ({ ...s, double_height: checked }))
                                }
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between rounded-md border px-2.5 py-2 text-xs">
                            <span>Show Room Label in 2D / 3D</span>
                            <Switch
                              checked={sp.show_label}
                              onCheckedChange={(checked) =>
                                updateSpace(fIdx, sIdx, (s) => ({ ...s, show_label: checked }))
                              }
                            />
                          </div>

                          <Field>
                            <FieldLabel className="flex items-center justify-between">
                              <span>2D Room Fill Tint</span>
                              {sp.color ? (
                                <button
                                  type="button"
                                  className="text-[10px] text-primary hover:underline"
                                  onClick={() => updateSpace(fIdx, sIdx, (s) => ({ ...s, color: null }))}
                                >
                                  Reset
                                </button>
                              ) : null}
                            </FieldLabel>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {ROOM_COLOR_SWATCHES.map((swatch) => (
                                <button
                                  key={swatch}
                                  type="button"
                                  onClick={() => updateSpace(fIdx, sIdx, (s) => ({ ...s, color: swatch }))}
                                  className={cn(
                                    "size-6 rounded-md border transition-transform hover:scale-110",
                                    sp.color === swatch ? "ring-2 ring-primary ring-offset-1" : "border-border"
                                  )}
                                  style={{ backgroundColor: swatch }}
                                  aria-label={`Tint ${swatch}`}
                                />
                              ))}
                            </div>
                          </Field>

                          <Field>
                            <FieldLabel className="flex items-center justify-between">
                              <span>Declared Area</span>
                              {sp.area_sqft != null && Math.abs(sp.area_sqft - spArea) > 1 ? (
                                <button
                                  type="button"
                                  className="text-[10px] font-semibold text-primary underline"
                                  onClick={() => updateSpace(fIdx, sIdx, (s) => ({ ...s, area_sqft: spArea }))}
                                >
                                  Sync to {spArea}
                                </button>
                              ) : null}
                            </FieldLabel>
                            <NumberInput
                              value={sp.area_sqft}
                              allowEmpty
                              min={1}
                              step={5}
                              unit="ft²"
                              placeholder={`${spArea} (auto)`}
                              onChange={(v) =>
                                updateSpace(fIdx, sIdx, (s) => ({ ...s, area_sqft: v }), `area-${sp.id}`)
                              }
                            />
                          </Field>
                        </FieldGroup>
                      </Disclosure>
                    </div>
                  </div>
                )
              })()
            ) : activeFloor ? (
              /* ==================== FLOOR OVERVIEW: ROOM LIST ==================== */
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold">{activeFloor.name}</h2>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Built-up: {formatArea(activeFloorArea?.built_up_sqft ?? 0, unit)} · Carpet:{" "}
                      {formatArea(activeFloorArea?.carpet_sqft ?? 0, unit)} · Wall H:{" "}
                      {activeFloor.default_wall_height_ft}&apos;
                    </p>
                  </div>

                  <Popover open={presetOpen} onOpenChange={setPresetOpen}>
                    <PopoverTrigger render={<Button size="sm" />}>
                      <PlusIcon data-icon="inline-start" />
                      Add Room
                    </PopoverTrigger>
                    <PopoverContent align="end" className="w-60 p-2">
                      <div className="mb-1.5 px-1 text-xs font-semibold">Pick a room preset</div>
                      <div className="grid grid-cols-1 gap-1">
                        {QUICK_ROOM_PRESETS.map((preset) => {
                          const meta = ROOM_TYPE_MAP[preset.type]
                          return (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => addPresetRoom(fIdx, preset)}
                              className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted"
                            >
                              <span className="flex items-center gap-2">
                                <span className="size-2.5 rounded-full border" style={{ backgroundColor: meta.fill2d, borderColor: meta.stroke2d }} />
                                {preset.label}
                              </span>
                              <span className="text-[11px] text-muted-foreground tabular-nums">
                                {preset.w}&apos;×{preset.l}&apos;
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>

                {/* Quick search when floor has 5+ rooms */}
                {activeFloor.built_up_area.spaces.length >= 5 ? (
                  <div className="relative">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={roomQuery}
                      onChange={(e) => setRoomQuery(e.target.value)}
                      placeholder="Filter rooms by name or type..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                ) : null}

                {/* Room Cards */}
                <div className="flex flex-col gap-1.5">
                  {filteredSpaces.map((sp) => {
                    const meta = ROOM_TYPE_MAP[sp.type] ?? ROOM_TYPE_MAP.custom
                    const matMeta = FLOOR_MATERIALS.find((m) => m.value === sp.floor_material)
                    const spErr = Boolean(errorSpaceIds?.has(sp.id))
                    const spArea = sp.size.width_ft * sp.size.length_ft
                    const diffH =
                      sp.ceiling_height_ft != null &&
                      sp.type !== "balcony" &&
                      sp.type !== "terrace" &&
                      Math.abs(sp.ceiling_height_ft - activeFloor.default_wall_height_ft) > 0.05

                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => {
                          setEditingSpaceId(sp.id)
                          setOpenDoors(false)
                          setOpenWindows(false)
                          setOpenFurn(false)
                          setOpenAdvancedRoom(false)
                          onSelectSpace?.(activeFloor.id, sp.id)
                        }}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors hover:bg-muted/60",
                          spErr ? "border-destructive bg-destructive/5" : "bg-card"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="size-3 shrink-0 rounded-full border"
                            style={{ backgroundColor: sp.color || meta.fill2d, borderColor: spErr ? "#dc2626" : meta.stroke2d }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-sm font-medium">{sp.name}</span>
                              {sp.double_height ? (
                                <Badge variant={spErr ? "destructive" : "outline"} className="px-1.5 py-0 text-[9px]">
                                  Double H
                                </Badge>
                              ) : diffH ? (
                                <Badge variant={spErr ? "destructive" : "outline"} className="px-1.5 py-0 text-[9px]">
                                  H:{sp.ceiling_height_ft}&apos;
                                </Badge>
                              ) : null}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {matMeta?.label ?? sp.floor_material}
                              {sp.doors.length > 0 ? ` · ${sp.doors.length} door${sp.doors.length > 1 ? "s" : ""}` : ""}
                              {sp.windows.length > 0 ? ` · ${sp.windows.length} window${sp.windows.length > 1 ? "s" : ""}` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right tabular-nums">
                            <div className="text-xs font-semibold">{formatArea(spArea, unit)}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {formatDimensions(sp.size.width_ft, sp.size.length_ft)}
                            </div>
                          </div>
                          <ChevronRightIcon className="size-4 text-muted-foreground" />
                        </div>
                      </button>
                    )
                  })}

                  {activeFloor.built_up_area.spaces.length === 0 ? (
                    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground">
                      <p>No rooms on this floor yet. Click <strong>Add Room</strong> above.</p>
                      {fIdx > 0 && plan.floors[fIdx - 1].built_up_area.spaces.length > 0 ? (
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            const cloned = cloneFloorSpec(plan.floors[fIdx - 1], activeFloor.level_index, activeFloor.name)
                            updateFloor(fIdx, (f) => ({
                              ...f,
                              built_up_area: cloned.built_up_area,
                            }))
                          }}
                        >
                          <CopyIcon data-icon="inline-start" />
                          Copy Layout from {plan.floors[fIdx - 1].name}
                        </Button>
                      ) : null}
                    </div>
                  ) : filteredSpaces.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                      No rooms matching &ldquo;{roomQuery}&rdquo;.
                    </div>
                  ) : null}
                </div>

                <Separator />

                {/* Floor Settings & Footprint */}
                <Disclosure
                  label="Floor settings & footprint"
                  summary={`H ${activeFloor.default_wall_height_ft}' · ${activeFloor.default_exterior_wall_thickness_in ?? 9}"/${activeFloor.default_interior_wall_thickness_in ?? 4.5}" walls · ${formatDimensions(activeFloor.built_up_area.footprint.width_ft, activeFloor.built_up_area.footprint.length_ft)}`}
                  icon={<Settings2Icon className="size-3.5 text-muted-foreground" />}
                  open={showFloorSettings}
                  onToggle={() => setShowFloorSettings((v) => !v)}
                >
                  <FieldGroup>
                    <div className="grid grid-cols-3 gap-2">
                      <Field>
                        <FieldLabel>Floor Name</FieldLabel>
                        <Input
                          value={activeFloor.name}
                          onChange={(e) => updateFloor(fIdx, (f) => ({ ...f, name: e.target.value }), `fname-${activeFloor.id}`)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Wall Height</FieldLabel>
                        <NumberInput
                          value={activeFloor.default_wall_height_ft}
                          min={5}
                          max={30}
                          step={0.5}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updateFloor(fIdx, (f) => ({ ...f, default_wall_height_ft: v }), `fh-${activeFloor.id}`)
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Slab</FieldLabel>
                        <NumberInput
                          value={activeFloor.slab_thickness_ft}
                          min={0.2}
                          max={2.5}
                          step={0.1}
                          unit="ft"
                          onChange={(v) =>
                            v != null && updateFloor(fIdx, (f) => ({ ...f, slab_thickness_ft: v }), `fs-${activeFloor.id}`)
                          }
                        />
                      </Field>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Field>
                        <FieldLabel>Exterior Wall Thickness</FieldLabel>
                        <NumberInput
                          value={activeFloor.default_exterior_wall_thickness_in ?? 9}
                          min={3}
                          max={24}
                          step={0.5}
                          unit="in"
                          onChange={(v) =>
                            v != null &&
                            updateFloor(
                              fIdx,
                              (f) => ({ ...f, default_exterior_wall_thickness_in: v }),
                              `fextw-${activeFloor.id}`
                            )
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Interior Wall Thickness</FieldLabel>
                        <NumberInput
                          value={activeFloor.default_interior_wall_thickness_in ?? 4.5}
                          min={2}
                          max={18}
                          step={0.5}
                          unit="in"
                          onChange={(v) =>
                            v != null &&
                            updateFloor(
                              fIdx,
                              (f) => ({ ...f, default_interior_wall_thickness_in: v }),
                              `fintw-${activeFloor.id}`
                            )
                          }
                        />
                      </Field>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <Field>
                        <FieldLabel>Left / W</FieldLabel>
                        <NumberInput
                          value={activeFloor.built_up_area.footprint.x_ft}
                          min={0}
                          step={0.5}
                          onChange={(v) =>
                            v != null && updateBuiltUp(fIdx, (b) => ({ ...b, footprint: { ...b.footprint, x_ft: v } }), `fpx-${activeFloor.id}`)
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Top / N</FieldLabel>
                        <NumberInput
                          value={activeFloor.built_up_area.footprint.z_ft}
                          min={0}
                          step={0.5}
                          onChange={(v) =>
                            v != null && updateBuiltUp(fIdx, (b) => ({ ...b, footprint: { ...b.footprint, z_ft: v } }), `fpz-${activeFloor.id}`)
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Width</FieldLabel>
                        <NumberInput
                          value={activeFloor.built_up_area.footprint.width_ft}
                          min={2}
                          step={0.5}
                          onChange={(v) =>
                            v != null && updateBuiltUp(fIdx, (b) => ({ ...b, footprint: { ...b.footprint, width_ft: v } }), `fpw-${activeFloor.id}`)
                          }
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Length</FieldLabel>
                        <NumberInput
                          value={activeFloor.built_up_area.footprint.length_ft}
                          min={2}
                          step={0.5}
                          onChange={(v) =>
                            v != null && updateBuiltUp(fIdx, (b) => ({ ...b, footprint: { ...b.footprint, length_ft: v } }), `fpl-${activeFloor.id}`)
                          }
                        />
                      </Field>
                    </div>
                    <Field>
                      <FieldLabel className="flex items-center justify-between">
                        <span>Target Built-up Area (optional)</span>
                        {activeFloorArea ? (
                          <button
                            type="button"
                            className="text-[10px] text-primary hover:underline"
                            onClick={() =>
                              updateBuiltUp(fIdx, (b) => ({
                                ...b,
                                target_sqft: Math.round(activeFloorArea.built_up_sqft),
                              }))
                            }
                          >
                            Sync to {Math.round(activeFloorArea.built_up_sqft)}
                          </button>
                        ) : null}
                      </FieldLabel>
                      <NumberInput
                        value={activeFloor.built_up_area.target_sqft}
                        allowEmpty
                        min={1}
                        step={25}
                        unit="ft²"
                        placeholder={`${Math.round(activeFloorArea?.built_up_sqft ?? 0)}`}
                        onChange={(v) =>
                          updateBuiltUp(fIdx, (b) => ({ ...b, target_sqft: v }), `ftarget-${activeFloor.id}`)
                        }
                      />
                    </Field>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={plan.floors.length >= 6}
                        onClick={() => cloneActiveFloorAsNew(fIdx)}
                      >
                        <CopyIcon data-icon="inline-start" />
                        Clone as New Floor
                      </Button>
                      {plan.floors.length > 1 ? (
                        <Button
                          variant="ghost"
                          size="xs"
                          className="text-destructive"
                          onClick={() => deleteFloor(fIdx)}
                        >
                          <Trash2Icon data-icon="inline-start" />
                          Delete Floor
                        </Button>
                      ) : null}
                    </div>
                  </FieldGroup>
                </Disclosure>

                {/* Stairs & Custom Walls */}
                <Disclosure
                  label="Stairs & custom walls"
                  summary={`${activeFloor.built_up_area.stairs.length} stair · ${activeFloor.built_up_area.custom_walls.length} wall`}
                  open={showFloorExtras}
                  onToggle={() => setShowFloorExtras((v) => !v)}
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-medium">
                      <span>Stairs ({activeFloor.built_up_area.stairs.length})</span>
                      <div className="flex items-center gap-1">
                        {fIdx > 0 && plan.floors[fIdx - 1].built_up_area.stairs.length > 0 ? (
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              const lowerStairs = plan.floors[fIdx - 1].built_up_area.stairs
                              updateBuiltUp(fIdx, (b) => ({
                                ...b,
                                stairs: lowerStairs.map((st) => ({
                                  ...st,
                                  id: makeId("st"),
                                  position: { ...st.position },
                                  size: { ...st.size },
                                })),
                              }))
                            }}
                          >
                            Align w/ {plan.floors[fIdx - 1].name}
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            updateBuiltUp(fIdx, (b) => ({
                              ...b,
                              stairs: [
                                ...b.stairs,
                                {
                                  id: makeId("st"),
                                  position: { x_ft: b.footprint.x_ft + 0.5, z_ft: b.footprint.z_ft + 0.5 },
                                  size: { width_ft: 7, length_ft: 10 },
                                  direction: "S",
                                  style: "u_turn",
                                  steps: 17,
                                },
                              ],
                            }))
                          }
                        >
                          <PlusIcon data-icon="inline-start" />
                          Add Stair
                        </Button>
                      </div>
                    </div>

                    {activeFloor.built_up_area.stairs.map((st, stIdx) => (
                      <div key={st.id} className="flex flex-col gap-2 rounded-md border bg-muted/15 p-2">
                        <div className="grid grid-cols-4 gap-1.5">
                          <Field>
                            <FieldLabel className="text-[10px]">Left / W</FieldLabel>
                            <NumberInput className="h-7" value={st.position.x_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, position: { ...x.position, x_ft: v } } : x) }), `st-x-${st.id}`)} />
                          </Field>
                          <Field>
                            <FieldLabel className="text-[10px]">Top / N</FieldLabel>
                            <NumberInput className="h-7" value={st.position.z_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, position: { ...x.position, z_ft: v } } : x) }), `st-z-${st.id}`)} />
                          </Field>
                          <Field>
                            <FieldLabel className="text-[10px]">Width</FieldLabel>
                            <NumberInput className="h-7" value={st.size.width_ft} min={2} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, size: { ...x.size, width_ft: v } } : x) }), `st-w-${st.id}`)} />
                          </Field>
                          <Field>
                            <FieldLabel className="text-[10px]">Length</FieldLabel>
                            <NumberInput className="h-7" value={st.size.length_ft} min={2} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, size: { ...x.size, length_ft: v } } : x) }), `st-l-${st.id}`)} />
                          </Field>
                        </div>
                        <div className="grid grid-cols-7 items-end gap-1.5">
                          <Field className="col-span-2">
                            <FieldLabel className="text-[10px]">Style</FieldLabel>
                            <Select items={STAIR_STYLE_OPTIONS} value={st.style} onValueChange={(v) => v && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, style: v as StairStyle } : x) }))}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent alignItemWithTrigger={false}><SelectGroup>{STAIR_STYLE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                            </Select>
                          </Field>
                          <Field className="col-span-2">
                            <FieldLabel className="text-[10px]">Direction</FieldLabel>
                            <Select items={SIDE_OPTIONS} value={st.direction} onValueChange={(v) => v && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, direction: v as Side } : x) }))}>
                              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                              <SelectContent alignItemWithTrigger={false}><SelectGroup>{SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                            </Select>
                          </Field>
                          <Field className="col-span-2">
                            <FieldLabel className="text-[10px]">Steps</FieldLabel>
                            <NumberInput className="h-7" value={st.steps} min={4} max={40} step={1} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.map((x, i) => i === stIdx ? { ...x, steps: Math.round(v) } : x) }), `st-s-${st.id}`)} />
                          </Field>
                          <div className="flex justify-end">
                            <Button variant="ghost" size="icon-xs" title="Delete stair" onClick={() => updateBuiltUp(fIdx, (b) => ({ ...b, stairs: b.stairs.filter((_, i) => i !== stIdx) }))}>
                              <Trash2Icon className="text-destructive" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}

                    <Separator />
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span>Custom Walls ({activeFloor.built_up_area.custom_walls.length})</span>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          updateBuiltUp(fIdx, (b) => ({
                            ...b,
                            custom_walls: [
                              ...b.custom_walls,
                              {
                                id: makeId("cw"),
                                start: { x_ft: b.footprint.x_ft, z_ft: b.footprint.z_ft },
                                end: { x_ft: b.footprint.x_ft + 10, z_ft: b.footprint.z_ft },
                                height_ft: activeFloor.default_wall_height_ft,
                                thickness_in: 9,
                                kind: "exterior",
                                doors: [],
                                windows: [],
                              },
                            ],
                          }))
                        }
                      >
                        <PlusIcon data-icon="inline-start" />
                        Add Wall
                      </Button>
                    </div>
                    {activeFloor.built_up_area.custom_walls.map((cw, cwIdx) => {
                      const len = roundTenth(Math.hypot(cw.end.x_ft - cw.start.x_ft, cw.end.z_ft - cw.start.z_ft))
                      return (
                        <div key={cw.id} className="flex flex-col gap-2 rounded-md border bg-muted/15 p-2">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <button
                              type="button"
                              onClick={() =>
                                onSelectElement?.({
                                  kind: "wall",
                                  floorId: activeFloor.id,
                                  wallId: cw.id,
                                })
                              }
                              className="font-mono text-left text-primary hover:underline"
                              title="Open full wall details (length, finish, doors & windows)"
                            >
                              {cw.id} · {len}&apos; · {cw.doors.length + cw.windows.length} op →
                            </button>
                            <Button variant="ghost" size="icon-xs" onClick={() => updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.filter((_, i) => i !== cwIdx) }))}>
                              <Trash2Icon className="text-destructive" />
                            </Button>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            <Field>
                              <FieldLabel className="text-[10px]">Start X</FieldLabel>
                              <NumberInput className="h-7" value={cw.start.x_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, start: { ...x.start, x_ft: v } } : x) }), `cwsx-${cw.id}`)} />
                            </Field>
                            <Field>
                              <FieldLabel className="text-[10px]">Start Z</FieldLabel>
                              <NumberInput className="h-7" value={cw.start.z_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, start: { ...x.start, z_ft: v } } : x) }), `cwsz-${cw.id}`)} />
                            </Field>
                            <Field>
                              <FieldLabel className="text-[10px]">End X</FieldLabel>
                              <NumberInput className="h-7" value={cw.end.x_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, end: { ...x.end, x_ft: v } } : x) }), `cwex-${cw.id}`)} />
                            </Field>
                            <Field>
                              <FieldLabel className="text-[10px]">End Z</FieldLabel>
                              <NumberInput className="h-7" value={cw.end.z_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, end: { ...x.end, z_ft: v } } : x) }), `cwez-${cw.id}`)} />
                            </Field>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            <Field>
                              <FieldLabel className="text-[10px]">Height</FieldLabel>
                              <NumberInput className="h-7" value={cw.height_ft} min={0.5} max={35} step={0.5} unit="ft" onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, height_ft: v } : x) }), `cwh-${cw.id}`)} />
                            </Field>
                            <Field>
                              <FieldLabel className="text-[10px]">Thick</FieldLabel>
                              <NumberInput className="h-7" value={cw.thickness_in} min={1} max={36} step={0.5} unit="in" onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, thickness_in: v } : x) }), `cwt-${cw.id}`)} />
                            </Field>
                            <Field className="col-span-2">
                              <FieldLabel className="text-[10px]">Kind</FieldLabel>
                              <Select items={WALL_KIND_OPTIONS} value={cw.kind} onValueChange={(v) => v && updateBuiltUp(fIdx, (b) => ({ ...b, custom_walls: b.custom_walls.map((x, i) => i === cwIdx ? { ...x, kind: v as WallKind } : x) }))}>
                                <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                                <SelectContent alignItemWithTrigger={false}><SelectGroup>{WALL_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                              </Select>
                            </Field>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </Disclosure>

                {/* RCC Columns */}
                <Disclosure
                  label="RCC columns"
                  summary={`${activeFloor.built_up_area.columns.length} column${activeFloor.built_up_area.columns.length === 1 ? "" : "s"}`}
                  icon={<Columns3Icon className="size-3.5 text-muted-foreground" />}
                  open={showColumns}
                  onToggle={() => setShowColumns((v) => !v)}
                  action={
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setShowColumns(true)
                        updateBuiltUp(fIdx, (b) => ({
                          ...b,
                          columns: [
                            ...b.columns,
                            {
                              id: makeId("col"),
                              position: { x_ft: b.footprint.x_ft, z_ft: b.footprint.z_ft },
                              width_in: 9,
                              depth_in: 12,
                            },
                          ],
                        }))
                      }}
                    >
                      <PlusIcon data-icon="inline-start" />
                      Add
                    </Button>
                  }
                >
                  <div className="flex flex-col gap-2">
                    {fIdx > 0 && plan.floors[0].built_up_area.columns.length > 0 ? (
                      <Button
                        variant="outline"
                        size="xs"
                        className="w-fit"
                        onClick={() => {
                          const baseCols = plan.floors[0].built_up_area.columns
                          updateBuiltUp(fIdx, (b) => ({
                            ...b,
                            columns: baseCols.map((c) => ({
                              ...c,
                              id: makeId("col"),
                              position: { ...c.position },
                            })),
                          }))
                        }}
                      >
                        <CopyIcon data-icon="inline-start" />
                        Copy Columns from Ground Floor
                      </Button>
                    ) : null}
                    {activeFloor.built_up_area.columns.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No structural columns on this floor.</p>
                    ) : null}
                    {activeFloor.built_up_area.columns.map((col, cIdx) => (
                      <div key={col.id} className="grid grid-cols-5 items-end gap-1.5 rounded-md border bg-muted/15 p-2">
                        <Field>
                          <FieldLabel className="text-[10px]">X (ft)</FieldLabel>
                          <NumberInput className="h-7" value={col.position.x_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, columns: b.columns.map((x, i) => i === cIdx ? { ...x, position: { ...x.position, x_ft: v } } : x) }), `col-x-${col.id}`)} />
                        </Field>
                        <Field>
                          <FieldLabel className="text-[10px]">Z (ft)</FieldLabel>
                          <NumberInput className="h-7" value={col.position.z_ft} min={0} step={0.5} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, columns: b.columns.map((x, i) => i === cIdx ? { ...x, position: { ...x.position, z_ft: v } } : x) }), `col-z-${col.id}`)} />
                        </Field>
                        <Field>
                          <FieldLabel className="text-[10px]">W (in)</FieldLabel>
                          <NumberInput className="h-7" value={col.width_in} min={4} max={48} step={1} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, columns: b.columns.map((x, i) => i === cIdx ? { ...x, width_in: v } : x) }), `col-w-${col.id}`)} />
                        </Field>
                        <Field>
                          <FieldLabel className="text-[10px]">D (in)</FieldLabel>
                          <NumberInput className="h-7" value={col.depth_in} min={4} max={48} step={1} onChange={(v) => v != null && updateBuiltUp(fIdx, (b) => ({ ...b, columns: b.columns.map((x, i) => i === cIdx ? { ...x, depth_in: v } : x) }), `col-d-${col.id}`)} />
                        </Field>
                        <div className="flex justify-end">
                          <Button variant="ghost" size="icon-xs" title="Delete column" onClick={() => updateBuiltUp(fIdx, (b) => ({ ...b, columns: b.columns.filter((_, i) => i !== cIdx) }))}>
                            <Trash2Icon className="text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Disclosure>
              </div>
            ) : null}
          </div>
        </ScrollArea>
      </div>
    )
  }
)
