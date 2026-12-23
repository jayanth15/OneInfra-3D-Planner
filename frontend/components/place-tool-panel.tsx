"use client"

import * as React from "react"
import {
  BrickWallIcon,
  Columns3Icon,
  DoorOpenIcon,
  GridIcon,
  LayersIcon,
  MousePointer2Icon,
  PaintBucketIcon,
  RotateCwIcon,
  SofaIcon,
  SparklesIcon,
  SquareDashedIcon,
  SquarePlusIcon,
  TrendingUpIcon,
  Wand2Icon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NumberInput } from "@/components/ui/number-input"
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
import { getDefaultDoorProps, getDefaultWindowProps } from "@/lib/plan-mutations"
import type {
  DoorKind,
  FloorMaterial,
  FurnitureKind,
  RoomType,
  Side,
  StairStyle,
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
  type FurnitureCategory,
} from "@/lib/room-catalog"
import { cn } from "@/lib/utils"
import { QUICK_MAP_ROOM_PRESETS } from "@/lib/wall-room-mapper"

export type PlacementTool =
  | { mode: "select" }
  | {
      mode: "wall"
      height_ft: number
      thickness_in: number
      kind: WallKind
      continuous: boolean
    }
  | {
      mode: "map_room"
      type: RoomType
      name: string
      ceiling_height_ft: number | null
      floor_material: FloorMaterial
    }
  | {
      mode: "room"
      type: RoomType
      name: string
      width_ft: number
      length_ft: number
      ceiling_height_ft: number | null
      floor_material: FloorMaterial
    }
  | {
      mode: "door"
      kind: DoorKind
      width_ft: number
      height_ft: number
    }
  | {
      mode: "window"
      kind: WindowKind
      width_ft: number
      height_ft: number
      sill_height_ft: number
    }
  | {
      mode: "stair"
      width_ft: number
      length_ft: number
      style: StairStyle
      direction: Side
      steps: number
    }
  | {
      mode: "column"
      width_in: number
      depth_in: number
    }
  | {
      mode: "furniture"
      kind: FurnitureKind
      width_ft: number
      depth_ft: number
      height_ft: number
      mount_height_ft?: number
      rotation_deg: number
    }

const ROOM_TYPE_ITEMS = ROOM_TYPES.map((r) => ({ label: r.label, value: r.type }))
const MATERIAL_ITEMS = FLOOR_MATERIALS.map((m) => ({ label: m.label, value: m.value }))

const FURN_CATEGORY_FILTERS: Array<{ id: "all" | FurnitureCategory; label: string }> = [
  { id: "all", label: "All" },
  { id: "Sanitary & Bath", label: "Sanitary" },
  { id: "Living & Dining", label: "Living" },
  { id: "Bedroom & Study", label: "Bedroom" },
  { id: "Kitchen", label: "Kitchen" },
  { id: "Wall & Ceiling Appliances", label: "AC & Wall" },
  { id: "Cars & Exterior", label: "Cars" },
]

const WALL_KIND_OPTIONS: Array<{ label: string; value: WallKind }> = [
  { label: 'Exterior (9")', value: "exterior" },
  { label: 'Interior (4.5")', value: "interior" },
  { label: "Parapet (3.5')", value: "parapet" },
  { label: "Glass Wall", value: "glass" },
]

const WINDOW_KIND_OPTIONS: Array<{ label: string; value: WindowKind }> = [
  { label: "Standard Window", value: "window" },
  { label: "French Window", value: "french_window" },
  { label: "Bath Ventilator", value: "ventilator" },
]

const STAIR_STYLE_OPTIONS: Array<{ label: string; value: StairStyle }> = [
  { label: "U-Turn", value: "u_turn" },
  { label: "Straight", value: "straight" },
  { label: "L-Turn", value: "l_turn" },
]

const SIDE_OPTIONS: Array<{ label: string; value: Side }> = [
  { label: "North", value: "N" },
  { label: "East", value: "E" },
  { label: "South", value: "S" },
  { label: "West", value: "W" },
]

