"use client"

import * as React from "react"
import {
  ArrowLeftIcon,
  BrickWallIcon,
  Columns3Icon,
  CrosshairIcon,
  DoorOpenIcon,
  GridIcon,
  PlusIcon,
  RotateCwIcon,
  SofaIcon,
  Trash2Icon,
  TrendingUpIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NumberInput } from "@/components/ui/number-input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import type { CanvasSelection } from "@/lib/canvas-selection"
import { formatFeetInches, makeId } from "@/lib/measurements"
import {
  getDefaultDoorProps,
  getDefaultWindowProps,
  getWallLength,
  roundQuarter,
  roundTenth,
} from "@/lib/plan-mutations"
import type {
  ArchitecturalPlanDocument,
  BuiltUpAreaSpec,
  CustomWallSpec,
  DoorKind,
  FurnitureKind,
  Side,
  StairStyle,
  WallKind,
  WindowKind,
} from "@/lib/plan-types"
import { DOOR_KIND_OPTIONS, FURNITURE_CATALOG, FURNITURE_MAP } from "@/lib/room-catalog"
import { cn } from "@/lib/utils"
import { clampWallOpenings, setCustomWallLength } from "@/lib/wall-room-mapper"

const WALL_KIND_OPTIONS: Array<{ label: string; value: WallKind }> = [
  { label: 'Exterior (9")', value: "exterior" },
  { label: 'Interior (4.5")', value: "interior" },
  { label: "Parapet (3.5')", value: "parapet" },
  { label: "Glass Wall", value: "glass" },
]

const WALL_THICKNESS_CHIPS = [4.5, 6, 9, 12]

const WALL_COLOR_SWATCHES: Array<{ color: string; label: string }> = [
  { color: "#f3f0ea", label: "Warm Plaster" },
  { color: "#fbfaf7", label: "Off-White" },
  { color: "#e5e7eb", label: "Concrete Grey" },
  { color: "#f5d0a9", label: "Sandstone" },
  { color: "#d97706", label: "Terracotta" },
  { color: "#94a3b8", label: "Slate" },
  { color: "#bae6fd", label: "Glass Blue" },
]

const DOOR_SWING_OPTIONS: Array<{ label: string; value: "in" | "out" | "left" | "right" }> = [
  { label: "Inward", value: "in" },
  { label: "Outward", value: "out" },
  { label: "Left", value: "left" },
  { label: "Right", value: "right" },
]

const WINDOW_KIND_OPTIONS: Array<{ label: string; value: WindowKind }> = [
  { label: "Standard Window", value: "window" },
  { label: "French Window", value: "french_window" },
  { label: "Bath Ventilator", value: "ventilator" },
]

const SIDE_OPTIONS: Array<{ label: string; value: Side }> = [
  { label: "North (Top)", value: "N" },
  { label: "East (Right)", value: "E" },
  { label: "South (Bottom)", value: "S" },
  { label: "West (Left)", value: "W" },
]

const STAIR_STYLE_OPTIONS: Array<{ label: string; value: StairStyle }> = [
  { label: "U-Turn", value: "u_turn" },
  { label: "Straight", value: "straight" },
  { label: "L-Turn", value: "l_turn" },
]

const COLUMN_PRESETS: Array<{ label: string; w: number; d: number }> = [
  { label: '9" × 9"', w: 9, d: 9 },
  { label: '9" × 12"', w: 9, d: 12 },
  { label: '9" × 15"', w: 9, d: 15 },
  { label: '12" × 12"', w: 12, d: 12 },
]

const FURN_ITEMS = FURNITURE_CATALOG.map((f) => ({ label: f.label, value: f.kind }))

interface ElementDetailsPanelProps {
  plan: ArchitecturalPlanDocument
  selection: Exclude<CanvasSelection, { kind: "room" }>
  onChange: (next: ArchitecturalPlanDocument, opts?: { coalesceKey?: string }) => void
  onSelectElement: (next: CanvasSelection | null) => void
  onBackToFloor: (floorId: string) => void
}

