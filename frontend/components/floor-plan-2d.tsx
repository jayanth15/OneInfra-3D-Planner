"use client"

import * as React from "react"
import {
  BrickWallIcon,
  CopyIcon,
  CrosshairIcon,
  DoorOpenIcon,
  EyeIcon,
  EyeOffIcon,
  GridIcon,
  MagnetIcon,
  MinusIcon,
  PaintBucketIcon,
  PlusIcon,
  RotateCcwIcon,
  RotateCwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { CanvasSelection } from "@/lib/canvas-selection"
import { getSelectionRoomId } from "@/lib/canvas-selection"
import { formatArea, formatDimensions, formatFeetInches } from "@/lib/measurements"
import { compileFloor } from "@/lib/plan-compiler"
import {
  duplicateSpaceSpec,
  getDefaultDoorProps,
  getDefaultWindowProps,
  getWallLength,
  roundHalf,
  roundQuarter,
  roundTenth,
  updateSpaceGeometrySmart,
} from "@/lib/plan-mutations"
import type { PlacementTool } from "@/components/place-tool-panel"
import type {
  ArchitecturalPlanDocument,
  AreaUnit,
  ColumnSpec,
  CompiledWall,
  CustomWallSpec,
  DoorSpec,
  Side,
  SpaceFurniture,
  SpaceSpec,
  StairSpec,
  WallDoorSpec,
  WallWindowSpec,
  WindowSpec,
} from "@/lib/plan-types"
import { FURNITURE_MAP, ROOM_TYPE_MAP, isDoorOpeningKind } from "@/lib/room-catalog"
import {
  buildMappedSpaceForZone,
  clampWallOpenings,
  detectEnclosedWallZones,
  QUICK_MAP_ROOM_PRESETS,
  type DetectedWallZone,
} from "@/lib/wall-room-mapper"

interface FloorPlan2DProps {
  plan: ArchitecturalPlanDocument
  floorIndex: number
  unit: AreaUnit
  selectedRoomId?: string | null
  selection?: CanvasSelection | null
  errorSpaceIds?: Set<string>
  onSelectRoom?: (floorId: string, roomId: string) => void
  onSelectElement?: (selection: CanvasSelection | null) => void
  onDeselect?: () => void
  editable?: boolean
  placementTool?: PlacementTool
  onUpdatePlacementTool?: (next: PlacementTool) => void
  onPlanChange?: (nextPlan: ArchitecturalPlanDocument, opts?: { coalesceKey?: string }) => void
  className?: string
}

type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w"

type DragState =
  | {
      mode: "pan"
      startClientX: number
      startClientY: number
      startVb: { x: number; y: number; w: number; h: number }
      moved: boolean
    }
  | {
      mode: "move-room"
      spaceId: string
      spaceIdx: number
      startPlotX: number
      startPlotZ: number
      origX: number
      origZ: number
      widthFt: number
      lengthFt: number
      moved: boolean
    }
  | {
      mode: "resize-room"
      spaceId: string
      spaceIdx: number
      handle: ResizeHandle
      startPlotX: number
      startPlotZ: number
      origX: number
      origZ: number
      origW: number
      origL: number
      moved: boolean
    }
  | {
      mode: "move-wall"
      wallIdx: number
      wallId: string
      startPlotX: number
      startPlotZ: number
      origStartX: number
      origStartZ: number
      origEndX: number
      origEndZ: number
      moved: boolean
    }
  | {
      mode: "drag-wall-endpoint"
      wallIdx: number
      wallId: string
      endKey: "start" | "end"
      moved: boolean
    }
  | {
      mode: "drag-opening"
      ownerKind: "space"
      spaceIdx: number
      spaceId: string
      openingType: "door" | "window"
      itemIdx: number
      openingId: string
      moved: boolean
    }
  | {
      mode: "drag-opening"
      ownerKind: "wall"
      wallIdx: number
      wallId: string
      openingType: "door" | "window"
      itemIdx: number
      openingId: string
      moved: boolean
    }
  | {
      mode: "drag-furniture"
      spaceIdx: number
      spaceId: string
      furnIdx: number
      furnId: string
      startPlotX: number
      startPlotZ: number
      origX: number
      origZ: number
      moved: boolean
    }
  | {
      mode: "drag-stair"
      stairIdx: number
      stairId: string
      startPlotX: number
      startPlotZ: number
      origX: number
      origZ: number
      moved: boolean
    }
  | {
      mode: "drag-column"
      colIdx: number
      colId: string
      startPlotX: number
      startPlotZ: number
      origX: number
      origZ: number
      moved: boolean
    }

const SNAP_THRESHOLD = 0.55

function snapValue(val: number, targets: number[], enabled: boolean, gridStep = 0.5): { value: number; snappedTo: number | null } {
  if (!enabled) {
    return { value: roundQuarter(val), snappedTo: null }
  }
  let bestTarget: number | null = null
  let bestDist = SNAP_THRESHOLD
  for (const t of targets) {
    const d = Math.abs(val - t)
    if (d < bestDist) {
      bestDist = d
      bestTarget = t
    }
  }
  if (bestTarget !== null) {
    return { value: bestTarget, snappedTo: bestTarget }
  }
  return { value: Math.round(val / gridStep) * gridStep, snappedTo: null }
}

const OPEN_AIR_ROOM_TYPES = new Set([
  "balcony",
  "terrace",
  "parking",
  "courtyard",
  "garden",
  "sitout",
  "cutout",
  "open_below",
])

function makePlacementId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 7)}`
}

/**
 * 2D Blueprint Viewer & Editor compiled from v2 ArchitecturalPlanDocument JSON.
 * Strictly read-only by default (`editable = false`, used in customer `/view/[slug]`).
 * When `editable = true` (Admin Studio), supports direct drag/resize/snap, continuous
 * wall drawing + enclosed wall-to-room mapping, and click-to-inspect for every material
 * (rooms, custom walls, doors, windows, furniture, stairs, and RCC columns).
 */
export function FloorPlan2D({
  plan,
  floorIndex,
  unit,
  selectedRoomId = null,
  selection = null,
  errorSpaceIds,
  onSelectRoom,
  onSelectElement,
  onDeselect,
  editable = false,
  placementTool,
  onUpdatePlacementTool,
  onPlanChange,
  className,
}: FloorPlan2DProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const svgRef = React.useRef<SVGSVGElement | null>(null)
  const safeFloorIndex = plan.floors[floorIndex] ? floorIndex : 0
  const floorSpec = plan.floors[safeFloorIndex]
  const compiled = React.useMemo(() => (floorSpec ? compileFloor(floorSpec) : null), [floorSpec])

  const { width_ft: pw, length_ft: pl, road, setbacks_ft: sb } = plan.plot
  const margin = 9
  const roadVisualW = Math.min(10, Math.max(4.5, road.width_ft * 0.2))
  const vbKey = `${pw}-${pl}-${road.side}`
  const defaultVb = React.useMemo(
    () => ({
      x: -margin,
      y: -margin,
      w: pw + margin * 2 + (road.side === "E" ? 4 : 0),
      h: pl + margin * 2 + (road.side === "S" ? 4 : 0),
    }),
    [pw, pl, road.side]
  )
  const [vbOverride, setVbOverride] = React.useState<{
    key: string
    vb: typeof defaultVb
  } | null>(null)
  const vb = vbOverride && vbOverride.key === vbKey ? vbOverride.vb : defaultVb

  const setVb = React.useCallback(
    (updater: typeof defaultVb | ((prev: typeof defaultVb) => typeof defaultVb)) => {
      setVbOverride((prev) => {
        const current = prev && prev.key === vbKey ? prev.vb : defaultVb
        const next = typeof updater === "function" ? updater(current) : updater
        return { key: vbKey, vb: next }
      })
    },
    [vbKey, defaultVb]
  )

  const [snapEnabled, setSnapEnabled] = React.useState(true)
  const [showGuides, setShowGuides] = React.useState(true)
  const [selectedFurn, setSelectedFurn] = React.useState<{
    spaceId: string
    furnId: string
  } | null>(null)
  const [quickMapZone, setQuickMapZone] = React.useState<DetectedWallZone | null>(null)
  const [quickMapCustomName, setQuickMapCustomName] = React.useState("")
  const [guides, setGuides] = React.useState<{ x: number | null; z: number | null }>({
    x: null,
    z: null,
  })
  const [dragHud, setDragHud] = React.useState<string | null>(null)
  const [hoverPt, setHoverPt] = React.useState<{ x: number; z: number; altKey: boolean } | null>(null)
  const [wallStartState, setWallStartState] = React.useState<{
    key: string
    pt: { x: number; z: number }
  } | null>(null)
  const dragRef = React.useRef<DragState | null>(null)

  const clientToPlot = React.useCallback(
    (clientX: number, clientY: number): { x: number; z: number } | null => {
      const svg = svgRef.current
      if (!svg) return null
      const ctm = svg.getScreenCTM()
      if (ctm) {
        const pt = svg.createSVGPoint()
        pt.x = clientX
        pt.y = clientY
        const transformed = pt.matrixTransform(ctm.inverse())
        return { x: transformed.x, z: transformed.y }
      }
      const rect = svg.getBoundingClientRect()
      const scale = Math.max(vb.w / rect.width, vb.h / rect.height)
      return {
        x: vb.x + (clientX - rect.left) * scale,
        z: vb.y + (clientY - rect.top) * scale,
      }
    },
    [vb]
  )

  const zoom = (factor: number) => {
    setVb((prev) => {
      const nw = Math.max(10, Math.min(pw * 4, prev.w * factor))
      const nh = Math.max(10, Math.min(pl * 4, prev.h * factor))
      return { x: prev.x + (prev.w - nw) / 2, y: prev.y + (prev.h - nh) / 2, w: nw, h: nh }
    })
  }

  const wallById = React.useMemo(() => {
    const map = new Map<string, CompiledWall>()
    for (const w of compiled?.walls ?? []) map.set(w.id, w)
    return map
  }, [compiled?.walls])

  // Map custom wall ID -> index in floorSpec.built_up_area.custom_walls
  const customWallIdxMap = React.useMemo(() => {
    const map = new Map<string, number>()
    if (!floorSpec) return map
    floorSpec.built_up_area.custom_walls.forEach((cw, idx) => {
      map.set(cw.id, idx)
    })
    return map
  }, [floorSpec])

  // Map opening ID -> owning space OR custom wall & index for direct selection & dragging
  const openingOwnerMap = React.useMemo(() => {
    const map = new Map<
      string,
      | { ownerKind: "space"; spaceIdx: number; spaceId: string; openingType: "door" | "window"; itemIdx: number }
      | { ownerKind: "wall"; wallIdx: number; wallId: string; openingType: "door" | "window"; itemIdx: number }
    >()
    if (!floorSpec) return map
    floorSpec.built_up_area.spaces.forEach((sp, sIdx) => {
      sp.doors.forEach((d, dIdx) => {
        map.set(d.id, { ownerKind: "space", spaceIdx: sIdx, spaceId: sp.id, openingType: "door", itemIdx: dIdx })
      })
      sp.windows.forEach((w, wIdx) => {
        map.set(w.id, { ownerKind: "space", spaceIdx: sIdx, spaceId: sp.id, openingType: "window", itemIdx: wIdx })
      })
    })
    floorSpec.built_up_area.custom_walls.forEach((cw, wIdx) => {
      cw.doors.forEach((d, dIdx) => {
        map.set(d.id, { ownerKind: "wall", wallIdx: wIdx, wallId: cw.id, openingType: "door", itemIdx: dIdx })
      })
      cw.windows.forEach((w, winIdx) => {
        map.set(w.id, { ownerKind: "wall", wallIdx: wIdx, wallId: cw.id, openingType: "window", itemIdx: winIdx })
      })
    })
    return map
  }, [floorSpec])

  // Map furniture ID -> owning space & index
  const furnOwnerMap = React.useMemo(() => {
    const map = new Map<string, { spaceIdx: number; spaceId: string; furnIdx: number }>()
    if (!floorSpec) return map
    floorSpec.built_up_area.spaces.forEach((sp, sIdx) => {
      sp.furniture.forEach((fn, fnIdx) => {
        map.set(fn.id, { spaceIdx: sIdx, spaceId: sp.id, furnIdx: fnIdx })
      })
    })
    return map
  }, [floorSpec])

  // Detect unmapped enclosed regions bounded by drawn walls (ready for 1-click room mapping)
  const detectedZones = React.useMemo(
    () => (editable && floorSpec ? detectEnclosedWallZones(floorSpec) : []),
    [editable, floorSpec]
  )

  const emitFloorUpdate = React.useCallback(
    (
      updater: (f: ArchitecturalPlanDocument["floors"][number]) => ArchitecturalPlanDocument["floors"][number],
      coalesceKey?: string
    ) => {
      if (!onPlanChange) return
      onPlanChange(
        {
          ...plan,
          floors: plan.floors.map((f, i) => (i === safeFloorIndex ? updater(f) : f)),
        },
        coalesceKey ? { coalesceKey } : undefined
      )
    },
    [onPlanChange, plan, safeFloorIndex]
  )

  const selectElement = React.useCallback(
    (next: CanvasSelection | null) => {
      setQuickMapZone(null)
      if (!next) {
        setSelectedFurn(null)
        onSelectElement?.(null)
        onDeselect?.()
        return
      }
      if (next.kind === "furniture") {
        setSelectedFurn({ spaceId: next.spaceId, furnId: next.furnitureId })
      } else {
        setSelectedFurn(null)
      }
      if (onSelectElement) {
        onSelectElement(next)
      } else if (next.kind === "room") {
        onSelectRoom?.(next.floorId, next.spaceId)
      }
    },
    [onSelectElement, onSelectRoom, onDeselect]
  )

  // Snap targets for a given space/wall (all other spaces + custom walls + footprint + plot edges)
  const getSnapTargets = React.useCallback(
    (excludeSpaceId: string, excludeWallId?: string) => {
      if (!floorSpec) return { xs: [0, pw], zs: [0, pl] }
      const fp = floorSpec.built_up_area.footprint
      const xs = new Set<number>([0, pw, fp.x_ft, fp.x_ft + fp.width_ft])
      const zs = new Set<number>([0, pl, fp.z_ft, fp.z_ft + fp.length_ft])
      for (const s of floorSpec.built_up_area.spaces) {
        if (s.id === excludeSpaceId) continue
        xs.add(s.position.x_ft)
        xs.add(s.position.x_ft + s.size.width_ft)
        zs.add(s.position.z_ft)
        zs.add(s.position.z_ft + s.size.length_ft)
      }
      for (const cw of floorSpec.built_up_area.custom_walls) {
        if (cw.id === excludeWallId) continue
        xs.add(cw.start.x_ft)
        xs.add(cw.end.x_ft)
        zs.add(cw.start.z_ft)
        zs.add(cw.end.z_ft)
      }
      return { xs: Array.from(xs), zs: Array.from(zs) }
    },
    [floorSpec, pw, pl]
  )

  // Snap a point precisely to existing wall endpoints or T-junctions on existing walls
  const snapPointToWalls = React.useCallback(
    (
      rawX: number,
      rawZ: number,
      useSnap: boolean,
      excludeWallId?: string
    ): { x: number; z: number; snappedExisting: boolean } => {
      const clampedX = Math.max(0, Math.min(pw, rawX))
      const clampedZ = Math.max(0, Math.min(pl, rawZ))
      if (!useSnap || !floorSpec) {
        return { x: roundQuarter(clampedX), z: roundQuarter(clampedZ), snappedExisting: false }
      }

      // 1. Endpoint magnetic snap (existing custom wall endpoints & room corners)
      let bestPt: { x: number; z: number; dist: number } | null = null
      const checkEndpoint = (px: number, pz: number) => {
        const d = Math.hypot(clampedX - px, clampedZ - pz)
        if (d <= 0.65 && (!bestPt || d < bestPt.dist)) {
          bestPt = { x: px, z: pz, dist: d }
        }
      }
      for (const cw of floorSpec.built_up_area.custom_walls) {
        if (cw.id === excludeWallId) continue
        checkEndpoint(cw.start.x_ft, cw.start.z_ft)
        checkEndpoint(cw.end.x_ft, cw.end.z_ft)
      }
      for (const sp of floorSpec.built_up_area.spaces) {
        if (sp.type === "cutout") continue
        const x1 = sp.position.x_ft
        const z1 = sp.position.z_ft
        const x2 = x1 + sp.size.width_ft
        const z2 = z1 + sp.size.length_ft
        checkEndpoint(x1, z1)
        checkEndpoint(x2, z1)
        checkEndpoint(x1, z2)
        checkEndpoint(x2, z2)
      }
      if (bestPt !== null) {
        const found = bestPt as { x: number; z: number; dist: number }
        return { x: found.x, z: found.z, snappedExisting: true }
      }

      // 2. T-junction snap along existing custom wall segments
      let bestSegPt: { x: number; z: number; dist: number } | null = null
      for (const cw of floorSpec.built_up_area.custom_walls) {
        if (cw.id === excludeWallId) continue
        const dx = cw.end.x_ft - cw.start.x_ft
        const dz = cw.end.z_ft - cw.start.z_ft
        const lenSq = dx * dx + dz * dz
        if (lenSq < 0.1) continue
        const t = Math.max(0, Math.min(1, ((clampedX - cw.start.x_ft) * dx + (clampedZ - cw.start.z_ft) * dz) / lenSq))
        const px = roundHalf(cw.start.x_ft + t * dx)
        const pz = roundHalf(cw.start.z_ft + t * dz)
        const d = Math.hypot(clampedX - px, clampedZ - pz)
        if (d <= 0.5 && (!bestSegPt || d < bestSegPt.dist)) {
          bestSegPt = { x: px, z: pz, dist: d }
        }
      }
      if (bestSegPt !== null) {
        const found = bestSegPt as { x: number; z: number; dist: number }
        return { x: found.x, z: found.z, snappedExisting: true }
      }

      // 3. Axis & 0.5' grid snap
      const { xs, zs } = getSnapTargets("", excludeWallId)
      const sx = snapValue(clampedX, xs, true, 0.5)
      const sz = snapValue(clampedZ, zs, true, 0.5)
      return { x: roundQuarter(sx.value), z: roundQuarter(sz.value), snappedExisting: false }
    },
    [floorSpec, pw, pl, getSnapTargets]
  )

  if (!floorSpec || !compiled) return null

  const effectiveSelection: CanvasSelection | null =
    selection && selection.floorId === floorSpec.id
      ? selection
      : selectedRoomId
        ? { kind: "room", floorId: floorSpec.id, spaceId: selectedRoomId }
        : null

  const effectiveSelectedRoomId = getSelectionRoomId(effectiveSelection) ?? (selection ? null : selectedRoomId)

  const activeSelectedRoom = effectiveSelectedRoomId
    ? floorSpec.built_up_area.spaces.find((s) => s.id === effectiveSelectedRoomId) ?? null
    : null
  const activeSelectedRoomIdx = activeSelectedRoom
    ? floorSpec.built_up_area.spaces.findIndex((s) => s.id === activeSelectedRoom.id)
    : -1

  const activeSelectedWall =
    effectiveSelection?.kind === "wall"
      ? floorSpec.built_up_area.custom_walls.find((w) => w.id === effectiveSelection.wallId) ?? null
      : null
  const activeSelectedWallIdx = activeSelectedWall
    ? floorSpec.built_up_area.custom_walls.findIndex((w) => w.id === activeSelectedWall.id)
    : -1

  const activeSelectedFurnInfo = (() => {
    if (effectiveSelection?.kind === "furniture") {
      const sIdx = floorSpec.built_up_area.spaces.findIndex((s) => s.id === effectiveSelection.spaceId)
      const sp = sIdx >= 0 ? floorSpec.built_up_area.spaces[sIdx] : null
      const fnIdx = sp ? sp.furniture.findIndex((f) => f.id === effectiveSelection.furnitureId) : -1
      const fn = sp && fnIdx >= 0 ? sp.furniture[fnIdx] : null
      if (sp && fn) return { space: sp, spaceIdx: sIdx, furn: fn, furnIdx: fnIdx }
    }
    if (selectedFurn && activeSelectedRoom && selectedFurn.spaceId === activeSelectedRoom.id) {
      const fnIdx = activeSelectedRoom.furniture.findIndex((f) => f.id === selectedFurn.furnId)
      if (fnIdx >= 0) {
        return {
          space: activeSelectedRoom,
          spaceIdx: activeSelectedRoomIdx,
          furn: activeSelectedRoom.furniture[fnIdx],
          furnIdx: fnIdx,
        }
      }
    }
    return null
  })()

  const activeSelectedOpeningInfo = (() => {
    if (!effectiveSelection || (effectiveSelection.kind !== "door" && effectiveSelection.kind !== "window")) {
      return null
    }
    const id = effectiveSelection.kind === "door" ? effectiveSelection.doorId : effectiveSelection.windowId
    const owner = openingOwnerMap.get(id)
    if (!owner) return null
    if (owner.ownerKind === "wall") {
      const w = floorSpec.built_up_area.custom_walls[owner.wallIdx]
      const item = owner.openingType === "door" ? w?.doors[owner.itemIdx] : w?.windows[owner.itemIdx]
      if (!w || !item) return null
      const wallLen = Math.hypot(w.end.x_ft - w.start.x_ft, w.end.z_ft - w.start.z_ft)
      return { owner, item, wallLen, kind: owner.openingType }
    }
    const sp = floorSpec.built_up_area.spaces[owner.spaceIdx]
    const item = owner.openingType === "door" ? sp?.doors[owner.itemIdx] : sp?.windows[owner.itemIdx]
    if (!sp || !item) return null
    const wallLen = getWallLength(sp.size, item.wall)
    return { owner, item, wallLen, kind: owner.openingType }
  })()

  const activeSelectedStairIdx =
    effectiveSelection?.kind === "stair"
      ? floorSpec.built_up_area.stairs.findIndex((s) => s.id === effectiveSelection.stairId)
      : -1
  const activeSelectedStair =
    activeSelectedStairIdx >= 0 ? floorSpec.built_up_area.stairs[activeSelectedStairIdx] : null

  const activeSelectedColIdx =
    effectiveSelection?.kind === "column"
      ? floorSpec.built_up_area.columns.findIndex((c) => c.id === effectiveSelection.columnId)
      : -1
  const activeSelectedCol =
    activeSelectedColIdx >= 0 ? floorSpec.built_up_area.columns[activeSelectedColIdx] : null

  const isPlacing = editable && Boolean(placementTool) && placementTool?.mode !== "select"
  const isMapRoomMode = editable && placementTool?.mode === "map_room"
  const canInspectElements = editable && (!isPlacing || isMapRoomMode)

  const selectAndExitMapMode = (next: CanvasSelection) => {
    if (isMapRoomMode) {
      onUpdatePlacementTool?.({ mode: "select" })
    }
    selectElement(next)
  }

  const promoteCompiledWallAndSelect = (w: CompiledWall) => {
    const promoted: CustomWallSpec = {
      id: makePlacementId("cw"),
      start: { x_ft: roundQuarter(w.x1), z_ft: roundQuarter(w.z1) },
      end: { x_ft: roundQuarter(w.x2), z_ft: roundQuarter(w.z2) },
      height_ft: roundQuarter(w.height_ft),
      thickness_in: Math.max(2, roundHalf(w.thickness_ft * 12)),
      kind: w.kind,
      color: w.color ?? null,
      doors: [],
      windows: [],
    }
    emitFloorUpdate((f) => ({
      ...f,
      built_up_area: {
        ...f.built_up_area,
        custom_walls: [...f.built_up_area.custom_walls, promoted],
      },
    }))
    selectAndExitMapMode({ kind: "wall", floorId: floorSpec.id, wallId: promoted.id })
  }

  const mapZoneAsRoom = (
    zone: DetectedWallZone,
    opts: {
      name: string
      type: SpaceSpec["type"]
      floor_material?: SpaceSpec["floor_material"]
      ceiling_height_ft?: number | null
    }
  ) => {
    const { space, nextFloor } = buildMappedSpaceForZone(floorSpec, zone, opts, pw, pl)
    const remainingZones = detectEnclosedWallZones(nextFloor)
    emitFloorUpdate(() => nextFloor)
    setQuickMapZone(null)
    setQuickMapCustomName("")
    if (isMapRoomMode && remainingZones.length === 0) {
      onUpdatePlacementTool?.({ mode: "select" })
    }
    selectElement({ kind: "room", floorId: floorSpec.id, spaceId: space.id })
  }

  const handleSize = Math.max(0.45, Math.min(1.05, vb.w * 0.017))
  const wallStartKey = `${floorSpec.id}-${placementTool?.mode ?? "select"}`
  const activeWallStart =
    wallStartState && wallStartState.key === wallStartKey ? wallStartState.pt : null

  const computePlacementPreview = () => {
    if (!isPlacing || !placementTool || !hoverPt) return null
    const useSnap = snapEnabled && !hoverPt.altKey
    const fp = floorSpec.built_up_area.footprint
    const { xs, zs } = getSnapTargets("")

    if (placementTool.mode === "map_room") {
      const zone =
        detectedZones.find(
          (z) =>
            hoverPt.x >= z.x_ft &&
            hoverPt.x <= z.x_ft + z.width_ft &&
            hoverPt.z >= z.z_ft &&
            hoverPt.z <= z.z_ft + z.length_ft
        ) ?? null
      if (!zone) {
        return {
          kind: "map_room" as const,
          zone: null,
          valid: false,
          hud:
            detectedZones.length > 0
              ? `Hover inside any highlighted enclosed wall area to map as "${placementTool.name || placementTool.type}"`
              : "No enclosed unmapped wall areas found — draw closed walls first",
        }
      }
      return {
        kind: "map_room" as const,
        zone,
        valid: true,
        hud: `Click to map as "${placementTool.name || placementTool.type}" · ${formatDimensions(zone.width_ft, zone.length_ft)} (${formatArea(zone.area_sqft, unit)})`,
      }
    }

    if (placementTool.mode === "room") {
      const w = placementTool.width_ft
      const l = placementTool.length_ft
      let rawX = Math.max(0, Math.min(pw - w, hoverPt.x - w / 2))
      let rawZ = Math.max(0, Math.min(pl - l, hoverPt.z - l / 2))
      const leftS = snapValue(rawX, xs, useSnap, 0.5)
      const rightS = snapValue(rawX + w, xs, useSnap, 0.5)
      let gx: number | null = null
      if (leftS.snappedTo !== null && rightS.snappedTo !== null) {
        if (Math.abs(rawX - leftS.snappedTo) <= Math.abs(rawX + w - rightS.snappedTo)) {
          rawX = leftS.value
          gx = leftS.snappedTo
        } else {
          rawX = rightS.value - w
          gx = rightS.snappedTo
        }
      } else if (leftS.snappedTo !== null) {
        rawX = leftS.value
        gx = leftS.snappedTo
      } else if (rightS.snappedTo !== null) {
        rawX = rightS.value - w
        gx = rightS.snappedTo
      } else {
        rawX = leftS.value
      }

      const topS = snapValue(rawZ, zs, useSnap, 0.5)
      const botS = snapValue(rawZ + l, zs, useSnap, 0.5)
      let gz: number | null = null
      if (topS.snappedTo !== null && botS.snappedTo !== null) {
        if (Math.abs(rawZ - topS.snappedTo) <= Math.abs(rawZ + l - botS.snappedTo)) {
          rawZ = topS.value
          gz = topS.snappedTo
        } else {
          rawZ = botS.value - l
          gz = botS.snappedTo
        }
      } else if (topS.snappedTo !== null) {
        rawZ = topS.value
        gz = topS.snappedTo
      } else if (botS.snappedTo !== null) {
        rawZ = botS.value - l
        gz = botS.snappedTo
      } else {
        rawZ = topS.value
      }

      const x = Math.max(0, Math.min(pw - w, roundQuarter(rawX)))
      const z = Math.max(0, Math.min(pl - l, roundQuarter(rawZ)))
      const inFootprint =
        x >= fp.x_ft - 0.05 &&
        z >= fp.z_ft - 0.05 &&
        x + w <= fp.x_ft + fp.width_ft + 0.05 &&
        z + l <= fp.z_ft + fp.length_ft + 0.05
      const overlaps = floorSpec.built_up_area.spaces.some((s) => {
        if (s.type === "cutout") return false
        return (
          x < s.position.x_ft + s.size.width_ft - 0.05 &&
          x + w > s.position.x_ft + 0.05 &&
          z < s.position.z_ft + s.size.length_ft - 0.05 &&
          z + l > s.position.z_ft + 0.05
        )
      })
      const valid = inFootprint && !overlaps
      return {
        kind: "room" as const,
        x,
        z,
        w,
        l,
        gx,
        gz,
        valid,
        hud: `${placementTool.name || placementTool.type} · ${formatDimensions(w, l)} @ (${x}', ${z}')${!inFootprint ? " · Outside footprint" : overlaps ? " · Overlap!" : ""}`,
      }
    }

    if (placementTool.mode === "wall") {
      const snapped = snapPointToWalls(hoverPt.x, hoverPt.z, useSnap)
      let ex = snapped.x
      let ez = snapped.z
      if (activeWallStart && useSnap && !snapped.snappedExisting) {
        const dx = Math.abs(ex - activeWallStart.x)
        const dz = Math.abs(ez - activeWallStart.z)
        if (dx < dz * 0.27) ex = activeWallStart.x
        else if (dz < dx * 0.27) ez = activeWallStart.z
      }
      const len = activeWallStart ? Math.hypot(ex - activeWallStart.x, ez - activeWallStart.z) : 0
      return {
        kind: "wall" as const,
        start: activeWallStart,
        end: { x: ex, z: ez },
        snappedExisting: snapped.snappedExisting,
        len,
        valid: !activeWallStart || len >= 0.5,
        hud: activeWallStart
          ? `Wall ${formatFeetInches(len, true)} · H:${placementTool.height_ft}' · ${placementTool.thickness_in}"${snapped.snappedExisting ? " · Snapped!" : ""} (Esc ends chain)`
          : `Wall start @ (${ex}', ${ez}')${snapped.snappedExisting ? " · Snapped to corner" : ""} · Click to begin`,
      }
    }

    if (placementTool.mode === "door" || placementTool.mode === "window") {
      type OpeningTarget =
        | {
            targetKind: "space"
            spaceIdx: number
            spaceId: string
            side: Side
            dist: number
            offsetFt: number
            cx: number
            cz: number
            angleDeg: number
            interiorWarning: boolean
            label: string
          }
        | {
            targetKind: "wall"
            wallIdx: number
            wallId: string
            dist: number
            offsetFt: number
            cx: number
            cz: number
            angleDeg: number
            interiorWarning: boolean
            label: string
          }

      let best: OpeningTarget | null = null

      // 1. Check Custom Walls FIRST (so custom walls win on collinear edges)
      floorSpec.built_up_area.custom_walls.forEach((cw, wIdx) => {
        const dx = cw.end.x_ft - cw.start.x_ft
        const dz = cw.end.z_ft - cw.start.z_ft
        const wallLen = Math.hypot(dx, dz)
        if (wallLen < 0.75) return
        const t = Math.max(
          0,
          Math.min(1, ((hoverPt.x - cw.start.x_ft) * dx + (hoverPt.z - cw.start.z_ft) * dz) / (wallLen * wallLen))
        )
        const px = cw.start.x_ft + t * dx
        const pz = cw.start.z_ft + t * dz
        const dist = Math.hypot(hoverPt.x - px, hoverPt.z - pz)
        if (dist > 3) return
        if (!best || dist < best.dist - 0.05) {
          const half = placementTool.width_ft / 2
          const clamped = Math.max(
            Math.min(wallLen / 2, half),
            Math.min(Math.max(wallLen / 2, wallLen - half), t * wallLen)
          )
          const offsetFt = roundQuarter(clamped)
          const cx = cw.start.x_ft + (dx / wallLen) * offsetFt
          const cz = cw.start.z_ft + (dz / wallLen) * offsetFt
          const angleDeg = (Math.atan2(dz, dx) * 180) / Math.PI
          best = {
            targetKind: "wall",
            wallIdx: wIdx,
            wallId: cw.id,
            dist,
            offsetFt,
            cx,
            cz,
            angleDeg,
            interiorWarning: placementTool.mode === "door" && cw.kind === "parapet",
            label: `Custom Wall (${roundTenth(wallLen)}')`,
          }
        }
      })

      // 2. Check Space Walls
      floorSpec.built_up_area.spaces.forEach((sp, sIdx) => {
        if (sp.type === "cutout") return
        const x1 = sp.position.x_ft
        const z1 = sp.position.z_ft
        const x2 = x1 + sp.size.width_ft
        const z2 = z1 + sp.size.length_ft
        const candidates: Array<{
          side: Side
          dist: number
          rawOff: number
          wallLen: number
        }> = [
          {
            side: "N",
            dist:
              hoverPt.x >= x1 - 1 && hoverPt.x <= x2 + 1
                ? Math.abs(hoverPt.z - z1)
                : Math.hypot(Math.max(x1 - hoverPt.x, hoverPt.x - x2, 0), hoverPt.z - z1),
            rawOff: hoverPt.x - x1,
            wallLen: sp.size.width_ft,
          },
          {
            side: "S",
            dist:
              hoverPt.x >= x1 - 1 && hoverPt.x <= x2 + 1
                ? Math.abs(hoverPt.z - z2)
                : Math.hypot(Math.max(x1 - hoverPt.x, hoverPt.x - x2, 0), hoverPt.z - z2),
            rawOff: hoverPt.x - x1,
            wallLen: sp.size.width_ft,
          },
          {
            side: "W",
            dist:
              hoverPt.z >= z1 - 1 && hoverPt.z <= z2 + 1
                ? Math.abs(hoverPt.x - x1)
                : Math.hypot(hoverPt.x - x1, Math.max(z1 - hoverPt.z, hoverPt.z - z2, 0)),
            rawOff: hoverPt.z - z1,
            wallLen: sp.size.length_ft,
          },
          {
            side: "E",
            dist:
              hoverPt.z >= z1 - 1 && hoverPt.z <= z2 + 1
                ? Math.abs(hoverPt.x - x2)
                : Math.hypot(hoverPt.x - x2, Math.max(z1 - hoverPt.z, hoverPt.z - z2, 0)),
            rawOff: hoverPt.z - z1,
            wallLen: sp.size.length_ft,
          },
        ]

        for (const c of candidates) {
          if (c.dist > 3) continue
          // Prefer an equally-close custom wall over a space edge
          if (!best || c.dist < best.dist - 0.12) {
            const half = placementTool.width_ft / 2
            const clamped = Math.max(
              Math.min(c.wallLen / 2, half),
              Math.min(Math.max(c.wallLen / 2, c.wallLen - half), c.rawOff)
            )
            const offsetFt = roundQuarter(clamped)
            let cx = x1 + offsetFt
            let cz = z1
            let angleDeg = 0
            let outX = cx
            let outZ = cz - 0.5
            if (c.side === "S") {
              cz = z2
              outZ = cz + 0.5
            } else if (c.side === "W") {
              cx = x1
              cz = z1 + offsetFt
              angleDeg = 90
              outX = cx - 0.5
              outZ = cz
            } else if (c.side === "E") {
              cx = x2
              cz = z1 + offsetFt
              angleDeg = 90
              outX = cx + 0.5
              outZ = cz
            }

            let interiorWarning = false
            if (placementTool.mode === "window") {
              interiorWarning = floorSpec.built_up_area.spaces.some(
                (other) =>
                  other.id !== sp.id &&
                  other.type !== "cutout" &&
                  !OPEN_AIR_ROOM_TYPES.has(other.type) &&
                  outX > other.position.x_ft + 0.05 &&
                  outX < other.position.x_ft + other.size.width_ft - 0.05 &&
                  outZ > other.position.z_ft + 0.05 &&
                  outZ < other.position.z_ft + other.size.length_ft - 0.05
              )
            }

            best = {
              targetKind: "space",
              spaceIdx: sIdx,
              spaceId: sp.id,
              side: c.side,
              dist: c.dist,
              offsetFt,
              cx,
              cz,
              angleDeg,
              interiorWarning,
              label: `${sp.name} (${c.side} wall)`,
            }
          }
        }
      })

      if (!best) {
        return {
          kind: "opening" as const,
          target: null,
          valid: false,
          hud: `Hover near any room wall or custom wall to snap ${placementTool.mode}`,
        }
      }
      const matched = best as OpeningTarget
      return {
        kind: "opening" as const,
        target: matched,
        valid: !matched.interiorWarning,
        hud: matched.interiorWarning
          ? placementTool.mode === "door"
            ? "Warning: Cannot place a door on a low parapet wall!"
            : `Warning: Interior wall (${matched.label}) — windows need outside air!`
          : `${placementTool.mode === "door" ? "Door" : "Window"} ${placementTool.width_ft}' on ${matched.label} · Offset ${formatFeetInches(matched.offsetFt, true)}`,
      }
    }

    if (placementTool.mode === "stair") {
      const w = placementTool.width_ft
      const l = placementTool.length_ft
      const x = Math.max(0, Math.min(pw - w, roundHalf(hoverPt.x - w / 2)))
      const z = Math.max(0, Math.min(pl - l, roundHalf(hoverPt.z - l / 2)))
      return {
        kind: "stair" as const,
        x,
        z,
        w,
        l,
        valid: true,
        hud: `Stair ${formatDimensions(w, l)} @ (${x}', ${z}') · Click to place`,
      }
    }

    if (placementTool.mode === "column") {
      const sx = snapValue(Math.max(0, Math.min(pw, hoverPt.x)), xs, useSnap, 0.5)
      const sz = snapValue(Math.max(0, Math.min(pl, hoverPt.z)), zs, useSnap, 0.5)
      const x = roundQuarter(sx.value)
      const z = roundQuarter(sz.value)
      return {
        kind: "column" as const,
        x,
        z,
        wFt: placementTool.width_in / 12,
        dFt: placementTool.depth_in / 12,
        gx: sx.snappedTo,
        gz: sz.snappedTo,
        valid: true,
        hud: `RCC Column ${placementTool.width_in}"×${placementTool.depth_in}" @ (${x}', ${z}')`,
      }
    }

    if (placementTool.mode === "furniture") {
      const containing = floorSpec.built_up_area.spaces
        .map((sp, idx) => ({ sp, idx }))
        .filter(
          ({ sp }) =>
            sp.type !== "cutout" &&
            hoverPt.x >= sp.position.x_ft &&
            hoverPt.x <= sp.position.x_ft + sp.size.width_ft &&
            hoverPt.z >= sp.position.z_ft &&
            hoverPt.z <= sp.position.z_ft + sp.size.length_ft
        )
        .sort((a, b) => a.sp.size.width_ft * a.sp.size.length_ft - b.sp.size.width_ft * b.sp.size.length_ft)[0]

      if (!containing) {
        return {
          kind: "furniture" as const,
          spaceIdx: -1,
          spaceId: null,
          wx: hoverPt.x,
          wz: hoverPt.z,
          rx: 0,
          rz: 0,
          valid: false,
          hud: "Move cursor inside a room to place furniture (R to rotate)",
        }
      }
      const rx = Math.max(
        0.25,
        Math.min(containing.sp.size.width_ft - 0.25, roundQuarter(hoverPt.x - containing.sp.position.x_ft))
      )
      const rz = Math.max(
        0.25,
        Math.min(containing.sp.size.length_ft - 0.25, roundQuarter(hoverPt.z - containing.sp.position.z_ft))
      )
      return {
        kind: "furniture" as const,
        spaceIdx: containing.idx,
        spaceId: containing.sp.id,
        wx: containing.sp.position.x_ft + rx,
        wz: containing.sp.position.z_ft + rz,
        rx,
        rz,
        valid: true,
        hud: `${FURNITURE_MAP[placementTool.kind]?.label ?? placementTool.kind} in ${containing.sp.name} (${placementTool.rotation_deg}° · R rotates)`,
      }
    }

    return null
  }

  const placementPreview = computePlacementPreview()

  const handlePlacementClick = () => {
    if (!isPlacing || !placementTool || !placementPreview) return

    if (placementTool.mode === "map_room" && placementPreview.kind === "map_room" && placementPreview.zone) {
      mapZoneAsRoom(placementPreview.zone, {
        name: placementTool.name,
        type: placementTool.type,
        floor_material: placementTool.floor_material,
        ceiling_height_ft: placementTool.ceiling_height_ft,
      })
      return
    }

    if (placementTool.mode === "room" && placementPreview.kind === "room") {
      const meta = ROOM_TYPE_MAP[placementTool.type]
      const baseName = placementTool.name.trim() || meta?.label || "Room"
      const existingNames = new Set(floorSpec.built_up_area.spaces.map((s) => s.name.toLowerCase()))
      let finalName = baseName
      let suffix = 2
      while (existingNames.has(finalName.toLowerCase())) {
        finalName = `${baseName} ${suffix++}`
      }
      const newSpace: SpaceSpec = {
        id: makePlacementId(placementTool.type),
        name: finalName,
        type: placementTool.type,
        position: { x_ft: placementPreview.x, z_ft: placementPreview.z },
        size: { width_ft: placementTool.width_ft, length_ft: placementTool.length_ft },
        area_sqft: Math.round(placementTool.width_ft * placementTool.length_ft * 100) / 100,
        ceiling_height_ft: placementTool.ceiling_height_ft ?? floorSpec.default_wall_height_ft,
        floor_material: placementTool.floor_material,
        include_in_carpet: meta?.defaultIncludeInCarpet ?? placementTool.type !== "cutout",
        show_label: true,
        doors: [],
        windows: [],
        furniture: [],
      }
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          spaces: [...f.built_up_area.spaces, newSpace],
        },
      }))
      selectElement({ kind: "room", floorId: floorSpec.id, spaceId: newSpace.id })
      return
    }

    if (placementTool.mode === "wall" && placementPreview.kind === "wall") {
      if (!activeWallStart) {
        setWallStartState({ key: wallStartKey, pt: placementPreview.end })
        return
      }
      if (placementPreview.len < 0.5) return
      const newWall: CustomWallSpec = {
        id: makePlacementId("cw"),
        start: { x_ft: activeWallStart.x, z_ft: activeWallStart.z },
        end: { x_ft: placementPreview.end.x, z_ft: placementPreview.end.z },
        height_ft: placementTool.height_ft,
        thickness_in: placementTool.thickness_in,
        kind: placementTool.kind,
        doors: [],
        windows: [],
      }
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          custom_walls: [...f.built_up_area.custom_walls, newWall],
        },
      }))
      // Continuous chaining unless closed onto an existing wall point or single-wall mode
      if (placementTool.continuous && !placementPreview.snappedExisting) {
        setWallStartState({ key: wallStartKey, pt: placementPreview.end })
      } else {
        setWallStartState(null)
        if (!placementTool.continuous) {
          selectElement({ kind: "wall", floorId: floorSpec.id, wallId: newWall.id })
        }
      }
      return
    }

    if (
      (placementTool.mode === "door" || placementTool.mode === "window") &&
      placementPreview.kind === "opening" &&
      placementPreview.target
    ) {
      const t = placementPreview.target
      if (t.targetKind === "wall") {
        if (placementTool.mode === "door") {
          const newDoor: WallDoorSpec = {
            id: makePlacementId("cwd"),
            offset_ft: t.offsetFt,
            width_ft: placementTool.width_ft,
            height_ft: placementTool.height_ft,
            kind: placementTool.kind,
            swing: "in",
          }
          emitFloorUpdate((f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              custom_walls: f.built_up_area.custom_walls.map((cw, i) =>
                i === t.wallIdx ? clampWallOpenings({ ...cw, doors: [...cw.doors, newDoor] }) : cw
              ),
            },
          }))
          selectElement({
            kind: "door",
            floorId: floorSpec.id,
            doorId: newDoor.id,
            ownerKind: "wall",
            wallId: t.wallId,
          })
        } else {
          const newWin: WallWindowSpec = {
            id: makePlacementId("cww"),
            offset_ft: t.offsetFt,
            width_ft: placementTool.width_ft,
            height_ft: placementTool.height_ft,
            sill_height_ft: placementTool.sill_height_ft,
            kind: placementTool.kind,
          }
          emitFloorUpdate((f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              custom_walls: f.built_up_area.custom_walls.map((cw, i) =>
                i === t.wallIdx ? clampWallOpenings({ ...cw, windows: [...cw.windows, newWin] }) : cw
              ),
            },
          }))
          selectElement({
            kind: "window",
            floorId: floorSpec.id,
            windowId: newWin.id,
            ownerKind: "wall",
            wallId: t.wallId,
          })
        }
        return
      }

      if (placementTool.mode === "door") {
        const newDoor: DoorSpec = {
          id: makePlacementId("door"),
          wall: t.side,
          offset_ft: t.offsetFt,
          width_ft: placementTool.width_ft,
          height_ft: placementTool.height_ft,
          kind: placementTool.kind,
          swing: "in",
        }
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((sp, i) =>
              i === t.spaceIdx ? { ...sp, doors: [...sp.doors, newDoor] } : sp
            ),
          },
        }))
        selectElement({
          kind: "door",
          floorId: floorSpec.id,
          doorId: newDoor.id,
          ownerKind: "space",
          spaceId: t.spaceId,
        })
      } else {
        const newWin: WindowSpec = {
          id: makePlacementId("win"),
          wall: t.side,
          offset_ft: t.offsetFt,
          width_ft: placementTool.width_ft,
          height_ft: placementTool.height_ft,
          sill_height_ft: placementTool.sill_height_ft,
          kind: placementTool.kind,
        }
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((sp, i) =>
              i === t.spaceIdx ? { ...sp, windows: [...sp.windows, newWin] } : sp
            ),
          },
        }))
        selectElement({
          kind: "window",
          floorId: floorSpec.id,
          windowId: newWin.id,
          ownerKind: "space",
          spaceId: t.spaceId,
        })
      }
      return
    }

    if (placementTool.mode === "stair" && placementPreview.kind === "stair") {
      const newStair: StairSpec = {
        id: makePlacementId("stair"),
        position: { x_ft: placementPreview.x, z_ft: placementPreview.z },
        size: { width_ft: placementTool.width_ft, length_ft: placementTool.length_ft },
        direction: placementTool.direction,
        style: placementTool.style,
        steps: placementTool.steps,
      }
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          stairs: [...f.built_up_area.stairs, newStair],
        },
      }))
      selectElement({ kind: "stair", floorId: floorSpec.id, stairId: newStair.id })
      return
    }

    if (placementTool.mode === "column" && placementPreview.kind === "column") {
      const newCol: ColumnSpec = {
        id: makePlacementId("col"),
        position: { x_ft: placementPreview.x, z_ft: placementPreview.z },
        width_in: placementTool.width_in,
        depth_in: placementTool.depth_in,
      }
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          columns: [...f.built_up_area.columns, newCol],
        },
      }))
      selectElement({ kind: "column", floorId: floorSpec.id, columnId: newCol.id })
      return
    }

    if (
      placementTool.mode === "furniture" &&
      placementPreview.kind === "furniture" &&
      placementPreview.spaceIdx >= 0 &&
      placementPreview.spaceId
    ) {
      const targetIdx = placementPreview.spaceIdx
      const targetSpaceId = placementPreview.spaceId
      const defaultMount = FURNITURE_MAP[placementTool.kind]?.defaultMountHeightFt ?? 0
      const resolvedMount = placementTool.mount_height_ft ?? defaultMount
      const newFurn: SpaceFurniture = {
        id: makePlacementId("furn"),
        kind: placementTool.kind,
        x_ft: placementPreview.rx,
        z_ft: placementPreview.rz,
        width_ft: placementTool.width_ft,
        depth_ft: placementTool.depth_ft,
        height_ft: placementTool.height_ft,
        ...(resolvedMount > 0 ? { mount_height_ft: resolvedMount } : {}),
        rotation_deg: placementTool.rotation_deg,
      }
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          spaces: f.built_up_area.spaces.map((sp, i) =>
            i === targetIdx ? { ...sp, furniture: [...sp.furniture, newFurn] } : sp
          ),
        },
      }))
      selectElement({
        kind: "furniture",
        floorId: floorSpec.id,
        spaceId: targetSpaceId,
        furnitureId: newFurn.id,
      })
    }
  }

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag) {
      if (isPlacing) {
        const pt = clientToPlot(e.clientX, e.clientY)
        if (pt) setHoverPt({ x: pt.x, z: pt.z, altKey: e.altKey })
      }
      return
    }

    if (drag.mode === "pan") {
      const dxPx = e.clientX - drag.startClientX
      const dyPx = e.clientY - drag.startClientY
      if (!drag.moved && Math.hypot(dxPx, dyPx) < 3) return
      drag.moved = true
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const scale = Math.max(drag.startVb.w / rect.width, drag.startVb.h / rect.height)
      setVb({
        ...drag.startVb,
        x: drag.startVb.x - dxPx * scale,
        y: drag.startVb.y - dyPx * scale,
      })
      return
    }

    const pt = clientToPlot(e.clientX, e.clientY)
    if (!pt) return
    const useSnap = snapEnabled && !e.altKey

    if (drag.mode === "move-room") {
      const dx = pt.x - drag.startPlotX
      const dz = pt.z - drag.startPlotZ
      if (!drag.moved && Math.hypot(dx, dz) < 0.15) return
      drag.moved = true

      const { xs, zs } = getSnapTargets(drag.spaceId)
      let rawX = Math.max(0, Math.min(pw - drag.widthFt, drag.origX + dx))
      let rawZ = Math.max(0, Math.min(pl - drag.lengthFt, drag.origZ + dz))

      // Try snapping both left & right edges on X
      const leftSnap = snapValue(rawX, xs, useSnap, 0.5)
      const rightSnap = snapValue(rawX + drag.widthFt, xs, useSnap, 0.5)
      let gx: number | null = null
      if (leftSnap.snappedTo !== null && rightSnap.snappedTo !== null) {
        if (Math.abs(rawX - leftSnap.snappedTo) <= Math.abs(rawX + drag.widthFt - rightSnap.snappedTo)) {
          rawX = leftSnap.value
          gx = leftSnap.snappedTo
        } else {
          rawX = rightSnap.value - drag.widthFt
          gx = rightSnap.snappedTo
        }
      } else if (leftSnap.snappedTo !== null) {
        rawX = leftSnap.value
        gx = leftSnap.snappedTo
      } else if (rightSnap.snappedTo !== null) {
        rawX = rightSnap.value - drag.widthFt
        gx = rightSnap.snappedTo
      } else {
        rawX = leftSnap.value
      }

      // Try snapping both top & bottom edges on Z
      const topSnap = snapValue(rawZ, zs, useSnap, 0.5)
      const botSnap = snapValue(rawZ + drag.lengthFt, zs, useSnap, 0.5)
      let gz: number | null = null
      if (topSnap.snappedTo !== null && botSnap.snappedTo !== null) {
        if (Math.abs(rawZ - topSnap.snappedTo) <= Math.abs(rawZ + drag.lengthFt - botSnap.snappedTo)) {
          rawZ = topSnap.value
          gz = topSnap.snappedTo
        } else {
          rawZ = botSnap.value - drag.lengthFt
          gz = botSnap.snappedTo
        }
      } else if (topSnap.snappedTo !== null) {
        rawZ = topSnap.value
        gz = topSnap.snappedTo
      } else if (botSnap.snappedTo !== null) {
        rawZ = botSnap.value - drag.lengthFt
        gz = botSnap.snappedTo
      } else {
        rawZ = topSnap.value
      }

      rawX = Math.max(0, Math.min(pw - drag.widthFt, roundQuarter(rawX)))
      rawZ = Math.max(0, Math.min(pl - drag.lengthFt, roundQuarter(rawZ)))

      setGuides({ x: gx, z: gz })
      setDragHud(`X: ${formatFeetInches(rawX, true)} · Z: ${formatFeetInches(rawZ, true)}`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((s, i) =>
              i === drag.spaceIdx ? { ...s, position: { x_ft: rawX, z_ft: rawZ } } : s
            ),
          },
        }),
        `move-room-${drag.spaceId}`
      )
      return
    }

    if (drag.mode === "resize-room") {
      const dx = pt.x - drag.startPlotX
      const dz = pt.z - drag.startPlotZ
      if (!drag.moved && Math.hypot(dx, dz) < 0.1) return
      drag.moved = true

      const { xs, zs } = getSnapTargets(drag.spaceId)
      const minDim = 2
      let left = drag.origX
      let right = drag.origX + drag.origW
      let top = drag.origZ
      let bottom = drag.origZ + drag.origL
      let gx: number | null = null
      let gz: number | null = null

      if (drag.handle.includes("w")) {
        const s = snapValue(Math.max(0, Math.min(right - minDim, drag.origX + dx)), xs, useSnap, 0.5)
        left = Math.max(0, Math.min(right - minDim, s.value))
        gx = s.snappedTo
      }
      if (drag.handle.includes("e")) {
        const s = snapValue(Math.min(pw, Math.max(left + minDim, drag.origX + drag.origW + dx)), xs, useSnap, 0.5)
        right = Math.min(pw, Math.max(left + minDim, s.value))
        gx = s.snappedTo
      }
      if (drag.handle.includes("n")) {
        const s = snapValue(Math.max(0, Math.min(bottom - minDim, drag.origZ + dz)), zs, useSnap, 0.5)
        top = Math.max(0, Math.min(bottom - minDim, s.value))
        gz = s.snappedTo
      }
      if (drag.handle.includes("s")) {
        const s = snapValue(Math.min(pl, Math.max(top + minDim, drag.origZ + drag.origL + dz)), zs, useSnap, 0.5)
        bottom = Math.min(pl, Math.max(top + minDim, s.value))
        gz = s.snappedTo
      }

      const nextW = Math.max(minDim, roundQuarter(right - left))
      const nextL = Math.max(minDim, roundQuarter(bottom - top))
      const nextX = roundQuarter(left)
      const nextZ = roundQuarter(top)

      setGuides({ x: gx, z: gz })
      setDragHud(
        `${formatDimensions(nextW, nextL)} · ${formatArea(nextW * nextL, unit)}`
      )

      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((s, i) =>
              i === drag.spaceIdx
                ? updateSpaceGeometrySmart(
                    s,
                    { x_ft: nextX, z_ft: nextZ },
                    { width_ft: nextW, length_ft: nextL }
                  )
                : s
            ),
          },
        }),
        `resize-room-${drag.spaceId}`
      )
      return
    }

    if (drag.mode === "move-wall") {
      const dx = pt.x - drag.startPlotX
      const dz = pt.z - drag.startPlotZ
      if (!drag.moved && Math.hypot(dx, dz) < 0.12) return
      drag.moved = true

      const step = useSnap ? 0.5 : 0.25
      let sdx = Math.round(dx / step) * step
      let sdz = Math.round(dz / step) * step

      // Clamp so both endpoints remain inside the plot
      const minX = Math.min(drag.origStartX, drag.origEndX)
      const maxX = Math.max(drag.origStartX, drag.origEndX)
      const minZ = Math.min(drag.origStartZ, drag.origEndZ)
      const maxZ = Math.max(drag.origStartZ, drag.origEndZ)
      sdx = Math.max(-minX, Math.min(pw - maxX, sdx))
      sdz = Math.max(-minZ, Math.min(pl - maxZ, sdz))

      const nsx = roundQuarter(drag.origStartX + sdx)
      const nsz = roundQuarter(drag.origStartZ + sdz)
      const nex = roundQuarter(drag.origEndX + sdx)
      const nez = roundQuarter(drag.origEndZ + sdz)
      const len = Math.hypot(nex - nsx, nez - nsz)

      setDragHud(`Wall ${formatFeetInches(len, true)} · (${nsx}', ${nsz}') → (${nex}', ${nez}')`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            custom_walls: f.built_up_area.custom_walls.map((w, i) =>
              i === drag.wallIdx
                ? { ...w, start: { x_ft: nsx, z_ft: nsz }, end: { x_ft: nex, z_ft: nez } }
                : w
            ),
          },
        }),
        `move-wall-${drag.wallId}`
      )
      return
    }

    if (drag.mode === "drag-wall-endpoint") {
      const cw = floorSpec.built_up_area.custom_walls[drag.wallIdx]
      if (!cw) return
      drag.moved = true
      const anchor = drag.endKey === "start" ? cw.end : cw.start
      const snapped = snapPointToWalls(pt.x, pt.z, useSnap, cw.id)
      let nx = snapped.x
      let nz = snapped.z
      if (useSnap && !snapped.snappedExisting) {
        const adx = Math.abs(nx - anchor.x_ft)
        const adz = Math.abs(nz - anchor.z_ft)
        if (adx < adz * 0.25) nx = anchor.x_ft
        else if (adz < adx * 0.25) nz = anchor.z_ft
      }
      const nextLen = Math.hypot(nx - anchor.x_ft, nz - anchor.z_ft)
      if (nextLen < 0.5) return

      setDragHud(`Wall ${formatFeetInches(nextLen, true)} · H: ${cw.height_ft}' · ${cw.thickness_in}"`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            custom_walls: f.built_up_area.custom_walls.map((w, i) =>
              i === drag.wallIdx
                ? clampWallOpenings({
                    ...w,
                    [drag.endKey]: { x_ft: nx, z_ft: nz },
                  })
                : w
            ),
          },
        }),
        `drag-wall-ep-${drag.wallId}-${drag.endKey}`
      )
      return
    }

    if (drag.mode === "drag-opening") {
      if (drag.ownerKind === "wall") {
        const cw = floorSpec.built_up_area.custom_walls[drag.wallIdx]
        if (!cw) return
        const item =
          drag.openingType === "door" ? cw.doors[drag.itemIdx] : cw.windows[drag.itemIdx]
        if (!item) return
        drag.moved = true

        const dx = cw.end.x_ft - cw.start.x_ft
        const dz = cw.end.z_ft - cw.start.z_ft
        const wallLen = Math.hypot(dx, dz)
        if (wallLen < 0.5) return
        const t = Math.max(
          0,
          Math.min(1, ((pt.x - cw.start.x_ft) * dx + (pt.z - cw.start.z_ft) * dz) / (wallLen * wallLen))
        )
        const half = item.width_ft / 2
        const clampedOff = Math.max(
          Math.min(wallLen / 2, half),
          Math.min(Math.max(wallLen / 2, wallLen - half), t * wallLen)
        )
        const snappedOff = roundQuarter(clampedOff)

        setDragHud(`Custom Wall · Offset ${formatFeetInches(snappedOff, true)}`)
        emitFloorUpdate(
          (f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              custom_walls: f.built_up_area.custom_walls.map((w, i) => {
                if (i !== drag.wallIdx) return w
                if (drag.openingType === "door") {
                  return {
                    ...w,
                    doors: w.doors.map((d, idx) =>
                      idx === drag.itemIdx ? { ...d, offset_ft: snappedOff } : d
                    ),
                  }
                }
                return {
                  ...w,
                  windows: w.windows.map((win, idx) =>
                    idx === drag.itemIdx ? { ...win, offset_ft: snappedOff } : win
                  ),
                }
              }),
            },
          }),
          `drag-opening-${drag.openingId}`
        )
        return
      }

      const sp = floorSpec.built_up_area.spaces[drag.spaceIdx]
      if (!sp) return
      drag.moved = true

      // Find closest wall side of parent space
      const dN = Math.abs(pt.z - sp.position.z_ft)
      const dS = Math.abs(pt.z - (sp.position.z_ft + sp.size.length_ft))
      const dW = Math.abs(pt.x - sp.position.x_ft)
      const dE = Math.abs(pt.x - (sp.position.x_ft + sp.size.width_ft))
      const candidates: Array<{ side: Side; dist: number; rawOff: number }> = [
        { side: "N", dist: dN, rawOff: pt.x - sp.position.x_ft },
        { side: "S", dist: dS, rawOff: pt.x - sp.position.x_ft },
        { side: "W", dist: dW, rawOff: pt.z - sp.position.z_ft },
        { side: "E", dist: dE, rawOff: pt.z - sp.position.z_ft },
      ]
      candidates.sort((a, b) => a.dist - b.dist)
      const best = candidates[0]
      const wallLen = getWallLength(sp.size, best.side)

      const item =
        drag.openingType === "door"
          ? sp.doors[drag.itemIdx]
          : sp.windows[drag.itemIdx]
      if (!item) return

      const half = item.width_ft / 2
      const clampedOff = Math.max(
        Math.min(wallLen / 2, half),
        Math.min(Math.max(wallLen / 2, wallLen - half), best.rawOff)
      )
      const snappedOff = roundQuarter(clampedOff)

      setDragHud(`${best.side} Wall · Offset ${formatFeetInches(snappedOff, true)}`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((s, i) => {
              if (i !== drag.spaceIdx) return s
              if (drag.openingType === "door") {
                return {
                  ...s,
                  doors: s.doors.map((d, idx) =>
                    idx === drag.itemIdx ? { ...d, wall: best.side, offset_ft: snappedOff } : d
                  ),
                }
              }
              return {
                ...s,
                windows: s.windows.map((w, idx) =>
                  idx === drag.itemIdx ? { ...w, wall: best.side, offset_ft: snappedOff } : w
                ),
              }
            }),
          },
        }),
        `drag-opening-${drag.openingId}`
      )
      return
    }

    if (drag.mode === "drag-furniture") {
      const sp = floorSpec.built_up_area.spaces[drag.spaceIdx]
      if (!sp) return
      const dx = pt.x - drag.startPlotX
      const dz = pt.z - drag.startPlotZ
      if (!drag.moved && Math.hypot(dx, dz) < 0.1) return
      drag.moved = true

      const nx = Math.max(0.25, Math.min(sp.size.width_ft - 0.25, roundQuarter(drag.origX + dx)))
      const nz = Math.max(0.25, Math.min(sp.size.length_ft - 0.25, roundQuarter(drag.origZ + dz)))
      setDragHud(`Furniture · X: ${formatFeetInches(nx, true)}, Z: ${formatFeetInches(nz, true)}`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((s, i) =>
              i === drag.spaceIdx
                ? {
                    ...s,
                    furniture: s.furniture.map((fn, idx) =>
                      idx === drag.furnIdx ? { ...fn, x_ft: nx, z_ft: nz } : fn
                    ),
                  }
                : s
            ),
          },
        }),
        `drag-furn-${drag.furnId}`
      )
      return
    }

    if (drag.mode === "drag-stair") {
      const st = floorSpec.built_up_area.stairs[drag.stairIdx]
      if (!st) return
      const dx = pt.x - drag.startPlotX
      const dz = pt.z - drag.startPlotZ
      if (!drag.moved && Math.hypot(dx, dz) < 0.12) return
      drag.moved = true
      const nx = Math.max(0, Math.min(pw - st.size.width_ft, roundHalf(drag.origX + dx)))
      const nz = Math.max(0, Math.min(pl - st.size.length_ft, roundHalf(drag.origZ + dz)))
      setDragHud(`Stair · X: ${formatFeetInches(nx, true)}, Z: ${formatFeetInches(nz, true)}`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            stairs: f.built_up_area.stairs.map((item, idx) =>
              idx === drag.stairIdx ? { ...item, position: { x_ft: nx, z_ft: nz } } : item
            ),
          },
        }),
        `drag-stair-${drag.stairId}`
      )
      return
    }

    if (drag.mode === "drag-column") {
      const dx = pt.x - drag.startPlotX
      const dz = pt.z - drag.startPlotZ
      if (!drag.moved && Math.hypot(dx, dz) < 0.12) return
      drag.moved = true
      const nx = Math.max(0, Math.min(pw, roundHalf(drag.origX + dx)))
      const nz = Math.max(0, Math.min(pl, roundHalf(drag.origZ + dz)))
      setDragHud(`Column · X: ${formatFeetInches(nx, true)}, Z: ${formatFeetInches(nz, true)}`)
      emitFloorUpdate(
        (f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            columns: f.built_up_area.columns.map((item, idx) =>
              idx === drag.colIdx ? { ...item, position: { x_ft: nx, z_ft: nz } } : item
            ),
          },
        }),
        `drag-col-${drag.colId}`
      )
    }
  }

  const endDrag = () => {
    const prev = dragRef.current
    dragRef.current = null
    setGuides({ x: null, z: null })
    setDragHud(null)
    if (prev && prev.mode === "pan" && !prev.moved && editable && !isPlacing) {
      setQuickMapZone(null)
      selectElement(null)
    }
  }

  const deleteSelectedOpening = () => {
    if (!activeSelectedOpeningInfo) return
    const { owner } = activeSelectedOpeningInfo
    if (owner.ownerKind === "wall") {
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          custom_walls: f.built_up_area.custom_walls.map((w, wi) =>
            wi === owner.wallIdx
              ? owner.openingType === "door"
                ? { ...w, doors: w.doors.filter((_, i) => i !== owner.itemIdx) }
                : { ...w, windows: w.windows.filter((_, i) => i !== owner.itemIdx) }
              : w
          ),
        },
      }))
      selectElement({ kind: "wall", floorId: floorSpec.id, wallId: owner.wallId })
    } else {
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          spaces: f.built_up_area.spaces.map((sp, si) =>
            si === owner.spaceIdx
              ? owner.openingType === "door"
                ? { ...sp, doors: sp.doors.filter((_, i) => i !== owner.itemIdx) }
                : { ...sp, windows: sp.windows.filter((_, i) => i !== owner.itemIdx) }
              : sp
          ),
        },
      }))
      selectElement({ kind: "room", floorId: floorSpec.id, spaceId: owner.spaceId })
    }
  }

  const centerSelectedOpening = () => {
    if (!activeSelectedOpeningInfo) return
    const { owner, wallLen } = activeSelectedOpeningInfo
    const mid = roundQuarter(wallLen / 2)
    if (owner.ownerKind === "wall") {
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          custom_walls: f.built_up_area.custom_walls.map((w, wi) =>
            wi === owner.wallIdx
              ? owner.openingType === "door"
                ? { ...w, doors: w.doors.map((d, i) => (i === owner.itemIdx ? { ...d, offset_ft: mid } : d)) }
                : { ...w, windows: w.windows.map((win, i) => (i === owner.itemIdx ? { ...win, offset_ft: mid } : win)) }
              : w
          ),
        },
      }))
    } else {
      emitFloorUpdate((f) => ({
        ...f,
        built_up_area: {
          ...f.built_up_area,
          spaces: f.built_up_area.spaces.map((sp, si) =>
            si === owner.spaceIdx
              ? owner.openingType === "door"
                ? { ...sp, doors: sp.doors.map((d, i) => (i === owner.itemIdx ? { ...d, offset_ft: mid } : d)) }
                : { ...sp, windows: sp.windows.map((win, i) => (i === owner.itemIdx ? { ...win, offset_ft: mid } : win)) }
              : sp
          ),
        },
      }))
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!editable || !onPlanChange) return
    if (
      e.target instanceof HTMLElement &&
      (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")
    ) {
      return
    }
    if (e.key === "Escape") {
      if (quickMapZone) {
        setQuickMapZone(null)
        return
      }
      if (activeWallStart) {
        setWallStartState(null)
        return
      }
      if (isPlacing) {
        onUpdatePlacementTool?.({ mode: "select" })
        return
      }
      selectElement(null)
      return
    }

    if (e.key.toLowerCase() === "v" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (activeWallStart) setWallStartState(null)
      if (isPlacing) {
        e.preventDefault()
        onUpdatePlacementTool?.({ mode: "select" })
      }
      return
    }

    if (isPlacing && placementTool?.mode === "furniture" && e.key.toLowerCase() === "r") {
      e.preventDefault()
      onUpdatePlacementTool?.({
        ...placementTool,
        rotation_deg: (placementTool.rotation_deg + 90) % 360,
      })
      return
    }

    // Selected Opening (Door or Window)
    if (activeSelectedOpeningInfo && (e.key === "Delete" || e.key === "Backspace")) {
      e.preventDefault()
      deleteSelectedOpening()
      return
    }

    // Selected Custom Wall
    if (activeSelectedWall && activeSelectedWallIdx >= 0) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault()
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            custom_walls: f.built_up_area.custom_walls.filter((_, i) => i !== activeSelectedWallIdx),
          },
        }))
        selectElement(null)
        return
      }
      const step = e.shiftKey ? 1 : 0.5
      let dx = 0
      let dz = 0
      if (e.key === "ArrowLeft") dx = -step
      else if (e.key === "ArrowRight") dx = step
      else if (e.key === "ArrowUp") dz = -step
      else if (e.key === "ArrowDown") dz = step
      if (dx !== 0 || dz !== 0) {
        e.preventDefault()
        emitFloorUpdate(
          (f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              custom_walls: f.built_up_area.custom_walls.map((w, i) =>
                i === activeSelectedWallIdx
                  ? {
                      ...w,
                      start: {
                        x_ft: Math.max(0, Math.min(pw, roundQuarter(w.start.x_ft + dx))),
                        z_ft: Math.max(0, Math.min(pl, roundQuarter(w.start.z_ft + dz))),
                      },
                      end: {
                        x_ft: Math.max(0, Math.min(pw, roundQuarter(w.end.x_ft + dx))),
                        z_ft: Math.max(0, Math.min(pl, roundQuarter(w.end.z_ft + dz))),
                      },
                    }
                  : w
              ),
            },
          }),
          `nudge-wall-${activeSelectedWall.id}`
        )
        return
      }
    }

    // Selected Stair
    if (activeSelectedStair && activeSelectedStairIdx >= 0) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault()
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            stairs: f.built_up_area.stairs.filter((_, i) => i !== activeSelectedStairIdx),
          },
        }))
        selectElement(null)
        return
      }
      const step = e.shiftKey ? 1 : 0.5
      let dx = 0
      let dz = 0
      if (e.key === "ArrowLeft") dx = -step
      else if (e.key === "ArrowRight") dx = step
      else if (e.key === "ArrowUp") dz = -step
      else if (e.key === "ArrowDown") dz = step
      if (dx !== 0 || dz !== 0) {
        e.preventDefault()
        emitFloorUpdate(
          (f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              stairs: f.built_up_area.stairs.map((st, i) =>
                i === activeSelectedStairIdx
                  ? {
                      ...st,
                      position: {
                        x_ft: Math.max(0, Math.min(pw - st.size.width_ft, roundHalf(st.position.x_ft + dx))),
                        z_ft: Math.max(0, Math.min(pl - st.size.length_ft, roundHalf(st.position.z_ft + dz))),
                      },
                    }
                  : st
              ),
            },
          }),
          `nudge-stair-${activeSelectedStair.id}`
        )
        return
      }
    }

    // Selected Column
    if (activeSelectedCol && activeSelectedColIdx >= 0) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault()
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            columns: f.built_up_area.columns.filter((_, i) => i !== activeSelectedColIdx),
          },
        }))
        selectElement(null)
        return
      }
      const step = e.shiftKey ? 1 : 0.5
      let dx = 0
      let dz = 0
      if (e.key === "ArrowLeft") dx = -step
      else if (e.key === "ArrowRight") dx = step
      else if (e.key === "ArrowUp") dz = -step
      else if (e.key === "ArrowDown") dz = step
      if (dx !== 0 || dz !== 0) {
        e.preventDefault()
        emitFloorUpdate(
          (f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              columns: f.built_up_area.columns.map((c, i) =>
                i === activeSelectedColIdx
                  ? {
                      ...c,
                      position: {
                        x_ft: Math.max(0, Math.min(pw, roundHalf(c.position.x_ft + dx))),
                        z_ft: Math.max(0, Math.min(pl, roundHalf(c.position.z_ft + dz))),
                      },
                    }
                  : c
              ),
            },
          }),
          `nudge-col-${activeSelectedCol.id}`
        )
        return
      }
    }

    // Selected Furniture
    if (activeSelectedFurnInfo) {
      const { spaceIdx, space, furnIdx, furn } = activeSelectedFurnInfo
      if (e.key.toLowerCase() === "r") {
        e.preventDefault()
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((s, i) =>
              i === spaceIdx
                ? {
                    ...s,
                    furniture: s.furniture.map((fn, idx) =>
                      idx === furnIdx ? { ...fn, rotation_deg: (fn.rotation_deg + 90) % 360 } : fn
                    ),
                  }
                : s
            ),
          },
        }))
        return
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault()
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.map((s, i) =>
              i === spaceIdx
                ? { ...s, furniture: s.furniture.filter((_, idx) => idx !== furnIdx) }
                : s
            ),
          },
        }))
        selectElement({ kind: "room", floorId: floorSpec.id, spaceId: space.id })
        return
      }
      const step = e.shiftKey ? 0.5 : 0.25
      let dx = 0
      let dz = 0
      if (e.key === "ArrowLeft") dx = -step
      else if (e.key === "ArrowRight") dx = step
      else if (e.key === "ArrowUp") dz = -step
      else if (e.key === "ArrowDown") dz = step
      if (dx !== 0 || dz !== 0) {
        e.preventDefault()
        emitFloorUpdate(
          (f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              spaces: f.built_up_area.spaces.map((s, i) =>
                i === spaceIdx
                  ? {
                      ...s,
                      furniture: s.furniture.map((fn, idx) =>
                        idx === furnIdx
                          ? {
                              ...fn,
                              x_ft: Math.max(0.25, Math.min(s.size.width_ft - 0.25, roundQuarter(fn.x_ft + dx))),
                              z_ft: Math.max(0.25, Math.min(s.size.length_ft - 0.25, roundQuarter(fn.z_ft + dz))),
                            }
                          : fn
                      ),
                    }
                  : s
              ),
            },
          }),
          `nudge-furn-${furn.id}`
        )
        return
      }
    }

    // Selected Room
    if (activeSelectedRoom && activeSelectedRoomIdx >= 0) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault()
        emitFloorUpdate((f) => ({
          ...f,
          built_up_area: {
            ...f.built_up_area,
            spaces: f.built_up_area.spaces.filter((_, i) => i !== activeSelectedRoomIdx),
          },
        }))
        selectElement(null)
        return
      }
      const step = e.shiftKey ? 1 : 0.5
      let dx = 0
      let dz = 0
      if (e.key === "ArrowLeft") dx = -step
      else if (e.key === "ArrowRight") dx = step
      else if (e.key === "ArrowUp") dz = -step
      else if (e.key === "ArrowDown") dz = step
      if (dx !== 0 || dz !== 0) {
        e.preventDefault()
        emitFloorUpdate(
          (f) => ({
            ...f,
            built_up_area: {
              ...f.built_up_area,
              spaces: f.built_up_area.spaces.map((s, i) =>
                i === activeSelectedRoomIdx
                  ? {
                      ...s,
                      position: {
                        x_ft: Math.max(0, Math.min(pw - s.size.width_ft, roundHalf(s.position.x_ft + dx))),
                        z_ft: Math.max(0, Math.min(pl - s.size.length_ft, roundHalf(s.position.z_ft + dz))),
                      },
                    }
                  : s
              ),
            },
          }),
          `nudge-room-${activeSelectedRoom.id}`
        )
      }
    }
  }

  const rLen = Math.max(1, road.length_ft)
  const roadRect = () => {
    if (road.side === "E") return { x: pw + 0.5, y: (pl - rLen) / 2, w: roadVisualW, h: rLen, tx: pw + 0.5 + roadVisualW / 2, ty: pl / 2, rot: 90 }
    if (road.side === "W") return { x: -roadVisualW - 0.5, y: (pl - rLen) / 2, w: roadVisualW, h: rLen, tx: -roadVisualW / 2 - 0.5, ty: pl / 2, rot: -90 }
    if (road.side === "N") return { x: (pw - rLen) / 2, y: -roadVisualW - 0.5, w: rLen, h: roadVisualW, tx: pw / 2, ty: -roadVisualW / 2 - 0.5, rot: 0 }
    return { x: (pw - rLen) / 2, y: pl + 0.5, w: rLen, h: roadVisualW, tx: pw / 2, ty: pl + 0.5 + roadVisualW / 2, rot: 0 }
  }
  const rr = roadRect()

  const envLeft = road.side === "W" ? sb.front : sb.left
  const envTop = road.side === "N" ? sb.front : sb.back
  const envRight = pw - (road.side === "E" ? sb.front : sb.right)
  const envBottom = pl - (road.side === "S" ? sb.front : sb.back)

  const handleCoords = (sp: SpaceSpec): Array<{ id: ResizeHandle; x: number; y: number; cursor: string }> => {
    const x1 = sp.position.x_ft
    const y1 = sp.position.z_ft
    const x2 = x1 + sp.size.width_ft
    const y2 = y1 + sp.size.length_ft
    const mx = (x1 + x2) / 2
    const my = (y1 + y2) / 2
    return [
      { id: "nw", x: x1, y: y1, cursor: "nwse-resize" },
      { id: "n", x: mx, y: y1, cursor: "ns-resize" },
      { id: "ne", x: x2, y: y1, cursor: "nesw-resize" },
      { id: "e", x: x2, y: my, cursor: "ew-resize" },
      { id: "se", x: x2, y: y2, cursor: "nwse-resize" },
      { id: "s", x: mx, y: y2, cursor: "ns-resize" },
      { id: "sw", x: x1, y: y2, cursor: "nesw-resize" },
      { id: "w", x: x1, y: my, cursor: "ew-resize" },
    ]
  }

  const hasAnySelection = Boolean(
    activeSelectedWall ||
      activeSelectedOpeningInfo ||
      activeSelectedFurnInfo ||
      activeSelectedStair ||
      activeSelectedCol ||
      activeSelectedRoom
  )

  return (
    <div
      ref={containerRef}
      tabIndex={editable ? 0 : undefined}
      onKeyDown={handleKeyDown}
      className={
        className ??
        "relative h-full w-full overflow-hidden bg-slate-50 outline-none dark:bg-slate-950"
      }
    >
      {/* Floating Quick Room Mapper Card when clicking an enclosed wall zone */}
      {editable && quickMapZone ? (
        <div
          className="absolute top-3 left-1/2 z-30 flex w-[min(92%,26rem)] -translate-x-1/2 flex-col gap-2.5 rounded-xl border bg-background/98 p-3 text-xs shadow-xl backdrop-blur-md"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <PaintBucketIcon className="size-3.5 text-emerald-600" />
              <span className="font-semibold">Map Enclosed Area as Room</span>
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                {formatDimensions(quickMapZone.width_ft, quickMapZone.length_ft)} ·{" "}
                {formatArea(quickMapZone.area_sqft, unit)}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon-xs"
              onClick={() => setQuickMapZone(null)}
              aria-label="Close room mapper"
            >
              <XIcon />
            </Button>
          </div>

          <div className="flex flex-wrap gap-1">
            {QUICK_MAP_ROOM_PRESETS.map((preset) => {
              const meta = ROOM_TYPE_MAP[preset.type]
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    mapZoneAsRoom(quickMapZone, {
                      name: preset.label,
                      type: preset.type,
                      floor_material: preset.material ?? meta.defaultMaterial,
                    })
                  }
                  className="flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-[11px] font-medium transition-colors hover:border-primary hover:bg-primary/10"
                >
                  <span
                    className="size-2 rounded-full border"
                    style={{ backgroundColor: meta.fill2d, borderColor: meta.stroke2d }}
                  />
                  {preset.label}
                </button>
              )
            })}
          </div>

          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault()
              const trimmed = quickMapCustomName.trim()
              if (!trimmed) return
              mapZoneAsRoom(quickMapZone, {
                name: trimmed,
                type: "custom",
              })
            }}
          >
            <Input
              className="h-7 flex-1 text-xs"
              placeholder="Or type custom name (e.g. Mini Hall, Lounge)..."
              value={quickMapCustomName}
              onChange={(e) => setQuickMapCustomName(e.target.value)}
            />
            <Button type="submit" size="xs" disabled={!quickMapCustomName.trim()}>
              Map Room
            </Button>
          </form>
        </div>
      ) : null}

      {/* Floating Quick-Action Pill when inspecting any material on 2D */}
      {editable && !isPlacing && !quickMapZone && hasAnySelection ? (
        <div className="absolute top-2.5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-lg border bg-background/95 px-2 py-1 text-xs shadow-md backdrop-blur-sm">
          {activeSelectedWall && activeSelectedWallIdx >= 0 ? (
            (() => {
              const wLen = Math.hypot(
                activeSelectedWall.end.x_ft - activeSelectedWall.start.x_ft,
                activeSelectedWall.end.z_ft - activeSelectedWall.start.z_ft
              )
              return (
                <>
                  <BrickWallIcon className="size-3.5 text-primary" />
                  <span className="font-semibold">Wall</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {formatFeetInches(wLen, true)} · {activeSelectedWall.height_ft}&apos;H · {activeSelectedWall.thickness_in}&quot;
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    title="Add door to this wall"
                    onClick={() => {
                      const def = getDefaultDoorProps("door")
                      const newDoor: WallDoorSpec = {
                        id: makePlacementId("cwd"),
                        offset_ft: roundQuarter(wLen / 2),
                        width_ft: Math.min(def.width_ft, Math.max(1, roundQuarter(wLen - 0.5))),
                        height_ft: Math.min(def.height_ft, activeSelectedWall.height_ft),
                        kind: "door",
                        swing: "in",
                      }
                      emitFloorUpdate((f) => ({
                        ...f,
                        built_up_area: {
                          ...f.built_up_area,
                          custom_walls: f.built_up_area.custom_walls.map((cw, i) =>
                            i === activeSelectedWallIdx
                              ? clampWallOpenings({ ...cw, doors: [...cw.doors, newDoor] })
                              : cw
                          ),
                        },
                      }))
                      selectElement({
                        kind: "door",
                        floorId: floorSpec.id,
                        doorId: newDoor.id,
                        ownerKind: "wall",
                        wallId: activeSelectedWall.id,
                      })
                    }}
                  >
                    <DoorOpenIcon data-icon="inline-start" />
                    +Door
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    title="Add window to this wall"
                    onClick={() => {
                      const def = getDefaultWindowProps("window")
                      const newWin: WallWindowSpec = {
                        id: makePlacementId("cww"),
                        offset_ft: roundQuarter(wLen / 2),
                        width_ft: Math.min(def.width_ft, Math.max(1, roundQuarter(wLen - 0.5))),
                        height_ft: Math.min(def.height_ft, Math.max(1, activeSelectedWall.height_ft - 1)),
                        sill_height_ft: Math.min(def.sill_height_ft, Math.max(0, activeSelectedWall.height_ft - def.height_ft)),
                        kind: "window",
                      }
                      emitFloorUpdate((f) => ({
                        ...f,
                        built_up_area: {
                          ...f.built_up_area,
                          custom_walls: f.built_up_area.custom_walls.map((cw, i) =>
                            i === activeSelectedWallIdx
                              ? clampWallOpenings({ ...cw, windows: [...cw.windows, newWin] })
                              : cw
                          ),
                        },
                      }))
                      selectElement({
                        kind: "window",
                        floorId: floorSpec.id,
                        windowId: newWin.id,
                        ownerKind: "wall",
                        wallId: activeSelectedWall.id,
                      })
                    }}
                  >
                    <GridIcon data-icon="inline-start" />
                    +Win
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    title="Delete wall (Del)"
                    onClick={() => {
                      emitFloorUpdate((f) => ({
                        ...f,
                        built_up_area: {
                          ...f.built_up_area,
                          custom_walls: f.built_up_area.custom_walls.filter((_, i) => i !== activeSelectedWallIdx),
                        },
                      }))
                      selectElement(null)
                    }}
                  >
                    <Trash2Icon className="text-destructive" />
                  </Button>
                  <Button variant="ghost" size="icon-xs" title="Deselect (Esc)" onClick={() => selectElement(null)}>
                    <XIcon />
                  </Button>
                </>
              )
            })()
          ) : activeSelectedOpeningInfo ? (
            <>
              {activeSelectedOpeningInfo.kind === "door" ? (
                <DoorOpenIcon className="size-3.5 text-amber-700" />
              ) : (
                <GridIcon className="size-3.5 text-sky-600" />
              )}
              <span className="font-semibold capitalize">{activeSelectedOpeningInfo.kind}</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {activeSelectedOpeningInfo.item.width_ft}&apos;W × {activeSelectedOpeningInfo.item.height_ft}&apos;H
                {activeSelectedOpeningInfo.kind === "window"
                  ? ` · Sill ${(activeSelectedOpeningInfo.item as WindowSpec).sill_height_ft}'`
                  : ""}
              </span>
              <Button variant="ghost" size="icon-xs" title="Center along wall" onClick={centerSelectedOpening}>
                <CrosshairIcon />
              </Button>
              <Button variant="ghost" size="icon-xs" title="Delete opening (Del)" onClick={deleteSelectedOpening}>
                <Trash2Icon className="text-destructive" />
              </Button>
              <Button variant="ghost" size="icon-xs" title="Deselect (Esc)" onClick={() => selectElement(null)}>
                <XIcon />
              </Button>
            </>
          ) : activeSelectedFurnInfo ? (
            <>
              <span className="max-w-36 truncate font-medium">
                {activeSelectedFurnInfo.furn.label ||
                  FURNITURE_MAP[activeSelectedFurnInfo.furn.kind]?.label ||
                  activeSelectedFurnInfo.furn.kind}
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {activeSelectedFurnInfo.furn.rotation_deg}°
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Rotate 90° (R)"
                onClick={() => {
                  const { spaceIdx, furnIdx } = activeSelectedFurnInfo
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      spaces: f.built_up_area.spaces.map((s, i) =>
                        i === spaceIdx
                          ? {
                              ...s,
                              furniture: s.furniture.map((fn, idx) =>
                                idx === furnIdx
                                  ? { ...fn, rotation_deg: (fn.rotation_deg + 90) % 360 }
                                  : fn
                              ),
                            }
                          : s
                      ),
                    },
                  }))
                }}
              >
                <RotateCwIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Center in room"
                onClick={() => {
                  const { spaceIdx, furnIdx } = activeSelectedFurnInfo
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      spaces: f.built_up_area.spaces.map((s, i) =>
                        i === spaceIdx
                          ? {
                              ...s,
                              furniture: s.furniture.map((fn, idx) =>
                                idx === furnIdx
                                  ? {
                                      ...fn,
                                      x_ft: roundQuarter(s.size.width_ft / 2),
                                      z_ft: roundQuarter(s.size.length_ft / 2),
                                    }
                                  : fn
                              ),
                            }
                          : s
                      ),
                    },
                  }))
                }}
              >
                <CrosshairIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Delete furniture (Del)"
                onClick={() => {
                  const { spaceIdx, space, furnIdx } = activeSelectedFurnInfo
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      spaces: f.built_up_area.spaces.map((s, i) =>
                        i === spaceIdx
                          ? { ...s, furniture: s.furniture.filter((_, idx) => idx !== furnIdx) }
                          : s
                      ),
                    },
                  }))
                  selectElement({ kind: "room", floorId: floorSpec.id, spaceId: space.id })
                }}
              >
                <Trash2Icon className="text-destructive" />
              </Button>
              <Button variant="ghost" size="icon-xs" title="Deselect (Esc)" onClick={() => selectElement(null)}>
                <XIcon />
              </Button>
            </>
          ) : activeSelectedStair && activeSelectedStairIdx >= 0 ? (
            <>
              <span className="font-semibold">Staircase</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {formatDimensions(activeSelectedStair.size.width_ft, activeSelectedStair.size.length_ft)} · {activeSelectedStair.steps} steps
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Delete stair (Del)"
                onClick={() => {
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      stairs: f.built_up_area.stairs.filter((_, i) => i !== activeSelectedStairIdx),
                    },
                  }))
                  selectElement(null)
                }}
              >
                <Trash2Icon className="text-destructive" />
              </Button>
              <Button variant="ghost" size="icon-xs" title="Deselect (Esc)" onClick={() => selectElement(null)}>
                <XIcon />
              </Button>
            </>
          ) : activeSelectedCol && activeSelectedColIdx >= 0 ? (
            <>
              <span className="font-semibold">RCC Column</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {activeSelectedCol.width_in}&quot; × {activeSelectedCol.depth_in}&quot;
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Delete column (Del)"
                onClick={() => {
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      columns: f.built_up_area.columns.filter((_, i) => i !== activeSelectedColIdx),
                    },
                  }))
                  selectElement(null)
                }}
              >
                <Trash2Icon className="text-destructive" />
              </Button>
              <Button variant="ghost" size="icon-xs" title="Deselect (Esc)" onClick={() => selectElement(null)}>
                <XIcon />
              </Button>
            </>
          ) : activeSelectedRoom && activeSelectedRoomIdx >= 0 ? (
            <>
              <span className="max-w-32 truncate font-semibold">{activeSelectedRoom.name}</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {formatDimensions(activeSelectedRoom.size.width_ft, activeSelectedRoom.size.length_ft)}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Duplicate room"
                onClick={() => {
                  const copy = duplicateSpaceSpec(floorSpec, activeSelectedRoom)
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      spaces: [...f.built_up_area.spaces, copy],
                    },
                  }))
                  selectElement({ kind: "room", floorId: floorSpec.id, spaceId: copy.id })
                }}
              >
                <CopyIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Delete room (Del)"
                onClick={() => {
                  emitFloorUpdate((f) => ({
                    ...f,
                    built_up_area: {
                      ...f.built_up_area,
                      spaces: f.built_up_area.spaces.filter((_, i) => i !== activeSelectedRoomIdx),
                    },
                  }))
                  selectElement(null)
                }}
              >
                <Trash2Icon className="text-destructive" />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                title="Clear selection & dotted outline (Esc)"
                onClick={() => {
                  setGuides({ x: null, z: null })
                  selectElement(null)
                }}
              >
                <XIcon />
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {/* Live Drag or Placement Coordinate / Dimension HUD */}
      {dragHud || placementPreview?.hud ? (
        <div
          className={`pointer-events-none absolute top-12 left-1/2 z-20 -translate-x-1/2 rounded-md px-2.5 py-1 text-[11px] font-semibold shadow-md tabular-nums ${
            placementPreview && !placementPreview.valid && !dragHud
              ? "bg-destructive text-destructive-foreground"
              : "bg-primary text-primary-foreground"
          }`}
        >
          {dragHud || placementPreview?.hud}
        </div>
      ) : null}

      <svg
        ref={svgRef}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        className={`h-full w-full touch-none select-none ${
          isPlacing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"
        }`}
        onWheel={(e) => {
          e.preventDefault()
          zoom(e.deltaY > 0 ? 1.12 : 0.89)
        }}
        onDoubleClick={() => {
          if (activeWallStart) setWallStartState(null)
        }}
        onContextMenu={(e) => {
          if (!editable) return
          if (activeWallStart) {
            e.preventDefault()
            setWallStartState(null)
            return
          }
          if (isPlacing) {
            e.preventDefault()
            onUpdatePlacementTool?.({ mode: "select" })
          }
        }}
        onPointerDown={(e) => {
          containerRef.current?.focus()
          if (isPlacing && e.button === 0 && !e.shiftKey) {
            const pt = clientToPlot(e.clientX, e.clientY)
            if (pt) setHoverPt({ x: pt.x, z: pt.z, altKey: e.altKey })
            handlePlacementClick()
            return
          }
          setSelectedFurn(null)
          dragRef.current = {
            mode: "pan",
            startClientX: e.clientX,
            startClientY: e.clientY,
            startVb: vb,
            moved: false,
          }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          if (isPlacing) setHoverPt(null)
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        <defs>
          <pattern id="ro-grid-1ft" width={1} height={1} patternUnits="userSpaceOnUse">
            <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#e2e8f0" strokeWidth={0.05} />
          </pattern>
          <pattern id="ro-grid-5ft" width={5} height={5} patternUnits="userSpaceOnUse">
            <rect width={5} height={5} fill="url(#ro-grid-1ft)" />
            <path d="M 5 0 L 0 0 0 5" fill="none" stroke="#cbd5e1" strokeWidth={0.09} />
          </pattern>
          <pattern id="void-hatch" width={1.4} height={1.4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1={0} y1={0} x2={0} y2={1.4} stroke="#94a3b8" strokeWidth={0.18} />
          </pattern>
        </defs>

        {/* Plot */}
        <rect x={0} y={0} width={pw} height={pl} fill="#ffffff" />
        <rect x={0} y={0} width={pw} height={pl} fill="url(#ro-grid-5ft)" />

        {/* Road (exact length_ft and labeled width_ft) */}
        <g pointerEvents="none">
          <rect x={rr.x} y={rr.y} width={rr.w} height={rr.h} fill="#334155" opacity={0.18} stroke="#475569" strokeWidth={0.16} />
          <text
            x={rr.tx}
            y={rr.ty}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={1.25}
            fill="#1e293b"
            fontWeight="700"
            transform={rr.rot ? `rotate(${rr.rot} ${rr.tx} ${rr.ty})` : undefined}
          >
            {road.label || `ROAD · ${road.width_ft}' W × ${road.length_ft}' L`}
          </text>
        </g>

        {/* Setback guide (toggleable via Guides button) */}
        {showGuides && envRight > envLeft && envBottom > envTop ? (
          <rect
            x={envLeft}
            y={envTop}
            width={envRight - envLeft}
            height={envBottom - envTop}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={0.12}
            strokeDasharray="0.7 0.5"
            pointerEvents="none"
          />
        ) : null}

        {/* Built-up footprint outline (toggleable via Guides button) */}
        {showGuides ? (
          <rect
            x={compiled.footprint.x_ft}
            y={compiled.footprint.z_ft}
            width={compiled.footprint.width_ft}
            height={compiled.footprint.length_ft}
            fill="none"
            stroke="#4f46e5"
            strokeWidth={0.14}
            strokeDasharray="0.5 0.35"
            opacity={0.45}
            pointerEvents="none"
          />
        ) : null}

        {/* Plot border + dimensions */}
        <rect x={0} y={0} width={pw} height={pl} fill="none" stroke="#334155" strokeWidth={0.28} pointerEvents="none" />
        <text x={pw / 2} y={road.side === "N" ? -roadVisualW - 1.5 : -1.2} textAnchor="middle" fontSize={1.35} fill="#334155" fontWeight="700">
          {formatFeetInches(pw, true)}
        </text>
        <text
          x={road.side === "W" ? -roadVisualW - 1.5 : -1.4}
          y={pl / 2}
          textAnchor="middle"
          fontSize={1.35}
          fill="#334155"
          fontWeight="700"
          transform={`rotate(-90 ${road.side === "W" ? -roadVisualW - 1.5 : -1.4} ${pl / 2})`}
        >
          {formatFeetInches(pl, true)}
        </text>

        {/* Spaces */}
        {compiled.rooms.map((room, rIdx) => {
          const meta = ROOM_TYPE_MAP[room.type] ?? ROOM_TYPE_MAP.custom
          const isSel = effectiveSelectedRoomId === room.id
          const isErr = errorSpaceIds?.has(room.id)

          const startMoveRoom = (e: React.PointerEvent<SVGRectElement>) => {
            if (!canInspectElements || e.button !== 0) return
            e.stopPropagation()
            containerRef.current?.focus()
            selectAndExitMapMode({ kind: "room", floorId: floorSpec.id, spaceId: room.id })
            if (isMapRoomMode) return
            const pt = clientToPlot(e.clientX, e.clientY)
            if (!pt) return
            dragRef.current = {
              mode: "move-room",
              spaceId: room.id,
              spaceIdx: rIdx,
              startPlotX: pt.x,
              startPlotZ: pt.z,
              origX: room.x,
              origZ: room.z,
              widthFt: room.width_ft,
              lengthFt: room.length_ft,
              moved: false,
            }
            svgRef.current?.setPointerCapture(e.pointerId)
          }

          if (room.is_cutout) {
            return (
              <rect
                key={room.id}
                x={room.x}
                y={room.z}
                width={room.width_ft}
                height={room.length_ft}
                fill="url(#void-hatch)"
                stroke={isSel ? "#4f46e5" : "#64748b"}
                strokeWidth={isSel ? 0.3 : 0.18}
                strokeDasharray="0.5 0.35"
                pointerEvents={isPlacing && !isMapRoomMode ? "none" : undefined}
                className={editable && !isPlacing ? "cursor-move" : "cursor-pointer"}
                onPointerDown={canInspectElements ? startMoveRoom : undefined}
                onClick={(e) => {
                  if (isPlacing && !isMapRoomMode) return
                  e.stopPropagation()
                  selectAndExitMapMode({ kind: "room", floorId: floorSpec.id, spaceId: room.id })
                }}
              />
            )
          }
          return (
            <rect
              key={room.id}
              x={room.x}
              y={room.z}
              width={room.width_ft}
              height={room.length_ft}
              fill={isErr ? "#fee2e2" : room.color || meta.fill2d}
              stroke={isErr ? "#dc2626" : isSel ? "#4f46e5" : meta.stroke2d}
              strokeWidth={isErr || isSel ? 0.3 : 0.1}
              opacity={0.93}
              pointerEvents={isPlacing && !isMapRoomMode ? "none" : undefined}
              className={editable && !isPlacing ? "cursor-move" : "cursor-pointer"}
              onPointerDown={canInspectElements ? startMoveRoom : undefined}
              onClick={(e) => {
                if (isPlacing && !isMapRoomMode) return
                e.stopPropagation()
                selectAndExitMapMode({ kind: "room", floorId: floorSpec.id, spaceId: room.id })
              }}
            />
          )
        })}

        {/* Detected Enclosed Wall Regions (Unmapped — Click to Label as Living Hall, Mini Hall, Kitchen, etc.) */}
        {editable && detectedZones.length > 0
          ? detectedZones.map((zone) => {
              const cx = zone.x_ft + zone.width_ft / 2
              const cy = zone.z_ft + zone.length_ft / 2
              const isHoveredMap =
                placementPreview?.kind === "map_room" && placementPreview.zone?.id === zone.id
              const isQuickOpen = quickMapZone?.id === zone.id
              const canClickZone = !isPlacing || isMapRoomMode
              const titleSize = Math.max(0.55, Math.min(0.95, Math.min(zone.width_ft, zone.length_ft) * 0.12))
              const subSize = Math.max(0.45, Math.min(0.72, Math.min(zone.width_ft, zone.length_ft) * 0.09))
              return (
                <g
                  key={zone.id}
                  pointerEvents={canClickZone ? "all" : "none"}
                  className={canClickZone ? "cursor-pointer" : undefined}
                  onPointerDown={
                    canClickZone
                      ? (e) => {
                          if (e.button !== 0) return
                          e.stopPropagation()
                          containerRef.current?.focus()
                          if (isMapRoomMode && placementTool?.mode === "map_room") {
                            mapZoneAsRoom(zone, {
                              name: placementTool.name,
                              type: placementTool.type,
                              floor_material: placementTool.floor_material,
                              ceiling_height_ft: placementTool.ceiling_height_ft,
                            })
                            return
                          }
                          setQuickMapZone(zone)
                          setQuickMapCustomName("")
                        }
                      : undefined
                  }
                >
                  <rect
                    x={zone.x_ft + 0.12}
                    y={zone.z_ft + 0.12}
                    width={Math.max(0.5, zone.width_ft - 0.24)}
                    height={Math.max(0.5, zone.length_ft - 0.24)}
                    fill={isHoveredMap || isQuickOpen ? "#10b981" : "#34d399"}
                    fillOpacity={isHoveredMap || isQuickOpen ? 0.24 : 0.1}
                    stroke={isHoveredMap || isQuickOpen ? "#059669" : "#10b981"}
                    strokeWidth={isHoveredMap || isQuickOpen ? 0.22 : 0.14}
                    strokeDasharray="0.55 0.35"
                  />
                  <text
                    x={cx}
                    y={cy - 0.4}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={titleSize}
                    fontWeight="700"
                    fill="#065f46"
                    stroke="#ffffff"
                    strokeWidth={0.22}
                    paintOrder="stroke fill"
                  >
                    {isHoveredMap && placementTool?.mode === "map_room"
                      ? `Map: ${placementTool.name || placementTool.type}`
                      : "+ Map Room"}
                  </text>
                  <text
                    x={cx}
                    y={cy + 0.55}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={subSize}
                    fill="#047857"
                    stroke="#ffffff"
                    strokeWidth={0.18}
                    paintOrder="stroke fill"
                  >
                    {formatDimensions(zone.width_ft, zone.length_ft)} · {formatArea(zone.area_sqft, unit)}
                  </text>
                </g>
              )
            })
          : null}

        {/* Stairs */}
        {compiled.stairs.map((st, stIdx) => {
          const across = st.direction === "W" || st.direction === "E"
          const run = (across ? st.width_ft : st.length_ft) * .72
          const span = across ? st.length_ft : st.width_ft
          const isStairSel =
            canInspectElements && effectiveSelection?.kind === "stair" && effectiveSelection.stairId === st.id
          return (
            <g
              key={st.id}
              pointerEvents={canInspectElements ? "all" : "none"}
              className={canInspectElements ? (isMapRoomMode ? "cursor-pointer" : "cursor-move") : undefined}
              onPointerDown={(e) => {
                if (!canInspectElements || e.button !== 0) return
                e.stopPropagation()
                containerRef.current?.focus()
                selectAndExitMapMode({ kind: "stair", floorId: floorSpec.id, stairId: st.id })
                if (isMapRoomMode) return
                const pt = clientToPlot(e.clientX, e.clientY)
                if (!pt) return
                dragRef.current = {
                  mode: "drag-stair",
                  stairIdx: stIdx,
                  stairId: st.id,
                  startPlotX: pt.x,
                  startPlotZ: pt.z,
                  origX: st.x,
                  origZ: st.z,
                  moved: false,
                }
                svgRef.current?.setPointerCapture(e.pointerId)
              }}
            >
              <rect
                x={st.x}
                y={st.z}
                width={st.width_ft}
                height={st.length_ft}
                fill={isStairSel ? "#e0e7ff" : "#e2e8f0"}
                stroke={isStairSel ? "#4f46e5" : "#475569"}
                strokeWidth={isStairSel ? 0.28 : 0.14}
              />
              {st.style !== "u_turn" && Array.from({ length: 8 }).map((_, i) => (
                <line key={i} x1={st.x} y1={st.z + ((i + 1) * st.length_ft) / 9} x2={st.x + st.width_ft} y2={st.z + ((i + 1) * st.length_ft) / 9} stroke="#64748b" strokeWidth={0.08} />
              ))}
              {st.style === "u_turn" ? (
                <g transform={`translate(${st.x+st.width_ft/2} ${st.z+st.length_ft/2}) rotate(${({W:90,E:-90,S:0,N:180})[st.direction]}) translate(0 ${-run/.72/2})`}>
                  {[1,-1].map(side => {
                    const count = side > 0 ? Math.floor(st.steps/2) : Math.ceil(st.steps/2)
                    return Array.from({length:count},(_,i) => (
                      <line key={`${side}-${i}`} x1={0} x2={side*span/2} y1={(i+1)*run/count} y2={(i+1)*run/count} stroke="#64748b" strokeWidth={.08}/>
                    ))
                  })}
                  <line x1={0} y1={0} x2={0} y2={run} stroke="#0f172a" strokeWidth={.14}/>
                </g>
              ) : null}
            </g>
          )
        })}

        {/* Furniture */}
        {compiled.furniture.map((f) => {
          const label = f.label || FURNITURE_MAP[f.kind]?.label?.split(" ")[0] || f.kind
          const isFurnSel =
            canInspectElements &&
            (activeSelectedFurnInfo?.furn.id === f.id || selectedFurn?.furnId === f.id)
          const owner = furnOwnerMap.get(f.id)
          return (
            <g
              key={f.id}
              transform={`translate(${f.x} ${f.z}) rotate(${f.rotation_deg})`}
              pointerEvents={canInspectElements && owner ? "all" : "none"}
              className={canInspectElements && owner ? (isMapRoomMode ? "cursor-pointer" : "cursor-move") : undefined}
              onPointerDown={(e) => {
                if (!canInspectElements || !owner || e.button !== 0) return
                e.stopPropagation()
                containerRef.current?.focus()
                selectAndExitMapMode({
                  kind: "furniture",
                  floorId: floorSpec.id,
                  spaceId: owner.spaceId,
                  furnitureId: f.id,
                })
                if (isMapRoomMode) return
                const pt = clientToPlot(e.clientX, e.clientY)
                if (!pt) return
                const sp = floorSpec.built_up_area.spaces[owner.spaceIdx]
                const fn = sp?.furniture[owner.furnIdx]
                if (!fn) return
                dragRef.current = {
                  mode: "drag-furniture",
                  spaceIdx: owner.spaceIdx,
                  spaceId: owner.spaceId,
                  furnIdx: owner.furnIdx,
                  furnId: f.id,
                  startPlotX: pt.x,
                  startPlotZ: pt.z,
                  origX: fn.x_ft,
                  origZ: fn.z_ft,
                  moved: false,
                }
                svgRef.current?.setPointerCapture(e.pointerId)
              }}
            >
              {(() => {
                const isCar = f.kind === "car" || f.kind === "car_sedan" || f.kind === "car_ev"
                const isWallAppliance =
                  f.kind === "ac_split" ||
                  f.kind === "kitchen_chimney" ||
                  f.kind === "geyser" ||
                  f.kind === "urinal" ||
                  f.kind === "shower_panel" ||
                  f.kind === "mirror_cabinet" ||
                  f.kind === "towel_warmer" ||
                  f.kind === "exhaust_fan"
                const isSanitary =
                  f.kind === "toilet" ||
                  f.kind === "indian_wc" ||
                  f.kind === "bidet" ||
                  f.kind === "washbasin" ||
                  f.kind === "double_vanity" ||
                  f.kind === "pedestal_basin" ||
                  f.kind === "shower" ||
                  f.kind === "bathtub" ||
                  f.kind === "jacuzzi" ||
                  f.kind === "linen_cabinet"
                const isCeiling = f.kind === "ceiling_fan" || f.kind === "chandelier"
                const fill =
                  f.kind === "plant"
                    ? "#86efac"
                    : isCar
                      ? f.kind === "car_ev"
                        ? "#99f6e4"
                        : "#cbd5e1"
                      : isWallAppliance
                        ? "#e0f2fe"
                        : isSanitary
                          ? "#f0f9ff"
                          : isCeiling
                            ? "#fef9c3"
                            : "#f8fafc"
                const shortLabel =
                  f.kind === "ac_split"
                    ? "AC"
                    : f.kind === "washing_machine"
                      ? "WM"
                      : f.kind === "car_ev"
                        ? "EV"
                        : f.kind === "car_sedan"
                          ? "Sedan"
                          : f.kind === "car"
                            ? "SUV"
                            : f.kind === "ceiling_fan"
                              ? "Fan"
                              : f.kind === "chandelier"
                                ? "Light"
                                : f.kind === "kitchen_chimney"
                                  ? "Hood"
                                  : f.kind === "indian_wc"
                                    ? "I-WC"
                                    : f.kind === "double_vanity"
                                      ? "2×Basin"
                                      : f.kind === "pedestal_basin"
                                        ? "Basin"
                                        : f.kind === "shower_panel"
                                          ? "Shower"
                                          : f.kind === "mirror_cabinet"
                                            ? "Mirror"
                                            : f.kind === "towel_warmer"
                                              ? "Towel"
                                              : f.kind === "exhaust_fan"
                                                ? "Exh"
                                                : f.kind === "jacuzzi"
                                                  ? "Jacuzzi"
                                                  : f.kind === "linen_cabinet"
                                                    ? "Linen"
                                                    : label
                return (
                  <>
                    {isCeiling ? (
                      <circle
                        cx={0}
                        cy={0}
                        r={Math.min(f.width_ft, f.depth_ft) * 0.48}
                        fill={fill}
                        fillOpacity={0.35}
                        stroke={isFurnSel ? "#4f46e5" : "#d97706"}
                        strokeWidth={isFurnSel ? 0.24 : 0.09}
                        strokeDasharray="0.28 0.18"
                      />
                    ) : (
                      <rect
                        x={-f.width_ft / 2}
                        y={-f.depth_ft / 2}
                        width={f.width_ft}
                        height={f.depth_ft}
                        rx={isCar ? 0.7 : 0.18}
                        fill={fill}
                        fillOpacity={0.86}
                        stroke={isFurnSel ? "#4f46e5" : isWallAppliance ? "#0284c7" : "#64748b"}
                        strokeWidth={isFurnSel ? 0.26 : 0.09}
                        strokeDasharray={isWallAppliance ? "0.24 0.14" : undefined}
                      />
                    )}
                    {/* Windshield accent lines for cars */}
                    {isCar ? (
                      <>
                        <rect
                          x={-f.width_ft * 0.22}
                          y={-f.depth_ft * 0.36}
                          width={f.width_ft * 0.44}
                          height={f.depth_ft * 0.72}
                          rx={0.35}
                          fill="#1e293b"
                          fillOpacity={0.22}
                          pointerEvents="none"
                        />
                        <line
                          x1={f.width_ft * 0.22}
                          y1={-f.depth_ft * 0.34}
                          x2={f.width_ft * 0.22}
                          y2={f.depth_ft * 0.34}
                          stroke="#0f172a"
                          strokeWidth={0.1}
                          pointerEvents="none"
                        />
                      </>
                    ) : null}
                    {/* Front-load washer drum circle */}
                    {f.kind === "washing_machine" ? (
                      <circle
                        cx={0}
                        cy={f.depth_ft * 0.08}
                        r={Math.min(f.width_ft, f.depth_ft) * 0.28}
                        fill="none"
                        stroke="#475569"
                        strokeWidth={0.09}
                        pointerEvents="none"
                      />
                    ) : null}
                    {/* Wall-back mount bar indicator for Split AC / Chimney */}
                    {isWallAppliance ? (
                      <line
                        x1={-f.width_ft * 0.45}
                        y1={-f.depth_ft / 2 + 0.08}
                        x2={f.width_ft * 0.45}
                        y2={-f.depth_ft / 2 + 0.08}
                        stroke="#0369a1"
                        strokeWidth={0.14}
                        pointerEvents="none"
                      />
                    ) : null}
                    <text
                      x={0}
                      y={0}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={Math.max(0.36, Math.min(0.65, Math.min(f.width_ft, f.depth_ft) * 0.24))}
                      fontWeight={isWallAppliance || isCar ? 600 : 500}
                      fill={isWallAppliance ? "#0369a1" : "#334155"}
                      pointerEvents="none"
                    >
                      {shortLabel}
                    </text>
                  </>
                )
              })()}
            </g>
          )
        })}

        {/* Walls (BOTH user-drawn Custom Walls AND room perimeter walls are individually clickable to inspect & customize!) */}
        {compiled.walls.map((w) => {
          const tallWarn = w.height_ft > compiled.default_wall_height_ft + 0.05
          const customIdx = customWallIdxMap.get(w.id)
          const isCustomWall = customIdx !== undefined
          const isWallSel =
            canInspectElements && effectiveSelection?.kind === "wall" && effectiveSelection.wallId === w.id
          const strokeColor = isWallSel
            ? "#4f46e5"
            : tallWarn
              ? "#dc2626"
              : w.kind === "parapet"
                ? "#64748b"
                : w.kind === "glass"
                  ? "#0284c7"
                  : "#0f172a"

          return (
            <g key={w.id}>
              {isWallSel ? (
                <line
                  x1={w.x1}
                  y1={w.z1}
                  x2={w.x2}
                  y2={w.z2}
                  stroke="#818cf8"
                  strokeWidth={Math.max(0.7, w.thickness_ft + 0.35)}
                  strokeLinecap="round"
                  opacity={0.45}
                  pointerEvents="none"
                />
              ) : null}
              <line
                x1={w.x1}
                y1={w.z1}
                x2={w.x2}
                y2={w.z2}
                stroke={strokeColor}
                strokeWidth={Math.max(0.3, w.thickness_ft)}
                strokeLinecap="square"
                pointerEvents="none"
              />
              {canInspectElements ? (
                <line
                  x1={w.x1}
                  y1={w.z1}
                  x2={w.x2}
                  y2={w.z2}
                  stroke="transparent"
                  strokeWidth={isCustomWall ? Math.max(1.05, w.thickness_ft + 0.6) : Math.max(0.65, w.thickness_ft + 0.18)}
                  strokeLinecap="round"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    if (e.button !== 0) return
                    e.stopPropagation()
                    containerRef.current?.focus()
                    if (!isCustomWall) {
                      promoteCompiledWallAndSelect(w)
                      return
                    }
                    selectAndExitMapMode({ kind: "wall", floorId: floorSpec.id, wallId: w.id })
                    if (isMapRoomMode) return
                    const pt = clientToPlot(e.clientX, e.clientY)
                    const cw = floorSpec.built_up_area.custom_walls[customIdx]
                    if (!pt || !cw) return
                    dragRef.current = {
                      mode: "move-wall",
                      wallIdx: customIdx,
                      wallId: w.id,
                      startPlotX: pt.x,
                      startPlotZ: pt.z,
                      origStartX: cw.start.x_ft,
                      origStartZ: cw.start.z_ft,
                      origEndX: cw.end.x_ft,
                      origEndZ: cw.end.z_ft,
                      moved: false,
                    }
                    svgRef.current?.setPointerCapture(e.pointerId)
                  }}
                />
              ) : null}
            </g>
          )
        })}

        {/* Openings (Clickable to inspect details + draggable along BOTH room walls and custom walls) */}
        {compiled.openings.map((op) => {
          const w = wallById.get(op.wall_id)
          if (!w) return null
          const dx = w.x2 - w.x1
          const dz = w.z2 - w.z1
          const len = Math.hypot(dx, dz)
          if (len < 0.01) return null
          const cx = w.x1 + (dx / len) * op.offset_ft
          const cz = w.z1 + (dz / len) * op.offset_ft
          const angleDeg = (Math.atan2(dz, dx) * 180) / Math.PI
          const isDoor = isDoorOpeningKind(op.kind)
          const owner = openingOwnerMap.get(op.id)
          const canDrag = canInspectElements && Boolean(owner)
          const isOpSel =
            canInspectElements &&
            ((effectiveSelection?.kind === "door" && effectiveSelection.doorId === op.id) ||
              (effectiveSelection?.kind === "window" && effectiveSelection.windowId === op.id))

          const strokeCol = isOpSel ? "#4f46e5" : isDoor ? "#92400e" : "#0284c7"

          return (
            <g
              key={op.id}
              transform={`translate(${cx} ${cz}) rotate(${angleDeg})`}
              pointerEvents={canDrag ? "all" : "none"}
              className={canDrag ? (isMapRoomMode ? "cursor-pointer" : "cursor-grab active:cursor-grabbing") : undefined}
              onPointerDown={(e) => {
                if (!canDrag || !owner || e.button !== 0) return
                e.stopPropagation()
                containerRef.current?.focus()
                if (owner.ownerKind === "wall") {
                  selectAndExitMapMode(
                    owner.openingType === "door"
                      ? { kind: "door", floorId: floorSpec.id, doorId: op.id, ownerKind: "wall", wallId: owner.wallId }
                      : { kind: "window", floorId: floorSpec.id, windowId: op.id, ownerKind: "wall", wallId: owner.wallId }
                  )
                  if (isMapRoomMode) return
                  dragRef.current = {
                    mode: "drag-opening",
                    ownerKind: "wall",
                    wallIdx: owner.wallIdx,
                    wallId: owner.wallId,
                    openingType: owner.openingType,
                    itemIdx: owner.itemIdx,
                    openingId: op.id,
                    moved: false,
                  }
                } else {
                  selectAndExitMapMode(
                    owner.openingType === "door"
                      ? { kind: "door", floorId: floorSpec.id, doorId: op.id, ownerKind: "space", spaceId: owner.spaceId }
                      : { kind: "window", floorId: floorSpec.id, windowId: op.id, ownerKind: "space", spaceId: owner.spaceId }
                  )
                  if (isMapRoomMode) return
                  dragRef.current = {
                    mode: "drag-opening",
                    ownerKind: "space",
                    spaceIdx: owner.spaceIdx,
                    spaceId: owner.spaceId,
                    openingType: owner.openingType,
                    itemIdx: owner.itemIdx,
                    openingId: op.id,
                    moved: false,
                  }
                }
                svgRef.current?.setPointerCapture(e.pointerId)
              }}
            >
              {/* Generous invisible hit pad when editable */}
              {canDrag ? (
                <rect
                  x={-op.width_ft / 2 - 0.35}
                  y={-w.thickness_ft / 2 - 0.6}
                  width={op.width_ft + 0.7}
                  height={w.thickness_ft + 1.2}
                  fill="transparent"
                />
              ) : null}
              <rect
                x={-op.width_ft / 2}
                y={-w.thickness_ft / 2 - 0.14}
                width={op.width_ft}
                height={w.thickness_ft + 0.28}
                fill={isOpSel ? "#eef2ff" : "#ffffff"}
                stroke={strokeCol}
                strokeWidth={isOpSel ? 0.24 : 0.12}
                strokeDasharray={op.kind === "arch" ? "0.28 0.18" : undefined}
              />
              {isDoor ? (
                op.kind === "sliding_door" && op.id.endsWith("-lift-door") ? (
                  <g>
                    <title>Lift entrance · centre-opening sliding doors</title>
                    {[-1,1].map(side => <line key={side} x1={side*op.width_ft*.48} x2={side*.08} y1={0} y2={0} stroke={strokeCol} strokeWidth={.22}/>)}
                  </g>
                ) : op.kind === "arch" ? null : op.kind === "sliding_door" || op.kind === "pocket_door" ? (
                  <>
                    {/* Overlapping parallel sliding door panel tracks */}
                    <line
                      x1={-op.width_ft * 0.48}
                      y1={-0.12}
                      x2={op.kind === "pocket_door" ? 0 : op.width_ft * 0.08}
                      y2={-0.12}
                      stroke={strokeCol}
                      strokeWidth={0.14}
                    />
                    {op.kind === "sliding_door" ? (
                      <line
                        x1={-op.width_ft * 0.08}
                        y1={0.12}
                        x2={op.width_ft * 0.48}
                        y2={0.12}
                        stroke={strokeCol}
                        strokeWidth={0.14}
                      />
                    ) : (
                      <line
                        x1={-op.width_ft * 0.5}
                        y1={0.14}
                        x2={op.width_ft * 0.5}
                        y2={0.14}
                        stroke={strokeCol}
                        strokeWidth={0.08}
                        strokeDasharray="0.22 0.16"
                      />
                    )}
                  </>
                ) : op.kind === "bifold_door" ? (
                  /* Accordion zigzag bi-fold CAD symbol */
                  <polyline
                    points={`${-op.width_ft / 2},0 ${-op.width_ft / 4},0.75 0,0 ${op.width_ft / 4},0.75 ${op.width_ft / 2},0`}
                    fill="none"
                    stroke={strokeCol}
                    strokeWidth={0.14}
                  />
                ) : op.kind === "double_door" || op.kind === "open_double_door" || op.kind === "french_door" ? (
                  /* Symmetric double-leaf swing arcs */
                  <>
                    <path
                      d={`M ${-op.width_ft / 2} 0 L ${-op.width_ft / 2} ${op.width_ft * 0.46} A ${op.width_ft * 0.46} ${op.width_ft * 0.46} 0 0 0 0 0`}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={isOpSel ? 0.14 : 0.1}
                      strokeDasharray={op.kind === "open_double_door" ? undefined : "0.22 0.16"}
                    />
                    <path
                      d={`M ${op.width_ft / 2} 0 L ${op.width_ft / 2} ${op.width_ft * 0.46} A ${op.width_ft * 0.46} ${op.width_ft * 0.46} 0 0 1 0 0`}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={isOpSel ? 0.14 : 0.1}
                      strokeDasharray={op.kind === "open_double_door" ? undefined : "0.22 0.16"}
                    />
                  </>
                ) : op.kind === "pivot_door" ? (
                  /* Offset-pivot door angled leaf + swing arc */
                  <>
                    <line
                      x1={-op.width_ft * 0.28}
                      y1={-op.width_ft * 0.18}
                      x2={op.width_ft * 0.36}
                      y2={op.width_ft * 0.56}
                      stroke={strokeCol}
                      strokeWidth={0.16}
                    />
                    <circle cx={-op.width_ft * 0.28} cy={0} r={0.14} fill={strokeCol} />
                  </>
                ) : (
                  /* Single hinged door swing arc (solid leaf line for open_door) */
                  <>
                    {op.kind === "open_door" ? (
                      <line
                        x1={-op.width_ft / 2}
                        y1={0}
                        x2={-op.width_ft / 2}
                        y2={op.width_ft * 0.72}
                        stroke={strokeCol}
                        strokeWidth={0.15}
                      />
                    ) : null}
                    <path
                      d={`M ${-op.width_ft / 2} 0 A ${op.width_ft * 0.7} ${op.width_ft * 0.7} 0 0 1 ${-op.width_ft / 2 + op.width_ft * 0.7} ${op.width_ft * 0.7}`}
                      fill="none"
                      stroke={strokeCol}
                      strokeWidth={isOpSel ? 0.14 : 0.1}
                      strokeDasharray="0.25 0.2"
                    />
                  </>
                )
              ) : (
                <line
                  x1={-op.width_ft / 2}
                  y1={0}
                  x2={op.width_ft / 2}
                  y2={0}
                  stroke={isOpSel ? "#4f46e5" : "#0284c7"}
                  strokeWidth={isOpSel ? 0.2 : 0.14}
                />
              )}
            </g>
          )
        })}

        {/* Columns */}
        {compiled.columns.map((c, cIdx) => {
          const isColSel =
            canInspectElements && effectiveSelection?.kind === "column" && effectiveSelection.columnId === c.id
          return (
            <rect
              key={c.id}
              x={c.x - c.width_ft / 2}
              y={c.z - c.depth_ft / 2}
              width={c.width_ft}
              height={c.depth_ft}
              fill={isColSel ? "#4f46e5" : "#334155"}
              stroke={isColSel ? "#c7d2fe" : "#ffffff"}
              strokeWidth={isColSel ? 0.22 : 0.1}
              pointerEvents={canInspectElements ? "all" : "none"}
              className={canInspectElements ? (isMapRoomMode ? "cursor-pointer" : "cursor-move") : undefined}
              onPointerDown={(e) => {
                if (!canInspectElements || e.button !== 0) return
                e.stopPropagation()
                containerRef.current?.focus()
                selectAndExitMapMode({ kind: "column", floorId: floorSpec.id, columnId: c.id })
                if (isMapRoomMode) return
                const pt = clientToPlot(e.clientX, e.clientY)
                if (!pt) return
                dragRef.current = {
                  mode: "drag-column",
                  colIdx: cIdx,
                  colId: c.id,
                  startPlotX: pt.x,
                  startPlotZ: pt.z,
                  origX: c.x,
                  origZ: c.z,
                  moved: false,
                }
                svgRef.current?.setPointerCapture(e.pointerId)
              }}
            />
          )
        })}

        {/* Room Labels on top */}
        {compiled.rooms.map((room) => {
          if (!room.show_label) return null
          const cx = room.x + room.width_ft / 2
          const cy = room.z + room.length_ft / 2
          const titleSize = Math.max(0.6, Math.min(1.05, Math.min(room.width_ft, room.length_ft) * 0.14))
          const subSize = Math.max(0.48, Math.min(0.78, Math.min(room.width_ft, room.length_ft) * 0.105))
          const isErr = errorSpaceIds?.has(room.id)
          const oddHeight = !room.is_cutout && room.type !== "balcony" && room.type !== "terrace" && Math.abs(room.ceiling_height_ft - compiled.default_wall_height_ft) > 0.05
          return (
            <g key={`lbl-${room.id}`} pointerEvents="none">
              <text x={cx} y={cy - 0.55} textAnchor="middle" dominantBaseline="central" fontSize={titleSize} fontWeight="700" fill={isErr ? "#991b1b" : "#0f172a"} stroke="#ffffff" strokeWidth={0.26} paintOrder="stroke fill">
                {room.is_cutout ? `${room.name} (VOID)` : room.name}
              </text>
              <text x={cx} y={cy + 0.42} textAnchor="middle" dominantBaseline="central" fontSize={subSize} fill="#334155" stroke="#ffffff" strokeWidth={0.22} paintOrder="stroke fill">
                {formatDimensions(room.width_ft, room.length_ft)}
              </text>
              <text x={cx} y={cy + 1.24} textAnchor="middle" dominantBaseline="central" fontSize={subSize} fontWeight="700" fill={isErr || oddHeight ? "#dc2626" : "#4f46e5"} stroke="#ffffff" strokeWidth={0.22} paintOrder="stroke fill">
                {room.is_cutout ? "Open Above" : formatArea(room.width_ft * room.length_ft, unit)}
                {oddHeight ? ` · H:${room.ceiling_height_ft}'` : ""}
              </text>
            </g>
          )
        })}

        {/* Magnetic Alignment Snap Guides */}
        {guides.x !== null ? (
          <line
            x1={guides.x}
            y1={-2}
            x2={guides.x}
            y2={pl + 2}
            stroke="#4f46e5"
            strokeWidth={0.14}
            strokeDasharray="0.6 0.4"
            pointerEvents="none"
          />
        ) : null}
        {guides.z !== null ? (
          <line
            x1={-2}
            y1={guides.z}
            x2={pw + 2}
            y2={guides.z}
            stroke="#4f46e5"
            strokeWidth={0.14}
            strokeDasharray="0.6 0.4"
            pointerEvents="none"
          />
        ) : null}

        {/* 2 Draggable Endpoint Handles on Selected Custom Wall */}
        {editable && !isPlacing && activeSelectedWall && activeSelectedWallIdx >= 0 ? (
          <g>
            {(
              [
                { key: "start" as const, x: activeSelectedWall.start.x_ft, z: activeSelectedWall.start.z_ft },
                { key: "end" as const, x: activeSelectedWall.end.x_ft, z: activeSelectedWall.end.z_ft },
              ] as const
            ).map((ep) => (
              <circle
                key={ep.key}
                cx={ep.x}
                cy={ep.z}
                r={handleSize * 0.62}
                fill="#ffffff"
                stroke="#4f46e5"
                strokeWidth={Math.max(0.16, handleSize * 0.22)}
                className="cursor-move"
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.stopPropagation()
                  containerRef.current?.focus()
                  dragRef.current = {
                    mode: "drag-wall-endpoint",
                    wallIdx: activeSelectedWallIdx,
                    wallId: activeSelectedWall.id,
                    endKey: ep.key,
                    moved: false,
                  }
                  svgRef.current?.setPointerCapture(e.pointerId)
                }}
              />
            ))}
          </g>
        ) : null}

        {/* 8 Resize Handles on Selected Room (Edit Mode Only) */}
        {editable && !isPlacing && activeSelectedRoom && activeSelectedRoomIdx >= 0 ? (
          <g>
            <rect
              x={activeSelectedRoom.position.x_ft}
              y={activeSelectedRoom.position.z_ft}
              width={activeSelectedRoom.size.width_ft}
              height={activeSelectedRoom.size.length_ft}
              fill="none"
              stroke="#4f46e5"
              strokeWidth={0.24}
              strokeDasharray="0.6 0.35"
              pointerEvents="none"
            />
            {handleCoords(activeSelectedRoom).map((h) => (
              <rect
                key={h.id}
                x={h.x - handleSize / 2}
                y={h.y - handleSize / 2}
                width={handleSize}
                height={handleSize}
                rx={handleSize * 0.22}
                fill="#ffffff"
                stroke="#4f46e5"
                strokeWidth={Math.max(0.14, handleSize * 0.2)}
                style={{ cursor: h.cursor }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.stopPropagation()
                  containerRef.current?.focus()
                  const pt = clientToPlot(e.clientX, e.clientY)
                  if (!pt) return
                  dragRef.current = {
                    mode: "resize-room",
                    spaceId: activeSelectedRoom.id,
                    spaceIdx: activeSelectedRoomIdx,
                    handle: h.id,
                    startPlotX: pt.x,
                    startPlotZ: pt.z,
                    origX: activeSelectedRoom.position.x_ft,
                    origZ: activeSelectedRoom.position.z_ft,
                    origW: activeSelectedRoom.size.width_ft,
                    origL: activeSelectedRoom.size.length_ft,
                    moved: false,
                  }
                  svgRef.current?.setPointerCapture(e.pointerId)
                }}
              />
            ))}
          </g>
        ) : null}

        {/* Placement Ghost Overlay */}
        {isPlacing && placementTool && placementPreview ? (
          <g pointerEvents="none">
            {placementPreview.kind === "room" && placementTool.mode === "room" ? (
              <>
                {placementPreview.gx !== null ? (
                  <line x1={placementPreview.gx} y1={-2} x2={placementPreview.gx} y2={pl + 2} stroke="#10b981" strokeWidth={0.14} strokeDasharray="0.5 0.35" />
                ) : null}
                {placementPreview.gz !== null ? (
                  <line x1={-2} y1={placementPreview.gz} x2={pw + 2} y2={placementPreview.gz} stroke="#10b981" strokeWidth={0.14} strokeDasharray="0.5 0.35" />
                ) : null}
                <rect
                  x={placementPreview.x}
                  y={placementPreview.z}
                  width={placementPreview.w}
                  height={placementPreview.l}
                  fill={placementPreview.valid ? "#10b981" : "#ef4444"}
                  fillOpacity={0.22}
                  stroke={placementPreview.valid ? "#059669" : "#dc2626"}
                  strokeWidth={0.25}
                  strokeDasharray="0.6 0.35"
                />
                <text
                  x={placementPreview.x + placementPreview.w / 2}
                  y={placementPreview.z + placementPreview.l / 2 - 0.45}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={0.85}
                  fontWeight="700"
                  fill={placementPreview.valid ? "#065f46" : "#991b1b"}
                  stroke="#ffffff"
                  strokeWidth={0.22}
                  paintOrder="stroke fill"
                >
                  {placementTool.name || placementTool.type}
                </text>
                <text
                  x={placementPreview.x + placementPreview.w / 2}
                  y={placementPreview.z + placementPreview.l / 2 + 0.55}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={0.68}
                  fill={placementPreview.valid ? "#047857" : "#b91c1c"}
                  stroke="#ffffff"
                  strokeWidth={0.18}
                  paintOrder="stroke fill"
                >
                  {formatDimensions(placementPreview.w, placementPreview.l)}
                </text>
              </>
            ) : null}

            {placementPreview.kind === "wall" && placementTool.mode === "wall" ? (
              <>
                {placementPreview.start ? (
                  <>
                    <line
                      x1={placementPreview.start.x}
                      y1={placementPreview.start.z}
                      x2={placementPreview.end.x}
                      y2={placementPreview.end.z}
                      stroke={placementPreview.valid ? "#059669" : "#dc2626"}
                      strokeWidth={Math.max(0.35, placementTool.thickness_in / 12)}
                      strokeLinecap="square"
                      opacity={0.78}
                    />
                    <circle cx={placementPreview.start.x} cy={placementPreview.start.z} r={0.38} fill="#059669" />
                  </>
                ) : null}
                {placementPreview.snappedExisting ? (
                  <circle
                    cx={placementPreview.end.x}
                    cy={placementPreview.end.z}
                    r={0.72}
                    fill="none"
                    stroke="#059669"
                    strokeWidth={0.16}
                    strokeDasharray="0.25 0.2"
                  />
                ) : null}
                <circle cx={placementPreview.end.x} cy={placementPreview.end.z} r={0.38} fill="#059669" stroke="#ffffff" strokeWidth={0.12} />
              </>
            ) : null}

            {placementPreview.kind === "opening" && placementPreview.target && (placementTool.mode === "door" || placementTool.mode === "window") ? (
              <g transform={`translate(${placementPreview.target.cx} ${placementPreview.target.cz}) rotate(${placementPreview.target.angleDeg})`}>
                <rect
                  x={-placementTool.width_ft / 2}
                  y={-0.45}
                  width={placementTool.width_ft}
                  height={0.9}
                  fill={placementPreview.valid ? "#10b981" : "#ef4444"}
                  fillOpacity={0.35}
                  stroke={placementPreview.valid ? "#059669" : "#dc2626"}
                  strokeWidth={0.22}
                />
                {placementTool.mode === "door" ? (
                  <path
                    d={`M ${-placementTool.width_ft / 2} 0 A ${placementTool.width_ft * 0.7} ${placementTool.width_ft * 0.7} 0 0 1 ${-placementTool.width_ft / 2 + placementTool.width_ft * 0.7} ${placementTool.width_ft * 0.7}`}
                    fill="none"
                    stroke="#059669"
                    strokeWidth={0.15}
                    strokeDasharray="0.25 0.2"
                  />
                ) : null}
              </g>
            ) : null}

            {placementPreview.kind === "stair" && placementTool.mode === "stair" ? (
              <g>
                <rect
                  x={placementPreview.x}
                  y={placementPreview.z}
                  width={placementPreview.w}
                  height={placementPreview.l}
                  fill="#10b981"
                  fillOpacity={0.22}
                  stroke="#059669"
                  strokeWidth={0.22}
                  strokeDasharray="0.5 0.3"
                />
                {Array.from({ length: 6 }).map((_, i) => (
                  <line
                    key={i}
                    x1={placementPreview.x}
                    y1={placementPreview.z + ((i + 1) * placementPreview.l) / 7}
                    x2={placementPreview.x + placementPreview.w}
                    y2={placementPreview.z + ((i + 1) * placementPreview.l) / 7}
                    stroke="#059669"
                    strokeWidth={0.1}
                  />
                ))}
              </g>
            ) : null}

            {placementPreview.kind === "column" ? (
              <>
                {placementPreview.gx !== null ? (
                  <line x1={placementPreview.gx} y1={-2} x2={placementPreview.gx} y2={pl + 2} stroke="#10b981" strokeWidth={0.12} strokeDasharray="0.5 0.35" />
                ) : null}
                {placementPreview.gz !== null ? (
                  <line x1={-2} y1={placementPreview.gz} x2={pw + 2} y2={placementPreview.gz} stroke="#10b981" strokeWidth={0.12} strokeDasharray="0.5 0.35" />
                ) : null}
                <rect
                  x={placementPreview.x - placementPreview.wFt / 2}
                  y={placementPreview.z - placementPreview.dFt / 2}
                  width={placementPreview.wFt}
                  height={placementPreview.dFt}
                  fill="#059669"
                  fillOpacity={0.7}
                  stroke="#ffffff"
                  strokeWidth={0.14}
                />
              </>
            ) : null}

            {placementPreview.kind === "furniture" && placementTool.mode === "furniture" ? (
              <g transform={`translate(${placementPreview.wx} ${placementPreview.wz}) rotate(${placementTool.rotation_deg})`}>
                <rect
                  x={-placementTool.width_ft / 2}
                  y={-placementTool.depth_ft / 2}
                  width={placementTool.width_ft}
                  height={placementTool.depth_ft}
                  rx={0.2}
                  fill={placementPreview.valid ? "#10b981" : "#ef4444"}
                  fillOpacity={0.3}
                  stroke={placementPreview.valid ? "#059669" : "#dc2626"}
                  strokeWidth={0.2}
                  strokeDasharray="0.4 0.25"
                />
              </g>
            ) : null}
          </g>
        ) : null}

        {/* North Compass */}
        <g transform={`translate(${pw + 2.8} -3.2)`} pointerEvents="none">
          <circle cx={0} cy={0} r={1.8} fill="#ffffff" stroke="#cbd5e1" strokeWidth={0.14} />
          <polygon points="0,-1.35 0.55,0.55 0,0.1 -0.55,0.55" fill="#dc2626" />
          <text x={0} y={-2.2} textAnchor="middle" fontSize={1.15} fontWeight="800" fill="#dc2626">N</text>
        </g>
      </svg>

      {/* Bottom-left Edit Controls & Hint */}
      {editable ? (
        <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-1.5 rounded-lg border bg-background/90 px-2 py-1 text-[11px] shadow-sm backdrop-blur-sm">
          <Button
            variant={snapEnabled ? "secondary" : "ghost"}
            size="xs"
            onClick={() => setSnapEnabled((s) => !s)}
            title="Toggle 0.5' grid & edge snapping (hold Alt to temporarily bypass)"
          >
            <MagnetIcon data-icon="inline-start" />
            Snap {snapEnabled ? "On" : "Off"}
          </Button>
          <Button
            variant={showGuides ? "secondary" : "ghost"}
            size="xs"
            onClick={() => {
              setShowGuides((g) => !g)
              setGuides({ x: null, z: null })
            }}
            title="Show or hide dotted setback & built-up footprint guides"
          >
            {showGuides ? <EyeIcon data-icon="inline-start" /> : <EyeOffIcon data-icon="inline-start" />}
            Guides {showGuides ? "On" : "Off"}
          </Button>
          {hasAnySelection && !isPlacing ? (
            <Button
              variant="outline"
              size="xs"
              onClick={() => {
                setGuides({ x: null, z: null })
                selectElement(null)
              }}
              title="Clear selection"
            >
              <XIcon data-icon="inline-start" />
              Clear Selection
            </Button>
          ) : null}
          {detectedZones.length > 0 && placementTool?.mode !== "map_room" ? (
            <Button
              variant="outline"
              size="xs"
              className="border-emerald-500/40 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
              onClick={() =>
                onUpdatePlacementTool?.({
                  mode: "map_room",
                  type: "living",
                  name: "Living Hall",
                  ceiling_height_ft: floorSpec.default_wall_height_ft,
                  floor_material: "marble",
                })
              }
            >
              <PaintBucketIcon data-icon="inline-start" />
              Map {detectedZones.length} Area{detectedZones.length === 1 ? "" : "s"}
            </Button>
          ) : null}
          {isPlacing ? (
            <>
              <span className="font-medium text-primary">
                {placementTool?.mode === "map_room"
                  ? `Mapping "${placementTool.name || placementTool.type}" · Click enclosed area`
                  : placementTool?.mode === "wall"
                    ? "Drawing Wall · Click points · Dbl-click/Esc ends chain"
                    : `Placing ${placementTool?.mode} · Click to stamp · Esc exits`}
              </span>
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  setWallStartState(null)
                  onUpdatePlacementTool?.({ mode: "select" })
                }}
              >
                Done
              </Button>
            </>
          ) : (
            <span className="hidden text-muted-foreground xl:inline">
              Click any wall, window, door or room to inspect details
            </span>
          )}
        </div>
      ) : null}

      {/* Bottom-right Zoom Controls */}
      <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border bg-background/90 p-1 shadow-sm backdrop-blur-sm">
        <Button variant="ghost" size="icon-xs" onClick={() => zoom(0.8)} aria-label="Zoom in">
          <PlusIcon />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => zoom(1.25)} aria-label="Zoom out">
          <MinusIcon />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => setVb(defaultVb)} aria-label="Reset view">
          <RotateCcwIcon />
        </Button>
      </div>
    </div>
  )
}