interface PlaceToolPanelProps {
  tool: PlacementTool
  onChangeTool: (next: PlacementTool) => void
  defaultWallHeightFt: number
  defaultExteriorWallIn: number
  detectedZoneCount?: number
  onGenerateOuterWalls?: () => void
  onAutoGenerateColumns: () => void
  onOpenAI?: () => void
  onOpenMCP: () => void
}

export function PlaceToolPanel({
  tool,
  onChangeTool,
  defaultWallHeightFt,
  defaultExteriorWallIn,
  detectedZoneCount = 0,
  onGenerateOuterWalls,
  onAutoGenerateColumns,
  onOpenAI,
  onOpenMCP,
}: PlaceToolPanelProps) {
  const [furnCategory, setFurnCategory] = React.useState<"all" | FurnitureCategory>("all")

  const filteredFurnCatalog = React.useMemo(
    () =>
      furnCategory === "all"
        ? FURNITURE_CATALOG
        : FURNITURE_CATALOG.filter((f) => f.category === furnCategory),
    [furnCategory]
  )
  const filteredFurnItems = React.useMemo(
    () => filteredFurnCatalog.map((f) => ({ label: f.label, value: f.kind })),
    [filteredFurnCatalog]
  )

  const selectMode = (mode: PlacementTool["mode"]) => {
    switch (mode) {
      case "select":
        onChangeTool({ mode: "select" })
        break
      case "wall":
        onChangeTool({
          mode: "wall",
          height_ft: defaultWallHeightFt,
          thickness_in: defaultExteriorWallIn,
          kind: "exterior",
          continuous: true,
        })
        break
      case "map_room": {
        const meta = ROOM_TYPE_MAP.living
        onChangeTool({
          mode: "map_room",
          type: "living",
          name: "Living Hall",
          ceiling_height_ft: defaultWallHeightFt,
          floor_material: meta.defaultMaterial,
        })
        break
      }
      case "room": {
        const meta = ROOM_TYPE_MAP.bedroom
        onChangeTool({
          mode: "room",
          type: "bedroom",
          name: "Bedroom",
          width_ft: meta.defaultWidthFt,
          length_ft: meta.defaultDepthFt,
          ceiling_height_ft: defaultWallHeightFt,
          floor_material: meta.defaultMaterial,
        })
        break
      }
      case "door":
        onChangeTool({ mode: "door", kind: "door", width_ft: 3, height_ft: 7 })
        break
      case "window":
        onChangeTool({ mode: "window", kind: "window", width_ft: 4.5, height_ft: 4.5, sill_height_ft: 3 })
        break
      case "stair":
        onChangeTool({ mode: "stair", width_ft: 7, length_ft: 10, style: "u_turn", direction: "S", steps: 17 })
        break
      case "column":
        onChangeTool({ mode: "column", width_in: 9, depth_in: 12 })
        break
      case "furniture": {
        const def = FURNITURE_MAP.bed_king
        onChangeTool({
          mode: "furniture",
          kind: def.kind,
          width_ft: def.widthFt,
          depth_ft: def.depthFt,
          height_ft: def.heightFt,
          rotation_deg: 0,
        })
        break
      }
    }
  }

  const toolsList: Array<{
    mode: PlacementTool["mode"]
    label: string
    icon: React.ReactNode
    badge?: number
    spanFull?: boolean
  }> = [
    { mode: "select", label: "Select / Edit", icon: <MousePointer2Icon className="size-3.5 shrink-0" /> },
    { mode: "wall", label: "Draw Wall", icon: <BrickWallIcon className="size-3.5 shrink-0" /> },
    {
      mode: "map_room",
      label: "Map Room",
      icon: <PaintBucketIcon className="size-3.5 shrink-0" />,
      badge: detectedZoneCount > 0 ? detectedZoneCount : undefined,
    },
    { mode: "room", label: "Stamp Room", icon: <SquarePlusIcon className="size-3.5 shrink-0" /> },
    { mode: "door", label: "Place Door", icon: <DoorOpenIcon className="size-3.5 shrink-0" /> },
    { mode: "window", label: "Place Window", icon: <GridIcon className="size-3.5 shrink-0" /> },
    { mode: "stair", label: "Place Stair", icon: <TrendingUpIcon className="size-3.5 shrink-0" /> },
    { mode: "column", label: "Place Column", icon: <Columns3Icon className="size-3.5 shrink-0" /> },
    { mode: "furniture", label: "Place Furniture", icon: <SofaIcon className="size-3.5 shrink-0" />, spanFull: true },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col border-r bg-background">
      <div className="border-b px-3 py-2">
        <div className="text-xs font-semibold">2D Blueprint Tools</div>
        <p className="text-[11px] text-muted-foreground">
          Draw walls, map enclosed rooms, or place doors, windows &amp; fixtures.
        </p>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-3 p-3">
          {/* Quick AI / MCP starters */}
          <div className="grid grid-cols-2 gap-1.5">
            <Button variant="outline" size="xs" onClick={onOpenMCP} className="justify-start">
              <LayersIcon data-icon="inline-start" />
              Build w/ MCP
            </Button>
            <Button disabled={!onOpenAI} variant="outline" size="xs" onClick={onOpenAI} className="justify-start">
              <SparklesIcon data-icon="inline-start" />
              AI Layout
            </Button>
          </div>

          <Separator />

          {/* Tool Selector Grid */}
          <div className="grid grid-cols-2 gap-1.5">
            {toolsList.map((item) => {
              const active = tool.mode === item.mode
              return (
                <button
                  key={item.mode}
                  type="button"
                  onClick={() => selectMode(item.mode)}
                  className={cn(
                    "flex items-center justify-between gap-1.5 rounded-md border px-2 py-2 text-left text-xs font-medium transition-colors",
                    item.spanFull && "col-span-2",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "bg-card text-foreground hover:bg-muted/70"
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0 text-[10px] font-bold tabular-nums",
                        active
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>

          <Separator />

          {/* Contextual Value Form for Active Placement Tool */}
          {tool.mode === "select" ? (
            <div className="flex flex-col gap-2">
              <div className="rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed text-muted-foreground">
                <p className="font-medium text-foreground">Select &amp; Inspect Mode</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>
                    Click any <strong>wall, door, window, room, stair, column, or furniture</strong> on 2D to show and edit its exact details on the right.
                  </li>
                  <li>Drag wall endpoints to adjust length, drag openings along walls, or drag/resize rooms.</li>
                  <li>Press <kbd className="rounded border bg-background px-1 text-[10px]">Del</kbd> to delete or <kbd className="rounded border bg-background px-1 text-[10px]">Esc</kbd> to deselect.</li>
                </ul>
              </div>
              {detectedZoneCount > 0 ? (
                <button
                  type="button"
                  onClick={() => selectMode("map_room")}
                  className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-left text-xs text-emerald-800 transition-colors hover:bg-emerald-500/15 dark:text-emerald-300"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <PaintBucketIcon className="size-3.5 shrink-0" />
                    {detectedZoneCount} enclosed wall area{detectedZoneCount === 1 ? "" : "s"}
                  </span>
                  <span className="text-[11px] font-semibold underline">Map Rooms →</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {tool.mode === "wall" ? (
            <FieldGroup>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Draw Wall Settings</span>
                <Badge variant="outline" className="text-[10px] tabular-nums">
                  {tool.thickness_in}&quot; · {tool.height_ft}&apos;H
                </Badge>
              </div>
              <Field>
                <FieldLabel className="text-[11px]">Wall Type</FieldLabel>
                <Select
                  items={WALL_KIND_OPTIONS}
                  value={tool.kind}
                  onValueChange={(v) => {
                    if (!v) return
                    const k = v as WallKind
                    onChangeTool({
                      ...tool,
                      kind: k,
                      thickness_in:
                        k === "interior"
                          ? 4.5
                          : k === "parapet"
                            ? 6
                            : k === "glass"
                              ? 3
                              : defaultExteriorWallIn,
                      height_ft: k === "parapet" ? 3.5 : defaultWallHeightFt,
                    })
                  }}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {WALL_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Height (ft)</FieldLabel>
                  <NumberInput
                    className="h-8"
                    value={tool.height_ft}
                    min={1}
                    max={30}
                    step={0.5}
                    unit="ft"
                    onChange={(v) => v != null && onChangeTool({ ...tool, height_ft: v })}
                  />
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Thickness (in)</FieldLabel>
                  <NumberInput
                    className="h-8"
                    value={tool.thickness_in}
                    min={2}
                    max={36}
                    step={0.5}
                    unit="in"
                    onChange={(v) => v != null && onChangeTool({ ...tool, thickness_in: v })}
                  />
                </Field>
              </div>

              <div className="flex items-center justify-between rounded-md border bg-muted/20 px-2.5 py-2">
                <div className="text-[11px]">
                  <div className="font-medium text-foreground">Chain Walls Continuously</div>
                  <div className="text-[10px] text-muted-foreground">Auto-start next wall from end point</div>
                </div>
                <Switch
                  checked={tool.continuous}
                  onCheckedChange={(checked) => onChangeTool({ ...tool, continuous: checked })}
                />
              </div>

              {onGenerateOuterWalls ? (
                <Button variant="secondary" size="sm" onClick={onGenerateOuterWalls}>
                  <SquareDashedIcon data-icon="inline-start" />
                  Trace 4 Outer Built-up Walls
                </Button>
              ) : null}

              {detectedZoneCount > 0 ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
                  onClick={() => selectMode("map_room")}
                >
                  <PaintBucketIcon data-icon="inline-start" />
                  Map {detectedZoneCount} Enclosed Area{detectedZoneCount === 1 ? "" : "s"} to Rooms
                </Button>
              ) : null}

              <p className="rounded-md bg-primary/5 px-2.5 py-2 text-[11px] text-primary">
                Click start → move → click end to draw walls. Snaps to grid, ortho angles &amp; existing wall corners. Press <strong>Esc</strong> to finish chain.
              </p>
            </FieldGroup>
          ) : null}

          {tool.mode === "map_room" ? (
            <FieldGroup>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Map Enclosed Walls → Room</span>
                <Badge variant={detectedZoneCount > 0 ? "default" : "secondary"} className="tabular-nums">
                  {detectedZoneCount} open
                </Badge>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  1. Pick Room Label (or type custom)
                </span>
                <div className="flex flex-wrap gap-1">
                  {QUICK_MAP_ROOM_PRESETS.map((preset) => {
                    const active = tool.name.toLowerCase() === preset.label.toLowerCase()
                    const meta = ROOM_TYPE_MAP[preset.type]
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() =>
                          onChangeTool({
                            ...tool,
                            type: preset.type,
                            name: preset.label,
                            floor_material: preset.material ?? meta.defaultMaterial,
                            ceiling_height_ft:
                              preset.type === "balcony" || preset.type === "terrace"
                                ? 3.5
                                : defaultWallHeightFt,
                          })
                        }
                        className={cn(
                          "flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        <span
                          className="size-2 rounded-full border"
                          style={{
                            backgroundColor: meta.fill2d,
                            borderColor: active ? "#ffffff" : meta.stroke2d,
                          }}
                        />
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              <Field>
                <FieldLabel className="text-[11px]">Room Name</FieldLabel>
                <Input
                  className="h-8 text-xs"
                  placeholder="e.g. Living Hall, Mini Hall, Kitchen..."
                  value={tool.name}
                  onChange={(e) => onChangeTool({ ...tool, name: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Category</FieldLabel>
                  <Select
                    items={ROOM_TYPE_ITEMS}
                    value={tool.type}
                    onValueChange={(v) => {
                      if (!v) return
                      const t = v as RoomType
                      const meta = ROOM_TYPE_MAP[t]
                      onChangeTool({
                        ...tool,
                        type: t,
                        floor_material: meta.defaultMaterial,
                        ceiling_height_ft:
                          t === "balcony" || t === "terrace" ? 3.5 : defaultWallHeightFt,
                      })
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {ROOM_TYPES.map((rt) => (
                          <SelectItem key={rt.type} value={rt.type}>{rt.label}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Floor Material</FieldLabel>
                  <Select
                    items={MATERIAL_ITEMS}
                    value={tool.floor_material}
                    onValueChange={(v) => v && onChangeTool({ ...tool, floor_material: v as FloorMaterial })}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {FLOOR_MATERIALS.map((m) => (
                          <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field>
                <FieldLabel className="text-[11px]">Ceiling Height (ft)</FieldLabel>
                <NumberInput
                  className="h-8"
                  value={tool.ceiling_height_ft}
                  allowEmpty
                  min={3}
                  max={25}
                  step={0.5}
                  unit="ft"
                  placeholder={`${defaultWallHeightFt}`}
                  onChange={(v) => onChangeTool({ ...tool, ceiling_height_ft: v })}
                />
              </Field>

              <p className="rounded-md bg-emerald-500/10 px-2.5 py-2 text-[11px] text-emerald-800 dark:text-emerald-300">
                {detectedZoneCount > 0
                  ? `2. Click inside any highlighted enclosed wall area on the 2D canvas to map it as "${tool.name || tool.type}".`
                  : "Draw closed walls first using Draw Wall (or click 'Trace 4 Outer Built-up Walls'), then click inside any enclosed area here to label it as a room!"}
              </p>
            </FieldGroup>
          ) : null}

          {tool.mode === "room" ? (
            <FieldGroup>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Room Stamp Settings</span>
                <Badge variant="secondary" className="tabular-nums">
                  {Math.round(tool.width_ft * tool.length_ft)} sq.ft
                </Badge>
              </div>
              <Field>
                <FieldLabel className="text-[11px]">Room Type</FieldLabel>
                <Select
                  items={ROOM_TYPE_ITEMS}
                  value={tool.type}
                  onValueChange={(v) => {
                    if (!v) return
                    const t = v as RoomType
                    const meta = ROOM_TYPE_MAP[t]
                    onChangeTool({
                      ...tool,
                      type: t,
                      name: meta.label,
                      width_ft: meta.defaultWidthFt,
                      length_ft: meta.defaultDepthFt,
                      floor_material: meta.defaultMaterial,
                      ceiling_height_ft:
                        t === "balcony" || t === "terrace" ? 3.5 : defaultWallHeightFt,
                    })
                  }}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {ROOM_TYPES.map((rt) => (
                        <SelectItem key={rt.type} value={rt.type}>{rt.label}</SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel className="text-[11px]">Name</FieldLabel>
                <Input
                  className="h-8 text-xs"
                  value={tool.name}
                  onChange={(e) => onChangeTool({ ...tool, name: e.target.value })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Width (ft)</FieldLabel>
                  <NumberInput
                    className="h-8"
                    value={tool.width_ft}
                    min={2}
                    max={80}
                    step={0.5}
                    unit="ft"
                    onChange={(v) => v != null && onChangeTool({ ...tool, width_ft: v })}
                  />
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Length (ft)</FieldLabel>
                  <NumberInput
                    className="h-8"
                    value={tool.length_ft}
                    min={2}
                    max={80}
                    step={0.5}
                    unit="ft"
                    onChange={(v) => v != null && onChangeTool({ ...tool, length_ft: v })}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Height (ft)</FieldLabel>
                  <NumberInput
                    className="h-8"
                    value={tool.ceiling_height_ft}
                    allowEmpty
                    min={3}
                    max={25}
                    step={0.5}
                    unit="ft"
                    placeholder={`${defaultWallHeightFt}`}
                    onChange={(v) => onChangeTool({ ...tool, ceiling_height_ft: v })}
                  />
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Material</FieldLabel>
                  <Select
                    items={MATERIAL_ITEMS}
                    value={tool.floor_material}
                    onValueChange={(v) => v && onChangeTool({ ...tool, floor_material: v as FloorMaterial })}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {FLOOR_MATERIALS.map((m) => (
                          <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <p className="rounded-md bg-primary/5 px-2.5 py-2 text-[11px] text-primary">
                Hover on the 2D canvas and click to stamp this room. Green = valid, Red = overlap.
              </p>
            </FieldGroup>
          ) : null}

          {tool.mode === "door" ? (
            <FieldGroup>
              <span className="text-xs font-semibold">Door Settings (10 Modern Styles)</span>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { kind: "door", label: "Single" },
                    { kind: "open_door", label: "Open" },
                    { kind: "double_door", label: "Double" },
                    { kind: "open_double_door", label: "Open Dbl" },
                    { kind: "sliding_door", label: "Sliding" },
                    { kind: "bifold_door", label: "Bi-Fold" },
                    { kind: "pocket_door", label: "Pocket" },
                    { kind: "french_door", label: "French" },
                    { kind: "pivot_door", label: "Pivot" },
                    { kind: "arch", label: "Arch" },
                  ] as Array<{ kind: DoorKind; label: string }>
                ).map((dOpt) => {
                  const active = tool.kind === dOpt.kind
                  return (
                    <button
                      key={dOpt.kind}
                      type="button"
                      onClick={() => {
                        const d = getDefaultDoorProps(dOpt.kind)
                        onChangeTool({ ...tool, kind: dOpt.kind, width_ft: d.width_ft, height_ft: d.height_ft })
                      }}
                      className={cn(
                        "rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {dOpt.label}
                    </button>
                  )
                })}
              </div>
              <Field>
                <FieldLabel className="text-[11px]">Door Style</FieldLabel>
                <Select
                  items={DOOR_KIND_OPTIONS}
                  value={tool.kind}
                  onValueChange={(v) => {
                    if (!v) return
                    const k = v as DoorKind
                    const d = getDefaultDoorProps(k)
                    onChangeTool({ ...tool, kind: k, width_ft: d.width_ft, height_ft: d.height_ft })
                  }}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {DOOR_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Width (ft)</FieldLabel>
                  <NumberInput className="h-8" value={tool.width_ft} min={1.5} max={18} step={0.25} unit="ft" onChange={(v) => v != null && onChangeTool({ ...tool, width_ft: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Height (ft)</FieldLabel>
                  <NumberInput className="h-8" value={tool.height_ft} min={4} max={14} step={0.25} unit="ft" onChange={(v) => v != null && onChangeTool({ ...tool, height_ft: v })} />
                </Field>
              </div>
              <p className="rounded-md bg-primary/5 px-2.5 py-2 text-[11px] text-primary">
                Hover near any room wall OR drawn custom wall on 2D and click to place. Click any door later to change style, swing &amp; size!
              </p>
            </FieldGroup>
          ) : null}

          {tool.mode === "window" ? (
            <FieldGroup>
              <span className="text-xs font-semibold">Window Settings</span>
              <Field>
                <FieldLabel className="text-[11px]">Type</FieldLabel>
                <Select
                  items={WINDOW_KIND_OPTIONS}
                  value={tool.kind}
                  onValueChange={(v) => {
                    if (!v) return
                    const k = v as WindowKind
                    const d = getDefaultWindowProps(k)
                    onChangeTool({ ...tool, kind: k, ...d })
                  }}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {WINDOW_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid grid-cols-3 gap-1.5">
                <Field>
                  <FieldLabel className="text-[10px]">Width</FieldLabel>
                  <NumberInput className="h-8" value={tool.width_ft} min={1} max={18} step={0.25} onChange={(v) => v != null && onChangeTool({ ...tool, width_ft: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[10px]">Height</FieldLabel>
                  <NumberInput className="h-8" value={tool.height_ft} min={1} max={12} step={0.25} onChange={(v) => v != null && onChangeTool({ ...tool, height_ft: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[10px]">Sill</FieldLabel>
                  <NumberInput className="h-8" value={tool.sill_height_ft} min={0} max={10} step={0.25} onChange={(v) => v != null && onChangeTool({ ...tool, sill_height_ft: v })} />
                </Field>
              </div>
              <p className="rounded-md bg-primary/5 px-2.5 py-2 text-[11px] text-primary">
                Hover any room wall OR drawn custom wall on 2D and click to place. Click any window later to adjust width, height &amp; sill!
              </p>
            </FieldGroup>
          ) : null}

          {tool.mode === "stair" ? (
            <FieldGroup>
              <span className="text-xs font-semibold">Staircase Settings</span>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Width (ft)</FieldLabel>
                  <NumberInput className="h-8" value={tool.width_ft} min={3} max={20} step={0.5} unit="ft" onChange={(v) => v != null && onChangeTool({ ...tool, width_ft: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Length (ft)</FieldLabel>
                  <NumberInput className="h-8" value={tool.length_ft} min={4} max={24} step={0.5} unit="ft" onChange={(v) => v != null && onChangeTool({ ...tool, length_ft: v })} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Style</FieldLabel>
                  <Select items={STAIR_STYLE_OPTIONS} value={tool.style} onValueChange={(v) => v && onChangeTool({ ...tool, style: v as StairStyle })}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}><SelectGroup>{STAIR_STYLE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Direction</FieldLabel>
                  <Select items={SIDE_OPTIONS} value={tool.direction} onValueChange={(v) => v && onChangeTool({ ...tool, direction: v as Side })}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}><SelectGroup>{SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup></SelectContent>
                  </Select>
                </Field>
              </div>
              <Field>
                <FieldLabel className="text-[11px]">Steps</FieldLabel>
                <NumberInput className="h-8" value={tool.steps} min={6} max={36} step={1} onChange={(v) => v != null && onChangeTool({ ...tool, steps: Math.round(v) })} />
              </Field>
            </FieldGroup>
          ) : null}

          {tool.mode === "column" ? (
            <FieldGroup>
              <span className="text-xs font-semibold">RCC Column Settings</span>
              <div className="grid grid-cols-2 gap-2">
                <Field>
                  <FieldLabel className="text-[11px]">Width (in)</FieldLabel>
                  <NumberInput className="h-8" value={tool.width_in} min={6} max={36} step={1} unit="in" onChange={(v) => v != null && onChangeTool({ ...tool, width_in: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[11px]">Depth (in)</FieldLabel>
                  <NumberInput className="h-8" value={tool.depth_in} min={6} max={36} step={1} unit="in" onChange={(v) => v != null && onChangeTool({ ...tool, depth_in: v })} />
                </Field>
              </div>
              <Button variant="secondary" size="sm" onClick={onAutoGenerateColumns}>
                <Wand2Icon data-icon="inline-start" />
                Auto-Generate Column Grid
              </Button>
              <p className="text-[11px] text-muted-foreground">
                Or click anywhere on the 2D canvas to place individual RCC columns.
              </p>
            </FieldGroup>
          ) : null}

          {tool.mode === "furniture" ? (
            <FieldGroup>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Furniture, Sanitary &amp; Appliances</span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => onChangeTool({ ...tool, rotation_deg: (tool.rotation_deg + 90) % 360 })}
                >
                  <RotateCwIcon data-icon="inline-start" />
                  {tool.rotation_deg}°
                </Button>
              </div>

              {/* Category filter pills */}
              <div className="flex flex-wrap gap-1">
                {FURN_CATEGORY_FILTERS.map((cf) => {
                  const active = furnCategory === cf.id
                  return (
                    <button
                      key={cf.id}
                      type="button"
                      onClick={() => {
                        setFurnCategory(cf.id)
                        if (cf.id !== "all") {
                          const firstInCat = FURNITURE_CATALOG.find((item) => item.category === cf.id)
                          if (firstInCat && FURNITURE_MAP[tool.kind]?.category !== cf.id) {
                            onChangeTool({
                              ...tool,
                              kind: firstInCat.kind,
                              width_ft: firstInCat.widthFt,
                              depth_ft: firstInCat.depthFt,
                              height_ft: firstInCat.heightFt,
                              mount_height_ft: firstInCat.defaultMountHeightFt ?? 0,
                            })
                          }
                        }
                      }}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                      )}
                    >
                      {cf.label}
                    </button>
                  )
                })}
              </div>

              {/* Contextual quick-pick items */}
              <div className="flex flex-wrap gap-1">
                {(
                  furnCategory === "Sanitary & Bath"
                    ? ([
                        { kind: "toilet", label: "Western WC" },
                        { kind: "indian_wc", label: "Indian WC" },
                        { kind: "bidet", label: "Bidet" },
                        { kind: "urinal", label: "Urinal" },
                        { kind: "double_vanity", label: "Double Vanity" },
                        { kind: "pedestal_basin", label: "Pedestal" },
                        { kind: "shower_panel", label: "Shower Col" },
                        { kind: "jacuzzi", label: "Jacuzzi" },
                        { kind: "towel_warmer", label: "Towel Rail" },
                        { kind: "mirror_cabinet", label: "LED Mirror" },
                      ] as Array<{ kind: FurnitureKind; label: string }>)
                    : ([
                        { kind: "ac_split", label: "Split AC" },
                        { kind: "washing_machine", label: "Smart Washer" },
                        { kind: "car", label: "Luxury SUV" },
                        { kind: "car_sedan", label: "Sedan" },
                        { kind: "car_ev", label: "EV Car" },
                        { kind: "indian_wc", label: "Indian WC" },
                        { kind: "double_vanity", label: "Double Vanity" },
                        { kind: "jacuzzi", label: "Jacuzzi" },
                      ] as Array<{ kind: FurnitureKind; label: string }>)
                ).map((q) => {
                  const cat = FURNITURE_MAP[q.kind]
                  const active = tool.kind === q.kind
                  return (
                    <button
                      key={q.kind}
                      type="button"
                      onClick={() =>
                        onChangeTool({
                          ...tool,
                          kind: cat.kind,
                          width_ft: cat.widthFt,
                          depth_ft: cat.depthFt,
                          height_ft: cat.heightFt,
                          mount_height_ft: cat.defaultMountHeightFt ?? 0,
                        })
                      }
                      className={cn(
                        "rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-card text-foreground hover:bg-muted"
                      )}
                    >
                      {q.label}
                    </button>
                  )
                })}
              </div>

              <Field>
                <FieldLabel className="text-[11px]">
                  {furnCategory === "all"
                    ? `All Items (${FURNITURE_CATALOG.length} Modern Presets)`
                    : `${furnCategory} (${filteredFurnCatalog.length})`}
                </FieldLabel>
                <Select
                  items={filteredFurnItems}
                  value={
                    filteredFurnCatalog.some((f) => f.kind === tool.kind)
                      ? tool.kind
                      : (filteredFurnCatalog[0]?.kind ?? tool.kind)
                  }
                  onValueChange={(v) => {
                    if (!v) return
                    const cat = FURNITURE_MAP[v as FurnitureKind]
                    onChangeTool({
                      ...tool,
                      kind: cat.kind,
                      width_ft: cat.widthFt,
                      depth_ft: cat.depthFt,
                      height_ft: cat.heightFt,
                      mount_height_ft: cat.defaultMountHeightFt ?? 0,
                    })
                  }}
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {filteredFurnCatalog.map((f) => (
                        <SelectItem key={f.kind} value={f.kind}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid grid-cols-3 gap-1.5">
                <Field>
                  <FieldLabel className="text-[10px]">Width</FieldLabel>
                  <NumberInput className="h-8" value={tool.width_ft} min={0.5} max={25} step={0.25} onChange={(v) => v != null && onChangeTool({ ...tool, width_ft: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[10px]">Depth</FieldLabel>
                  <NumberInput className="h-8" value={tool.depth_ft} min={0.5} max={25} step={0.25} onChange={(v) => v != null && onChangeTool({ ...tool, depth_ft: v })} />
                </Field>
                <Field>
                  <FieldLabel className="text-[10px]">Height</FieldLabel>
                  <NumberInput className="h-8" value={tool.height_ft} min={0.3} max={20} step={0.25} onChange={(v) => v != null && onChangeTool({ ...tool, height_ft: v })} />
                </Field>
              </div>
              <Field>
                <FieldLabel className="flex items-center justify-between text-[11px]">
                  <span>Mount Height Above Floor (ft)</span>
                  {(tool.mount_height_ft ?? 0) > 0 ? (
                    <Badge variant="secondary" className="px-1.5 py-0 text-[9px]">
                      Wall / Ceiling
                    </Badge>
                  ) : null}
                </FieldLabel>
                <NumberInput
                  className="h-8"
                  value={tool.mount_height_ft ?? FURNITURE_MAP[tool.kind]?.defaultMountHeightFt ?? 0}
                  min={0}
                  max={18}
                  step={0.25}
                  unit="ft"
                  onChange={(v) => v != null && onChangeTool({ ...tool, mount_height_ft: v })}
                />
              </Field>
              <p className="rounded-md bg-primary/5 px-2.5 py-2 text-[11px] text-primary">
                Click inside any room on 2D to place. For <strong>Split AC</strong>, place near a wall and press <strong>R</strong> to face into the room (mounts at 7.5&apos;H).
              </p>
            </FieldGroup>
          ) : null}
        </div>
      </ScrollArea>
    </div>
  )
}