export function ElementDetailsPanel({
  plan,
  selection,
  onChange,
  onSelectElement,
  onBackToFloor,
}: ElementDetailsPanelProps) {
  const fIdx = plan.floors.findIndex((f) => f.id === selection.floorId)
  const floor = fIdx >= 0 ? plan.floors[fIdx] : null

  if (!floor) return null

  const pw = plan.plot.width_ft
  const pl = plan.plot.length_ft

  const updateBuiltUp = (
    updater: (b: BuiltUpAreaSpec) => BuiltUpAreaSpec,
    coalesceKey?: string
  ) => {
    onChange(
      {
        ...plan,
        floors: plan.floors.map((f, idx) =>
          idx === fIdx ? { ...f, built_up_area: updater(f.built_up_area) } : f
        ),
      },
      coalesceKey ? { coalesceKey } : undefined
    )
  }

  // ===================== CUSTOM WALL DETAILS =====================
  if (selection.kind === "wall") {
    const wallIdx = floor.built_up_area.custom_walls.findIndex((w) => w.id === selection.wallId)
    const wall = wallIdx >= 0 ? floor.built_up_area.custom_walls[wallIdx] : null
    if (!wall) return null

    const len = roundTenth(Math.hypot(wall.end.x_ft - wall.start.x_ft, wall.end.z_ft - wall.start.z_ft))
    const angleDeg = Math.round(
      ((Math.atan2(wall.end.z_ft - wall.start.z_ft, wall.end.x_ft - wall.start.x_ft) * 180) / Math.PI + 360) %
        360
    )

    const patchWall = (updater: (w: CustomWallSpec) => CustomWallSpec, coalesceKey?: string) => {
      updateBuiltUp(
        (b) => ({
          ...b,
          custom_walls: b.custom_walls.map((w, i) =>
            i === wallIdx ? clampWallOpenings(updater(w)) : w
          ),
        }),
        coalesceKey
      )
    }

    const addDoorToWall = () => {
      const def = getDefaultDoorProps("door")
      const safeW = Math.min(def.width_ft, Math.max(1, roundQuarter(len - 0.5)))
      const newDoorId = makeId("cwd")
      patchWall((w) => ({
        ...w,
        doors: [
          ...w.doors,
          {
            id: newDoorId,
            offset_ft: roundQuarter(len / 2),
            width_ft: safeW,
            height_ft: Math.min(def.height_ft, w.height_ft),
            kind: "door",
            swing: "in",
          },
        ],
      }))
      onSelectElement({
        kind: "door",
        floorId: floor.id,
        doorId: newDoorId,
        ownerKind: "wall",
        wallId: wall.id,
      })
    }

    const addWindowToWall = () => {
      const def = getDefaultWindowProps("window")
      const safeW = Math.min(def.width_ft, Math.max(1, roundQuarter(len - 0.5)))
      const newWinId = makeId("cww")
      patchWall((w) => ({
        ...w,
        windows: [
          ...w.windows,
          {
            id: newWinId,
            offset_ft: roundQuarter(len / 2),
            width_ft: safeW,
            height_ft: Math.min(def.height_ft, Math.max(1, w.height_ft - 1)),
            sill_height_ft: Math.min(def.sill_height_ft, Math.max(0, w.height_ft - def.height_ft)),
            kind: "window",
          },
        ],
      }))
      onSelectElement({
        kind: "window",
        floorId: floor.id,
        windowId: newWinId,
        ownerKind: "wall",
        wallId: wall.id,
      })
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="xs" onClick={() => onBackToFloor(floor.id)}>
            <ArrowLeftIcon data-icon="inline-start" />
            {floor.name}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="text-destructive"
            onClick={() => {
              updateBuiltUp((b) => ({
                ...b,
                custom_walls: b.custom_walls.filter((_, i) => i !== wallIdx),
              }))
              onBackToFloor(floor.id)
            }}
          >
            <Trash2Icon data-icon="inline-start" />
            Delete Wall
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-primary/5 px-3 py-2">
          <div className="flex items-center gap-2">
            <BrickWallIcon className="size-4 text-primary" />
            <div>
              <div className="text-sm font-semibold">Custom Wall</div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                {formatFeetInches(len, true)} long · {angleDeg}° · {wall.thickness_in}&quot; thick
              </div>
            </div>
          </div>
          <Badge variant="secondary" className="capitalize">
            {wall.kind}
          </Badge>
        </div>

        <FieldGroup>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Length (ft)</FieldLabel>
              <NumberInput
                value={len}
                min={0.5}
                max={300}
                step={0.5}
                unit="ft"
                stepper
                onChange={(v) =>
                  v != null &&
                  patchWall((w) => setCustomWallLength(w, v, pw, pl), `cw-len-${wall.id}`)
                }
              />
            </Field>
            <Field>
              <FieldLabel>Height (ft)</FieldLabel>
              <NumberInput
                value={wall.height_ft}
                min={0.5}
                max={35}
                step={0.5}
                unit="ft"
                stepper
                onChange={(v) =>
                  v != null && patchWall((w) => ({ ...w, height_ft: v }), `cw-h-${wall.id}`)
                }
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Thickness (in)</FieldLabel>
              <NumberInput
                value={wall.thickness_in}
                min={1}
                max={36}
                step={0.5}
                unit="in"
                stepper
                onChange={(v) =>
                  v != null && patchWall((w) => ({ ...w, thickness_in: v }), `cw-t-${wall.id}`)
                }
              />
            </Field>
            <Field>
              <FieldLabel>Wall Material / Kind</FieldLabel>
              <Select
                items={WALL_KIND_OPTIONS}
                value={wall.kind}
                onValueChange={(v) => {
                  if (!v) return
                  const kind = v as WallKind
                  patchWall((w) => ({
                    ...w,
                    kind,
                    thickness_in:
                      kind === "interior"
                        ? 4.5
                        : kind === "parapet"
                          ? 6
                          : kind === "glass"
                            ? 3
                            : floor.default_exterior_wall_thickness_in ?? 9,
                    height_ft: kind === "parapet" ? 3.5 : floor.default_wall_height_ft,
                  }))
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {WALL_KIND_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Quick thickness:</span>
            {WALL_THICKNESS_CHIPS.map((t) => (
              <Button
                key={t}
                variant={Math.abs(wall.thickness_in - t) < 0.05 ? "secondary" : "outline"}
                size="xs"
                onClick={() => patchWall((w) => ({ ...w, thickness_in: t }))}
              >
                {t}&quot;
              </Button>
            ))}
          </div>

          <Field>
            <FieldLabel className="flex items-center justify-between">
              <span>Wall Finish / Color</span>
              {wall.color ? (
                <button
                  type="button"
                  className="text-[10px] text-primary hover:underline"
                  onClick={() => patchWall((w) => ({ ...w, color: null }))}
                >
                  Reset default
                </button>
              ) : null}
            </FieldLabel>
            <div className="flex flex-wrap items-center gap-1.5">
              {WALL_COLOR_SWATCHES.map((s) => (
                <button
                  key={s.color}
                  type="button"
                  title={s.label}
                  onClick={() => patchWall((w) => ({ ...w, color: s.color }))}
                  className={cn(
                    "size-6 rounded-md border transition-transform hover:scale-110",
                    wall.color === s.color ? "ring-2 ring-primary ring-offset-1" : "border-border"
                  )}
                  style={{ backgroundColor: s.color }}
                />
              ))}
            </div>
          </Field>

          <Separator />

          <div className="grid grid-cols-2 gap-2">
            <Field>
              <FieldLabel className="text-[11px]">Start X (ft)</FieldLabel>
              <NumberInput
                className="h-8"
                value={wall.start.x_ft}
                min={0}
                max={pw}
                step={0.5}
                onChange={(v) =>
                  v != null &&
                  patchWall((w) => ({ ...w, start: { ...w.start, x_ft: v } }), `cw-sx-${wall.id}`)
                }
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">Start Z (ft)</FieldLabel>
              <NumberInput
                className="h-8"
                value={wall.start.z_ft}
                min={0}
                max={pl}
                step={0.5}
                onChange={(v) =>
                  v != null &&
                  patchWall((w) => ({ ...w, start: { ...w.start, z_ft: v } }), `cw-sz-${wall.id}`)
                }
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">End X (ft)</FieldLabel>
              <NumberInput
                className="h-8"
                value={wall.end.x_ft}
                min={0}
                max={pw}
                step={0.5}
                onChange={(v) =>
                  v != null &&
                  patchWall((w) => ({ ...w, end: { ...w.end, x_ft: v } }), `cw-ex-${wall.id}`)
                }
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">End Z (ft)</FieldLabel>
              <NumberInput
                className="h-8"
                value={wall.end.z_ft}
                min={0}
                max={pl}
                step={0.5}
                onChange={(v) =>
                  v != null &&
                  patchWall((w) => ({ ...w, end: { ...w.end, z_ft: v } }), `cw-ez-${wall.id}`)
                }
              />
            </Field>
          </div>

          <Separator />

          {/* Doors & Windows attached to this wall */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">
                Openings on this Wall ({wall.doors.length + wall.windows.length})
              </span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="xs" onClick={addDoorToWall}>
                  <PlusIcon data-icon="inline-start" />
                  Door
                </Button>
                <Button variant="outline" size="xs" onClick={addWindowToWall}>
                  <PlusIcon data-icon="inline-start" />
                  Window
                </Button>
              </div>
            </div>

            {wall.doors.length === 0 && wall.windows.length === 0 ? (
              <p className="rounded-md border border-dashed p-2.5 text-[11px] text-muted-foreground">
                No doors or windows on this wall yet. Add one above or use Place Door / Place Window on the 2D canvas.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {wall.doors.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      onSelectElement({
                        kind: "door",
                        floorId: floor.id,
                        doorId: d.id,
                        ownerKind: "wall",
                        wallId: wall.id,
                      })
                    }
                    className="flex items-center justify-between rounded-md border bg-card px-2.5 py-2 text-left text-xs hover:bg-muted/60"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <DoorOpenIcon className="size-3.5 text-amber-700" />
                      {DOOR_KIND_OPTIONS.find((o) => o.value === d.kind)?.label ?? d.kind}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {d.width_ft}&apos;W × {d.height_ft}&apos;H @ {d.offset_ft}&apos;
                    </span>
                  </button>
                ))}
                {wall.windows.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() =>
                      onSelectElement({
                        kind: "window",
                        floorId: floor.id,
                        windowId: w.id,
                        ownerKind: "wall",
                        wallId: wall.id,
                      })
                    }
                    className="flex items-center justify-between rounded-md border bg-card px-2.5 py-2 text-left text-xs hover:bg-muted/60"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <GridIcon className="size-3.5 text-sky-600" />
                      {WINDOW_KIND_OPTIONS.find((o) => o.value === w.kind)?.label ?? w.kind}
                    </span>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {w.width_ft}&apos;W × {w.height_ft}&apos;H · Sill {w.sill_height_ft}&apos;
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </FieldGroup>
      </div>
    )
  }

  // ===================== DOOR DETAILS (ROOM OR WALL) =====================
  if (selection.kind === "door") {
    const isWallOwner = selection.ownerKind === "wall"
    const wallIdx = isWallOwner
      ? floor.built_up_area.custom_walls.findIndex((w) => w.id === selection.wallId)
      : -1
    const spaceIdx = !isWallOwner
      ? floor.built_up_area.spaces.findIndex((s) => s.id === selection.spaceId)
      : -1

    const ownerWall = wallIdx >= 0 ? floor.built_up_area.custom_walls[wallIdx] : null
    const ownerSpace = spaceIdx >= 0 ? floor.built_up_area.spaces[spaceIdx] : null

    const dIdx = isWallOwner
      ? (ownerWall?.doors.findIndex((d) => d.id === selection.doorId) ?? -1)
      : (ownerSpace?.doors.findIndex((d) => d.id === selection.doorId) ?? -1)
    const wallDoor = isWallOwner && ownerWall && dIdx >= 0 ? ownerWall.doors[dIdx] : null
    const spaceDoor = !isWallOwner && ownerSpace && dIdx >= 0 ? ownerSpace.doors[dIdx] : null
    const door = wallDoor ?? spaceDoor
    if (!door) return null

    const doorSide: Side | null = spaceDoor ? spaceDoor.wall : null
    const wallLen = isWallOwner
      ? Math.hypot(
          ownerWall!.end.x_ft - ownerWall!.start.x_ft,
          ownerWall!.end.z_ft - ownerWall!.start.z_ft
        )
      : getWallLength(ownerSpace!.size, doorSide!)
    const wallHeight = isWallOwner
      ? ownerWall!.height_ft
      : ownerSpace!.ceiling_height_ft ?? floor.default_wall_height_ft

    const updateDoor = (
      patch: Partial<{
        kind: DoorKind
        width_ft: number
        height_ft: number
        offset_ft: number
        swing: "in" | "out" | "left" | "right"
        wall: Side
      }>,
      coalesceKey?: string
    ) => {
      if (isWallOwner) {
        updateBuiltUp(
          (b) => ({
            ...b,
            custom_walls: b.custom_walls.map((w, wi) =>
              wi === wallIdx
                ? clampWallOpenings({
                    ...w,
                    doors: w.doors.map((d, idx) =>
                      idx === dIdx
                        ? {
                            ...d,
                            kind: patch.kind ?? d.kind,
                            width_ft: patch.width_ft ?? d.width_ft,
                            height_ft: patch.height_ft ?? d.height_ft,
                            offset_ft: patch.offset_ft ?? d.offset_ft,
                            swing: patch.swing ?? d.swing,
                          }
                        : d
                    ),
                  })
                : w
            ),
          }),
          coalesceKey
        )
      } else {
        updateBuiltUp(
          (b) => ({
            ...b,
            spaces: b.spaces.map((sp, si) => {
              if (si !== spaceIdx) return sp
              return {
                ...sp,
                doors: sp.doors.map((d, idx) => {
                  if (idx !== dIdx) return d
                  const nextSide = patch.wall ?? d.wall
                  const nextWallLen = getWallLength(sp.size, nextSide)
                  const nextW = Math.min(patch.width_ft ?? d.width_ft, Math.max(1, nextWallLen - 0.25))
                  const half = nextW / 2
                  const rawOff = patch.offset_ft ?? d.offset_ft
                  const safeOff = roundQuarter(
                    Math.max(Math.min(nextWallLen / 2, half), Math.min(Math.max(nextWallLen / 2, nextWallLen - half), rawOff))
                  )
                  return {
                    ...d,
                    ...patch,
                    wall: nextSide,
                    width_ft: roundQuarter(nextW),
                    offset_ft: safeOff,
                  }
                }),
              }
            }),
          }),
          coalesceKey
        )
      }
    }

    const deleteDoor = () => {
      if (isWallOwner) {
        updateBuiltUp((b) => ({
          ...b,
          custom_walls: b.custom_walls.map((w, wi) =>
            wi === wallIdx ? { ...w, doors: w.doors.filter((_, i) => i !== dIdx) } : w
          ),
        }))
        onSelectElement({ kind: "wall", floorId: floor.id, wallId: ownerWall!.id })
      } else {
        updateBuiltUp((b) => ({
          ...b,
          spaces: b.spaces.map((sp, si) =>
            si === spaceIdx ? { ...sp, doors: sp.doors.filter((_, i) => i !== dIdx) } : sp
          ),
        }))
        onSelectElement({ kind: "room", floorId: floor.id, spaceId: ownerSpace!.id })
      }
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              isWallOwner
                ? onSelectElement({ kind: "wall", floorId: floor.id, wallId: ownerWall!.id })
                : onSelectElement({ kind: "room", floorId: floor.id, spaceId: ownerSpace!.id })
            }
          >
            <ArrowLeftIcon data-icon="inline-start" />
            {isWallOwner ? "Back to Wall" : ownerSpace!.name}
          </Button>
          <Button variant="ghost" size="xs" className="text-destructive" onClick={deleteDoor}>
            <Trash2Icon data-icon="inline-start" />
            Delete Door
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-amber-50/70 px-3 py-2 dark:bg-amber-950/30">
          <div className="flex items-center gap-2">
            <DoorOpenIcon className="size-4 text-amber-700" />
            <div>
              <div className="text-sm font-semibold">Door Details</div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                On {isWallOwner ? `Custom Wall (${roundTenth(wallLen)}')` : `${ownerSpace!.name} · ${doorSide} Wall`}
              </div>
            </div>
          </div>
          <Badge variant="outline" className="tabular-nums">
            {door.width_ft}&apos; × {door.height_ft}&apos;
          </Badge>
        </div>

        <FieldGroup>
          <Field>
            <FieldLabel>Door Style</FieldLabel>
            <Select
              items={DOOR_KIND_OPTIONS}
              value={door.kind}
              onValueChange={(v) => {
                if (!v) return
                const k = v as DoorKind
                const def = getDefaultDoorProps(k)
                updateDoor({ kind: k, width_ft: def.width_ft, height_ft: Math.min(def.height_ft, wallHeight) })
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {DOOR_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Width (ft)</FieldLabel>
              <NumberInput
                value={door.width_ft}
                min={1}
                max={Math.max(1, roundQuarter(wallLen))}
                step={0.25}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateDoor({ width_ft: v }, `door-w-${door.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Height (ft)</FieldLabel>
              <NumberInput
                value={door.height_ft}
                min={3}
                max={Math.min(16, wallHeight)}
                step={0.25}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateDoor({ height_ft: v }, `door-h-${door.id}`)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel className="flex items-center justify-between">
                <span>Offset (ft)</span>
                <button
                  type="button"
                  className="text-[10px] font-medium text-primary hover:underline"
                  onClick={() => updateDoor({ offset_ft: roundQuarter(wallLen / 2) })}
                >
                  Center
                </button>
              </FieldLabel>
              <NumberInput
                value={door.offset_ft}
                min={roundQuarter(door.width_ft / 2)}
                max={roundQuarter(Math.max(door.width_ft / 2, wallLen - door.width_ft / 2))}
                step={0.25}
                unit="ft"
                onChange={(v) => v != null && updateDoor({ offset_ft: v }, `door-off-${door.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Swing Direction</FieldLabel>
              <Select
                items={DOOR_SWING_OPTIONS}
                value={door.swing ?? "in"}
                onValueChange={(v) => v && updateDoor({ swing: v as "in" | "out" | "left" | "right" })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {DOOR_SWING_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </div>

          {doorSide ? (
            <Field>
              <FieldLabel>Room Wall Side</FieldLabel>
              <Select
                items={SIDE_OPTIONS}
                value={doorSide}
                onValueChange={(v) => v && updateDoor({ wall: v as Side })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          ) : null}

          <p className="rounded-md bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
            Tip: You can also drag this door directly along the wall on the 2D canvas, or press Delete to remove it.
          </p>
        </FieldGroup>
      </div>
    )
  }

  // ===================== WINDOW DETAILS (ROOM OR WALL) =====================
  if (selection.kind === "window") {
    const isWallOwner = selection.ownerKind === "wall"
    const wallIdx = isWallOwner
      ? floor.built_up_area.custom_walls.findIndex((w) => w.id === selection.wallId)
      : -1
    const spaceIdx = !isWallOwner
      ? floor.built_up_area.spaces.findIndex((s) => s.id === selection.spaceId)
      : -1

    const ownerWall = wallIdx >= 0 ? floor.built_up_area.custom_walls[wallIdx] : null
    const ownerSpace = spaceIdx >= 0 ? floor.built_up_area.spaces[spaceIdx] : null

    const wIdx = isWallOwner
      ? (ownerWall?.windows.findIndex((w) => w.id === selection.windowId) ?? -1)
      : (ownerSpace?.windows.findIndex((w) => w.id === selection.windowId) ?? -1)
    const wallWin = isWallOwner && ownerWall && wIdx >= 0 ? ownerWall.windows[wIdx] : null
    const spaceWin = !isWallOwner && ownerSpace && wIdx >= 0 ? ownerSpace.windows[wIdx] : null
    const win = wallWin ?? spaceWin
    if (!win) return null

    const winSide: Side | null = spaceWin ? spaceWin.wall : null
    const wallLen = isWallOwner
      ? Math.hypot(
          ownerWall!.end.x_ft - ownerWall!.start.x_ft,
          ownerWall!.end.z_ft - ownerWall!.start.z_ft
        )
      : getWallLength(ownerSpace!.size, winSide!)
    const wallHeight = isWallOwner
      ? ownerWall!.height_ft
      : ownerSpace!.ceiling_height_ft ?? floor.default_wall_height_ft
    const lintelHeight = roundTenth(win.sill_height_ft + win.height_ft)

    const updateWindow = (
      patch: Partial<{
        kind: WindowKind
        width_ft: number
        height_ft: number
        sill_height_ft: number
        offset_ft: number
        wall: Side
      }>,
      coalesceKey?: string
    ) => {
      if (isWallOwner) {
        updateBuiltUp(
          (b) => ({
            ...b,
            custom_walls: b.custom_walls.map((w, wi) =>
              wi === wallIdx
                ? clampWallOpenings({
                    ...w,
                    windows: w.windows.map((item, idx) =>
                      idx === wIdx
                        ? {
                            ...item,
                            kind: patch.kind ?? item.kind,
                            width_ft: patch.width_ft ?? item.width_ft,
                            height_ft: patch.height_ft ?? item.height_ft,
                            sill_height_ft: patch.sill_height_ft ?? item.sill_height_ft,
                            offset_ft: patch.offset_ft ?? item.offset_ft,
                          }
                        : item
                    ),
                  })
                : w
            ),
          }),
          coalesceKey
        )
      } else {
        updateBuiltUp(
          (b) => ({
            ...b,
            spaces: b.spaces.map((sp, si) => {
              if (si !== spaceIdx) return sp
              return {
                ...sp,
                windows: sp.windows.map((item, idx) => {
                  if (idx !== wIdx) return item
                  const nextSide = patch.wall ?? item.wall
                  const nextWallLen = getWallLength(sp.size, nextSide)
                  const nextW = Math.min(patch.width_ft ?? item.width_ft, Math.max(0.75, nextWallLen - 0.25))
                  const half = nextW / 2
                  const rawOff = patch.offset_ft ?? item.offset_ft
                  const safeOff = roundQuarter(
                    Math.max(Math.min(nextWallLen / 2, half), Math.min(Math.max(nextWallLen / 2, nextWallLen - half), rawOff))
                  )
                  return {
                    ...item,
                    ...patch,
                    wall: nextSide,
                    width_ft: roundQuarter(nextW),
                    offset_ft: safeOff,
                  }
                }),
              }
            }),
          }),
          coalesceKey
        )
      }
    }

    const deleteWindow = () => {
      if (isWallOwner) {
        updateBuiltUp((b) => ({
          ...b,
          custom_walls: b.custom_walls.map((w, wi) =>
            wi === wallIdx ? { ...w, windows: w.windows.filter((_, i) => i !== wIdx) } : w
          ),
        }))
        onSelectElement({ kind: "wall", floorId: floor.id, wallId: ownerWall!.id })
      } else {
        updateBuiltUp((b) => ({
          ...b,
          spaces: b.spaces.map((sp, si) =>
            si === spaceIdx ? { ...sp, windows: sp.windows.filter((_, i) => i !== wIdx) } : sp
          ),
        }))
        onSelectElement({ kind: "room", floorId: floor.id, spaceId: ownerSpace!.id })
      }
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              isWallOwner
                ? onSelectElement({ kind: "wall", floorId: floor.id, wallId: ownerWall!.id })
                : onSelectElement({ kind: "room", floorId: floor.id, spaceId: ownerSpace!.id })
            }
          >
            <ArrowLeftIcon data-icon="inline-start" />
            {isWallOwner ? "Back to Wall" : ownerSpace!.name}
          </Button>
          <Button variant="ghost" size="xs" className="text-destructive" onClick={deleteWindow}>
            <Trash2Icon data-icon="inline-start" />
            Delete Window
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-sky-50/70 px-3 py-2 dark:bg-sky-950/30">
          <div className="flex items-center gap-2">
            <GridIcon className="size-4 text-sky-600" />
            <div>
              <div className="text-sm font-semibold">Window Details</div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                On {isWallOwner ? `Custom Wall (${roundTenth(wallLen)}')` : `${ownerSpace!.name} · ${winSide} Wall`}
              </div>
            </div>
          </div>
          <Badge variant={lintelHeight > wallHeight + 0.05 ? "destructive" : "outline"} className="tabular-nums">
            Top {lintelHeight}&apos; / {wallHeight}&apos;
          </Badge>
        </div>

        <FieldGroup>
          <Field>
            <FieldLabel>Window Type</FieldLabel>
            <Select
              items={WINDOW_KIND_OPTIONS}
              value={win.kind}
              onValueChange={(v) => {
                if (!v) return
                const k = v as WindowKind
                const def = getDefaultWindowProps(k)
                updateWindow({ kind: k, ...def })
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {WINDOW_KIND_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Width (ft)</FieldLabel>
              <NumberInput
                value={win.width_ft}
                min={0.75}
                max={Math.max(1, roundQuarter(wallLen))}
                step={0.25}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateWindow({ width_ft: v }, `win-w-${win.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Height (ft)</FieldLabel>
              <NumberInput
                value={win.height_ft}
                min={0.75}
                max={Math.min(14, wallHeight)}
                step={0.25}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateWindow({ height_ft: v }, `win-h-${win.id}`)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Sill Height (ft)</FieldLabel>
              <NumberInput
                value={win.sill_height_ft}
                min={0}
                max={Math.max(0, roundQuarter(wallHeight - 0.5))}
                step={0.25}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateWindow({ sill_height_ft: v }, `win-sill-${win.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel className="flex items-center justify-between">
                <span>Offset (ft)</span>
                <button
                  type="button"
                  className="text-[10px] font-medium text-primary hover:underline"
                  onClick={() => updateWindow({ offset_ft: roundQuarter(wallLen / 2) })}
                >
                  Center
                </button>
              </FieldLabel>
              <NumberInput
                value={win.offset_ft}
                min={roundQuarter(win.width_ft / 2)}
                max={roundQuarter(Math.max(win.width_ft / 2, wallLen - win.width_ft / 2))}
                step={0.25}
                unit="ft"
                onChange={(v) => v != null && updateWindow({ offset_ft: v }, `win-off-${win.id}`)}
              />
            </Field>
          </div>

          {winSide ? (
            <Field>
              <FieldLabel>Room Wall Side</FieldLabel>
              <Select
                items={SIDE_OPTIONS}
                value={winSide}
                onValueChange={(v) => v && updateWindow({ wall: v as Side })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {SIDE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          ) : null}

          <p className="rounded-md bg-muted/40 px-2.5 py-2 text-[11px] text-muted-foreground">
            Lintel top sits at <strong>{formatFeetInches(lintelHeight, true)}</strong> from floor level. Drag along the wall on 2D to reposition.
          </p>
        </FieldGroup>
      </div>
    )
  }

  // ===================== FURNITURE DETAILS =====================
  if (selection.kind === "furniture") {
    const spaceIdx = floor.built_up_area.spaces.findIndex((s) => s.id === selection.spaceId)
    const space = spaceIdx >= 0 ? floor.built_up_area.spaces[spaceIdx] : null
    const fnIdx = space ? space.furniture.findIndex((f) => f.id === selection.furnitureId) : -1
    const fn = space && fnIdx >= 0 ? space.furniture[fnIdx] : null
    if (!space || !fn) return null

    const updateFurn = (patch: Partial<typeof fn>, coalesceKey?: string) => {
      updateBuiltUp(
        (b) => ({
          ...b,
          spaces: b.spaces.map((s, si) =>
            si === spaceIdx
              ? {
                  ...s,
                  furniture: s.furniture.map((item, idx) =>
                    idx === fnIdx ? { ...item, ...patch } : item
                  ),
                }
              : s
          ),
        }),
        coalesceKey
      )
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="xs"
            onClick={() => onSelectElement({ kind: "room", floorId: floor.id, spaceId: space.id })}
          >
            <ArrowLeftIcon data-icon="inline-start" />
            {space.name}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="text-destructive"
            onClick={() => {
              updateBuiltUp((b) => ({
                ...b,
                spaces: b.spaces.map((s, si) =>
                  si === spaceIdx
                    ? { ...s, furniture: s.furniture.filter((_, idx) => idx !== fnIdx) }
                    : s
                ),
              }))
              onSelectElement({ kind: "room", floorId: floor.id, spaceId: space.id })
            }}
          >
            <Trash2Icon data-icon="inline-start" />
            Delete Item
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <div className="flex items-center gap-2">
            <SofaIcon className="size-4 text-primary" />
            <div>
              <div className="text-sm font-semibold">
                {fn.label || FURNITURE_MAP[fn.kind]?.label || fn.kind}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Inside {space.name} · {fn.rotation_deg}°
              </div>
            </div>
          </div>
          <Button
            variant="outline"
            size="xs"
            onClick={() => updateFurn({ rotation_deg: (fn.rotation_deg + 90) % 360 })}
            title="Rotate 90° (R)"
          >
            <RotateCwIcon data-icon="inline-start" />
            90°
          </Button>
        </div>

        <FieldGroup>
          <Field>
            <FieldLabel>Item Type</FieldLabel>
            <Select
              items={FURN_ITEMS}
              value={fn.kind}
              onValueChange={(v) => {
                if (!v) return
                const cat = FURNITURE_MAP[v as FurnitureKind]
                updateFurn({
                  kind: cat.kind,
                  width_ft: cat.widthFt,
                  depth_ft: cat.depthFt,
                  height_ft: cat.heightFt,
                  mount_height_ft: cat.defaultMountHeightFt ?? 0,
                })
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  {FURNITURE_CATALOG.map((item) => (
                    <SelectItem key={item.kind} value={item.kind}>{item.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel>Custom Label</FieldLabel>
            <Input
              value={fn.label ?? ""}
              placeholder={FURNITURE_MAP[fn.kind]?.label}
              onChange={(e) => updateFurn({ label: e.target.value || null }, `fn-lbl-${fn.id}`)}
            />
          </Field>

          <div className="grid grid-cols-3 gap-2">
            <Field>
              <FieldLabel className="text-[11px]">Width (ft)</FieldLabel>
              <NumberInput
                value={fn.width_ft}
                min={0.3}
                max={40}
                step={0.25}
                onChange={(v) => v != null && updateFurn({ width_ft: v }, `fn-w-${fn.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">Depth (ft)</FieldLabel>
              <NumberInput
                value={fn.depth_ft}
                min={0.3}
                max={40}
                step={0.25}
                onChange={(v) => v != null && updateFurn({ depth_ft: v }, `fn-d-${fn.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">Height (ft)</FieldLabel>
              <NumberInput
                value={fn.height_ft}
                min={0.3}
                max={20}
                step={0.25}
                onChange={(v) => v != null && updateFurn({ height_ft: v }, `fn-h-${fn.id}`)}
              />
            </Field>
          </div>

          <Field>
            <FieldLabel className="flex items-center justify-between text-[11px]">
              <span>Mount Height Above Floor (ft)</span>
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  className="rounded border px-1.5 py-0 text-[10px] hover:bg-muted"
                  onClick={() => updateFurn({ mount_height_ft: 0 })}
                >
                  Floor
                </button>
                <button
                  type="button"
                  className="rounded border px-1.5 py-0 text-[10px] hover:bg-muted"
                  onClick={() => updateFurn({ mount_height_ft: 7.5 })}
                >
                  Wall 7.5&apos;
                </button>
                <button
                  type="button"
                  className="rounded border px-1.5 py-0 text-[10px] hover:bg-muted"
                  onClick={() =>
                    updateFurn({
                      mount_height_ft: Math.max(
                        6,
                        roundQuarter((space.ceiling_height_ft ?? floor.default_wall_height_ft) - fn.height_ft)
                      ),
                    })
                  }
                >
                  Ceiling
                </button>
              </span>
            </FieldLabel>
            <NumberInput
              value={fn.mount_height_ft ?? FURNITURE_MAP[fn.kind]?.defaultMountHeightFt ?? 0}
              min={0}
              max={18}
              step={0.25}
              unit="ft"
              stepper
              onChange={(v) => v != null && updateFurn({ mount_height_ft: v }, `fn-mh-${fn.id}`)}
            />
          </Field>

          <div className="grid grid-cols-3 gap-2">
            <Field>
              <FieldLabel className="text-[11px]">Room X</FieldLabel>
              <NumberInput
                value={fn.x_ft}
                min={0}
                max={space.size.width_ft}
                step={0.25}
                onChange={(v) => v != null && updateFurn({ x_ft: v }, `fn-x-${fn.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">Room Z</FieldLabel>
              <NumberInput
                value={fn.z_ft}
                min={0}
                max={space.size.length_ft}
                step={0.25}
                onChange={(v) => v != null && updateFurn({ z_ft: v }, `fn-z-${fn.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel className="text-[11px]">Angle (°)</FieldLabel>
              <NumberInput
                value={fn.rotation_deg}
                min={0}
                max={359}
                step={15}
                onChange={(v) => v != null && updateFurn({ rotation_deg: ((v % 360) + 360) % 360 }, `fn-r-${fn.id}`)}
              />
            </Field>
          </div>

          <Button
            variant="outline"
            size="xs"
            className="w-fit"
            onClick={() =>
              updateFurn({
                x_ft: roundQuarter(space.size.width_ft / 2),
                z_ft: roundQuarter(space.size.length_ft / 2),
              })
            }
          >
            <CrosshairIcon data-icon="inline-start" />
            Center in {space.name}
          </Button>
        </FieldGroup>
      </div>
    )
  }

  // ===================== STAIRCASE DETAILS =====================
  if (selection.kind === "stair") {
    const stIdx = floor.built_up_area.stairs.findIndex((s) => s.id === selection.stairId)
    const st = stIdx >= 0 ? floor.built_up_area.stairs[stIdx] : null
    if (!st) return null

    const riserIn = roundTenth(((floor.default_wall_height_ft + floor.slab_thickness_ft) * 12) / Math.max(4, st.steps))
    const updateStair = (patch: Partial<typeof st>, coalesceKey?: string) => {
      updateBuiltUp(
        (b) => ({
          ...b,
          stairs: b.stairs.map((item, idx) => (idx === stIdx ? { ...item, ...patch } : item)),
        }),
        coalesceKey
      )
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="xs" onClick={() => onBackToFloor(floor.id)}>
            <ArrowLeftIcon data-icon="inline-start" />
            {floor.name}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="text-destructive"
            onClick={() => {
              updateBuiltUp((b) => ({
                ...b,
                stairs: b.stairs.filter((_, idx) => idx !== stIdx),
              }))
              onBackToFloor(floor.id)
            }}
          >
            <Trash2Icon data-icon="inline-start" />
            Delete Stair
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <div className="flex items-center gap-2">
            <TrendingUpIcon className="size-4 text-primary" />
            <div>
              <div className="text-sm font-semibold">Staircase Details</div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                {st.size.width_ft}&apos; × {st.size.length_ft}&apos; · ~{riserIn}&quot; riser
              </div>
            </div>
          </div>
          <Badge variant="secondary">{st.steps} steps</Badge>
        </div>

        <FieldGroup>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Width (ft)</FieldLabel>
              <NumberInput
                value={st.size.width_ft}
                min={2}
                max={30}
                step={0.5}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateStair({ size: { ...st.size, width_ft: v } }, `st-w-${st.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Length (ft)</FieldLabel>
              <NumberInput
                value={st.size.length_ft}
                min={3}
                max={35}
                step={0.5}
                unit="ft"
                stepper
                onChange={(v) => v != null && updateStair({ size: { ...st.size, length_ft: v } }, `st-l-${st.id}`)}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Style</FieldLabel>
              <Select
                items={STAIR_STYLE_OPTIONS}
                value={st.style}
                onValueChange={(v) => v && updateStair({ style: v as StairStyle })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectGroup>
                    {STAIR_STYLE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Direction</FieldLabel>
              <Select
                items={SIDE_OPTIONS}
                value={st.direction}
                onValueChange={(v) => v && updateStair({ direction: v as Side })}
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
          <Field>
            <FieldLabel>Number of Steps</FieldLabel>
            <NumberInput
              value={st.steps}
              min={4}
              max={40}
              step={1}
              stepper
              onChange={(v) => v != null && updateStair({ steps: Math.round(v) }, `st-s-${st.id}`)}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Position X (ft)</FieldLabel>
              <NumberInput
                value={st.position.x_ft}
                min={0}
                max={pw}
                step={0.5}
                unit="ft"
                onChange={(v) => v != null && updateStair({ position: { ...st.position, x_ft: v } }, `st-x-${st.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Position Z (ft)</FieldLabel>
              <NumberInput
                value={st.position.z_ft}
                min={0}
                max={pl}
                step={0.5}
                unit="ft"
                onChange={(v) => v != null && updateStair({ position: { ...st.position, z_ft: v } }, `st-z-${st.id}`)}
              />
            </Field>
          </div>
        </FieldGroup>
      </div>
    )
  }

  // ===================== RCC COLUMN DETAILS =====================
  if (selection.kind === "column") {
    const cIdx = floor.built_up_area.columns.findIndex((c) => c.id === selection.columnId)
    const col = cIdx >= 0 ? floor.built_up_area.columns[cIdx] : null
    if (!col) return null

    const updateCol = (patch: Partial<typeof col>, coalesceKey?: string) => {
      updateBuiltUp(
        (b) => ({
          ...b,
          columns: b.columns.map((item, idx) => (idx === cIdx ? { ...item, ...patch } : item)),
        }),
        coalesceKey
      )
    }

    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="xs" onClick={() => onBackToFloor(floor.id)}>
            <ArrowLeftIcon data-icon="inline-start" />
            {floor.name}
          </Button>
          <Button
            variant="ghost"
            size="xs"
            className="text-destructive"
            onClick={() => {
              updateBuiltUp((b) => ({
                ...b,
                columns: b.columns.filter((_, idx) => idx !== cIdx),
              }))
              onBackToFloor(floor.id)
            }}
          >
            <Trash2Icon data-icon="inline-start" />
            Delete Column
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
          <div className="flex items-center gap-2">
            <Columns3Icon className="size-4 text-primary" />
            <div>
              <div className="text-sm font-semibold">RCC Structural Column</div>
              <div className="text-[11px] text-muted-foreground tabular-nums">
                {col.width_in}&quot; × {col.depth_in}&quot; · Full Floor Height ({floor.default_wall_height_ft}&apos;)
              </div>
            </div>
          </div>
        </div>

        <FieldGroup>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Width (in)</FieldLabel>
              <NumberInput
                value={col.width_in}
                min={4}
                max={48}
                step={1}
                unit="in"
                stepper
                onChange={(v) => v != null && updateCol({ width_in: v }, `col-w-${col.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Depth (in)</FieldLabel>
              <NumberInput
                value={col.depth_in}
                min={4}
                max={48}
                step={1}
                unit="in"
                stepper
                onChange={(v) => v != null && updateCol({ depth_in: v }, `col-d-${col.id}`)}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Standard RCC:</span>
            {COLUMN_PRESETS.map((p) => (
              <Button
                key={p.label}
                variant={col.width_in === p.w && col.depth_in === p.d ? "secondary" : "outline"}
                size="xs"
                onClick={() => updateCol({ width_in: p.w, depth_in: p.d })}
              >
                {p.label}
              </Button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Field>
              <FieldLabel>Center X (ft)</FieldLabel>
              <NumberInput
                value={col.position.x_ft}
                min={0}
                max={pw}
                step={0.5}
                unit="ft"
                onChange={(v) => v != null && updateCol({ position: { ...col.position, x_ft: v } }, `col-x-${col.id}`)}
              />
            </Field>
            <Field>
              <FieldLabel>Center Z (ft)</FieldLabel>
              <NumberInput
                value={col.position.z_ft}
                min={0}
                max={pl}
                step={0.5}
                unit="ft"
                onChange={(v) => v != null && updateCol({ position: { ...col.position, z_ft: v } }, `col-z-${col.id}`)}
              />
            </Field>
          </div>
        </FieldGroup>
      </div>
    )
  }

  return null
}
