import { makeId } from "./measurements"
import type {
  ArchitecturalPlanDocument,
  ColumnSpec,
  DoorKind,
  DoorSpec,
  Facing,
  FloorSpec,
  PlotConfig,
  Position2D,
  SetbacksFt,
  Side,
  Size2D,
  SpaceSpec,
  WindowKind,
  WindowSpec,
} from "./plan-types"

export function roundHalf(v: number): number {
  return Math.round(v * 2) / 2
}

export function roundQuarter(v: number): number {
  return Math.round(v * 4) / 4
}

export function roundTenth(v: number): number {
  return Math.round(v * 10) / 10
}

export function getWallLength(size: Size2D, wall: Side): number {
  return wall === "N" || wall === "S" ? size.width_ft : size.length_ft
}

export function getDefaultDoorProps(kind: DoorKind): Pick<DoorSpec, "width_ft" | "height_ft"> {
  switch (kind) {
    case "open_door":
      return { width_ft: 3.5, height_ft: 7.0 }
    case "double_door":
      return { width_ft: 4.5, height_ft: 7.5 }
    case "open_double_door":
      return { width_ft: 5.0, height_ft: 7.5 }
    case "sliding_door":
      return { width_ft: 6.0, height_ft: 7.5 }
    case "bifold_door":
      return { width_ft: 8.0, height_ft: 7.5 }
    case "pocket_door":
      return { width_ft: 3.5, height_ft: 7.0 }
    case "french_door":
      return { width_ft: 5.0, height_ft: 7.5 }
    case "pivot_door":
      return { width_ft: 4.5, height_ft: 8.0 }
    case "arch":
      return { width_ft: 4.0, height_ft: 7.5 }
    default:
      return { width_ft: 3.0, height_ft: 7.0 }
  }
}

export function getDefaultWindowProps(
  kind: WindowKind
): Pick<WindowSpec, "width_ft" | "height_ft" | "sill_height_ft"> {
  switch (kind) {
    case "ventilator":
      return { width_ft: 2.0, height_ft: 1.5, sill_height_ft: 6.0 }
    case "french_window":
      return { width_ft: 5.0, height_ft: 7.0, sill_height_ft: 0.0 }
    default:
      return { width_ft: 4.5, height_ft: 4.5, sill_height_ft: 3.0 }
  }
}

/**
 * Clamp openings on a resized space so doors and windows stay cleanly within the new wall span.
 */
function clampSpaceOpenings(space: SpaceSpec, nextSize: Size2D): SpaceSpec {
  const clampOpening = <T extends { offset_ft: number; width_ft: number; wall: Side }>(op: T): T => {
    const wallLen = getWallLength(nextSize, op.wall)
    const half = op.width_ft / 2
    if (op.offset_ft - half >= -0.01 && op.offset_ft + half <= wallLen + 0.01) {
      return op
    }
    const safeWidth = Math.min(op.width_ft, Math.max(0.75, wallLen - 0.25))
    const safeHalf = safeWidth / 2
    const minOff = Math.min(wallLen / 2, safeHalf)
    const maxOff = Math.max(wallLen / 2, wallLen - safeHalf)
    const clampedOff = Math.max(minOff, Math.min(maxOff, op.offset_ft))
    return {
      ...op,
      width_ft: roundQuarter(safeWidth),
      offset_ft: roundQuarter(clampedOff),
    }
  }

  return {
    ...space,
    doors: space.doors.map(clampOpening),
    windows: space.windows.map(clampOpening),
  }
}

/**
 * Updates plot fields while keeping `total_area_sqft`, full-frontage `road.length_ft`,
 * and floor footprints safely inside the plot boundaries.
 */
export function updatePlotSmart(
  plan: ArchitecturalPlanDocument,
  patch: Partial<PlotConfig>
): ArchitecturalPlanDocument {
  const oldPlot = plan.plot
  const nextPlot: PlotConfig = { ...oldPlot, ...patch }

  const oldComputedArea = oldPlot.width_ft * oldPlot.length_ft
  const newComputedArea = nextPlot.width_ft * nextPlot.length_ft
  const areaChanged = Math.abs(newComputedArea - oldComputedArea) > 0.05

  if (areaChanged && patch.total_area_sqft === undefined) {
    nextPlot.total_area_sqft = roundTenth(newComputedArea)
  }

  const oldFrontage =
    oldPlot.road.side === "N" || oldPlot.road.side === "S" ? oldPlot.width_ft : oldPlot.length_ft
  const newFrontage =
    nextPlot.road.side === "N" || nextPlot.road.side === "S"
      ? nextPlot.width_ft
      : nextPlot.length_ft

  const explicitRoadLenChanged =
    patch.road !== undefined && patch.road.length_ft !== oldPlot.road.length_ft

  if (
    !explicitRoadLenChanged &&
    Math.abs(newFrontage - oldFrontage) > 0.05 &&
    Math.abs(oldPlot.road.length_ft - oldFrontage) <= 0.5
  ) {
    nextPlot.road = { ...nextPlot.road, length_ft: newFrontage }
  } else if (nextPlot.road.length_ft > newFrontage) {
    nextPlot.road = { ...nextPlot.road, length_ft: newFrontage }
  }

  // Clamp floor footprints safely within the new plot dimensions if plot shrank
  const nextFloors = plan.floors.map((fl) => {
    const fp = fl.built_up_area.footprint
    const fw = Math.min(fp.width_ft, nextPlot.width_ft)
    const flen = Math.min(fp.length_ft, nextPlot.length_ft)
    const fx = Math.max(0, Math.min(nextPlot.width_ft - fw, fp.x_ft))
    const fz = Math.max(0, Math.min(nextPlot.length_ft - flen, fp.z_ft))
    if (fw === fp.width_ft && flen === fp.length_ft && fx === fp.x_ft && fz === fp.z_ft) {
      return fl
    }
    return {
      ...fl,
      built_up_area: {
        ...fl.built_up_area,
        footprint: { x_ft: roundHalf(fx), z_ft: roundHalf(fz), width_ft: roundHalf(fw), length_ft: roundHalf(flen) },
      },
    }
  })

  return { ...plan, plot: nextPlot, floors: nextFloors }
}

/**
 * Updates a space's position and/or size while keeping `area_sqft` synced
 * and clamping doors/windows within the updated wall lengths.
 */
export function updateSpaceGeometrySmart(
  space: SpaceSpec,
  nextPosition: Position2D,
  nextSize: Size2D
): SpaceSpec {
  const oldArea = space.size.width_ft * space.size.length_ft
  const newArea = roundTenth(nextSize.width_ft * nextSize.length_ft)

  let nextAreaSqft = space.area_sqft
  if (
    space.area_sqft != null &&
    Math.abs(space.area_sqft - oldArea) <= 1.0
  ) {
    nextAreaSqft = newArea
  }

  const resized: SpaceSpec = {
    ...space,
    position: nextPosition,
    size: nextSize,
    area_sqft: nextAreaSqft,
  }

  return clampSpaceOpenings(resized, nextSize)
}

function rectsOverlap(
  ax: number,
  az: number,
  aw: number,
  al: number,
  bx: number,
  bz: number,
  bw: number,
  bl: number,
  tol = 0.05
): boolean {
  const ox = Math.min(ax + aw, bx + bw) - Math.max(ax, bx)
  const oz = Math.min(az + al, bz + bl) - Math.max(az, bz)
  return ox > tol && oz > tol
}

/**
 * Finds the first non-overlapping position inside `floor.built_up_area.footprint`
 * for a new room of `(widthFt, lengthFt)`. Falls back cleanly to footprint origin if full.
 */
export function findFreeRoomPosition(
  floor: FloorSpec,
  widthFt: number,
  lengthFt: number
): Position2D {
  const fp = floor.built_up_area.footprint
  const spaces = floor.built_up_area.spaces
  const maxX = fp.x_ft + Math.max(0, fp.width_ft - widthFt)
  const maxZ = fp.z_ft + Math.max(0, fp.length_ft - lengthFt)

  const fits = (x: number, z: number) =>
    !spaces.some((s) =>
      rectsOverlap(x, z, widthFt, lengthFt, s.position.x_ft, s.position.z_ft, s.size.width_ft, s.size.length_ft)
    )

  // First try snapping directly adjacent to existing rooms' right/bottom edges
  const candidateXs = new Set<number>([fp.x_ft])
  const candidateZs = new Set<number>([fp.z_ft])
  for (const s of spaces) {
    const right = roundHalf(s.position.x_ft + s.size.width_ft)
    const bottom = roundHalf(s.position.z_ft + s.size.length_ft)
    if (right <= maxX + 0.01) candidateXs.add(right)
    if (bottom <= maxZ + 0.01) candidateZs.add(bottom)
    if (s.position.x_ft <= maxX + 0.01) candidateXs.add(s.position.x_ft)
    if (s.position.z_ft <= maxZ + 0.01) candidateZs.add(s.position.z_ft)
  }

  const sortedZs = Array.from(candidateZs).sort((a, b) => a - b)
  const sortedXs = Array.from(candidateXs).sort((a, b) => a - b)
  for (const z of sortedZs) {
    for (const x of sortedXs) {
      if (x >= fp.x_ft - 0.01 && z >= fp.z_ft - 0.01 && x <= maxX + 0.01 && z <= maxZ + 0.01) {
        if (fits(x, z)) return { x_ft: roundHalf(x), z_ft: roundHalf(z) }
      }
    }
  }

  // Fallback coarse 1 ft scan across footprint
  for (let z = fp.z_ft; z <= maxZ + 0.01; z += 1) {
    for (let x = fp.x_ft; x <= maxX + 0.01; x += 1) {
      if (fits(x, z)) return { x_ft: roundHalf(x), z_ft: roundHalf(z) }
    }
  }

  // If footprint is packed, place neatly at footprint origin without going outside footprint
  return { x_ft: roundHalf(fp.x_ft), z_ft: roundHalf(fp.z_ft) }
}

/**
 * Clones a floor (e.g., Ground -> First Floor) with fresh unique IDs on all nested items.
 */
export function cloneFloorSpec(
  source: FloorSpec,
  newLevelIndex: number,
  newName?: string
): FloorSpec {
  const defaultNames = ["Ground Floor", "First Floor", "Second Floor", "Third Floor", "Terrace Floor"]
  const id = makeId("floor")
  const clonedSpaces: SpaceSpec[] = source.built_up_area.spaces.map((sp) => ({
    ...sp,
    id: makeId("sp"),
    position: { ...sp.position },
    size: { ...sp.size },
    doors: sp.doors.map((d) => ({ ...d, id: makeId("d") })),
    windows: sp.windows.map((w) => ({ ...w, id: makeId("w") })),
    furniture: sp.furniture.map((f) => ({ ...f, id: makeId("fn") })),
  }))

  return {
    id,
    name: newName ?? defaultNames[newLevelIndex] ?? `Floor ${newLevelIndex}`,
    level_index: newLevelIndex,
    traced: source.traced,
    default_wall_height_ft: source.default_wall_height_ft,
    default_exterior_wall_thickness_in: source.default_exterior_wall_thickness_in ?? 9,
    default_interior_wall_thickness_in: source.default_interior_wall_thickness_in ?? 4.5,
    slab_thickness_ft: source.slab_thickness_ft,
    built_up_area: {
      target_sqft: source.built_up_area.target_sqft ?? null,
      footprint: { ...source.built_up_area.footprint },
      spaces: clonedSpaces,
      custom_walls: source.built_up_area.custom_walls.map((cw) => ({
        ...cw,
        id: makeId("cw"),
        start: { ...cw.start },
        end: { ...cw.end },
        doors: cw.doors.map((d) => ({ ...d, id: makeId("cwd") })),
        windows: cw.windows.map((w) => ({ ...w, id: makeId("cww") })),
      })),
      stairs: source.built_up_area.stairs.map((st) => ({
        ...st,
        id: makeId("st"),
        position: { ...st.position },
        size: { ...st.size },
      })),
      columns: source.built_up_area.columns.map((c) => ({
        ...c,
        id: makeId("col"),
        position: { ...c.position },
      })),
    },
  }
}

/**
 * Duplicates a single space with fresh nested IDs and finds a non-overlapping spot when possible.
 */
export function duplicateSpaceSpec(floor: FloorSpec, sp: SpaceSpec): SpaceSpec {
  const freePos = findFreeRoomPosition(floor, sp.size.width_ft, sp.size.length_ft)
  return {
    ...sp,
    id: makeId("sp"),
    name: `${sp.name} Copy`,
    position: freePos,
    size: { ...sp.size },
    doors: sp.doors.map((d) => ({ ...d, id: makeId("d") })),
    windows: sp.windows.map((w) => ({ ...w, id: makeId("w") })),
    furniture: sp.furniture.map((f) => ({ ...f, id: makeId("fn") })),
  }
}

/**
 * Generates an Indian RCC structural column grid (~12-15ft max span) aligned to
 * footprint corners and major room wall junctions.
 */
export function generateColumnGridForFloor(
  floor: FloorSpec,
  maxSpanFt = 14,
  widthIn = 9,
  depthIn = 12
): ColumnSpec[] {
  const fp = floor.built_up_area.footprint
  const xs = new Set<number>([roundHalf(fp.x_ft), roundHalf(fp.x_ft + fp.width_ft)])
  const zs = new Set<number>([roundHalf(fp.z_ft), roundHalf(fp.z_ft + fp.length_ft)])

  for (const sp of floor.built_up_area.spaces) {
    if (sp.type === "cutout") continue
    xs.add(roundHalf(sp.position.x_ft))
    xs.add(roundHalf(sp.position.x_ft + sp.size.width_ft))
    zs.add(roundHalf(sp.position.z_ft))
    zs.add(roundHalf(sp.position.z_ft + sp.size.length_ft))
  }

  const pruneGrid = (coords: number[]): number[] => {
    const sorted = Array.from(new Set(coords)).sort((a, b) => a - b)
    if (sorted.length <= 2) return sorted
    const out: number[] = [sorted[0]]
    for (let i = 1; i < sorted.length - 1; i++) {
      if (sorted[i] - out[out.length - 1] >= 4.5 && sorted[sorted.length - 1] - sorted[i] >= 4.5) {
        out.push(sorted[i])
      }
    }
    out.push(sorted[sorted.length - 1])
    // Subdivide spans exceeding maxSpanFt
    const subdivided: number[] = [out[0]]
    for (let i = 1; i < out.length; i++) {
      const span = out[i] - out[i - 1]
      if (span > maxSpanFt) {
        const segs = Math.ceil(span / maxSpanFt)
        for (let k = 1; k < segs; k++) {
          subdivided.push(roundHalf(out[i - 1] + (span * k) / segs))
        }
      }
      subdivided.push(out[i])
    }
    return subdivided
  }

  const gx = pruneGrid(Array.from(xs))
  const gz = pruneGrid(Array.from(zs))
  const cols: ColumnSpec[] = []
  let idx = 1
  for (const z of gz) {
    for (const x of gx) {
      cols.push({
        id: `col_${floor.level_index}_${idx++}`,
        position: { x_ft: x, z_ft: z },
        width_in: widthIn,
        depth_in: depthIn,
      })
    }
  }
  return cols
}

/**
 * Updates total plot area (sq.ft) by recalculating plot length while keeping current width fixed
 * (or adjusting proportionally if length would exceed [10, 300]), keeping road & footprints synced.
 */
export function updatePlotTotalArea(
  plan: ArchitecturalPlanDocument,
  targetAreaSqft: number
): ArchitecturalPlanDocument {
  const safeArea = Math.max(100, Math.min(90000, targetAreaSqft))
  const curW = Math.max(10, plan.plot.width_ft)
  const rawL = safeArea / curW
  let nextW = curW
  let nextL = roundHalf(rawL)
  if (nextL < 10 || nextL > 300) {
    nextW = Math.max(10, Math.min(300, roundHalf(Math.sqrt(safeArea))))
    nextL = Math.max(10, Math.min(300, roundHalf(safeArea / nextW)))
  }
  return updatePlotSmart(plan, {
    width_ft: nextW,
    length_ft: nextL,
    total_area_sqft: roundTenth(nextW * nextL),
  })
}

/**
 * Updates the overall built-up footprint (W x L) across all floors, centers it within the plot,
 * and aligns setbacks cleanly so dotted setback & footprint guides match.
 */
export function updateOverallBuiltUpSize(
  plan: ArchitecturalPlanDocument,
  widthFt: number,
  lengthFt: number
): ArchitecturalPlanDocument {
  const pw = plan.plot.width_ft
  const pl = plan.plot.length_ft
  const fw = Math.max(4, Math.min(pw, roundHalf(widthFt)))
  const fl = Math.max(4, Math.min(pl, roundHalf(lengthFt)))
  const fx = roundHalf(Math.max(0, (pw - fw) / 2))
  const fz = roundHalf(Math.max(0, (pl - fl) / 2))

  const mLeft = fx
  const mRight = roundHalf(Math.max(0, pw - (fx + fw)))
  const mTop = fz
  const mBottom = roundHalf(Math.max(0, pl - (fz + fl)))
  const rs = plan.plot.road.side
  const nextSetbacks: SetbacksFt =
    rs === "E"
      ? { front: mRight, back: Math.min(mTop, mBottom), left: mLeft, right: mRight }
      : rs === "W"
        ? { front: mLeft, back: Math.min(mTop, mBottom), left: mLeft, right: mRight }
        : rs === "N"
          ? { front: mTop, back: mBottom, left: mLeft, right: mRight }
          : { front: mBottom, back: mTop, left: mLeft, right: mRight }

  return {
    ...plan,
    plot: {
      ...plan.plot,
      setbacks_ft: nextSetbacks,
    },
    floors: plan.floors.map((floor) => ({
      ...floor,
      built_up_area: {
        ...floor.built_up_area,
        footprint: { x_ft: fx, z_ft: fz, width_ft: fw, length_ft: fl },
      },
    })),
  }
}

const SIDE_CW: Record<Side, Side> = { N: "E", E: "S", S: "W", W: "N" }
const FACING_CW: Record<Facing, Facing> = {
  N: "E",
  NE: "SE",
  E: "S",
  SE: "SW",
  S: "W",
  SW: "NW",
  W: "N",
  NW: "NE",
}

function rotatePlanOnceCw(plan: ArchitecturalPlanDocument): ArchitecturalPlanDocument {
  const pw = plan.plot.width_ft
  const pl = plan.plot.length_ft
  const oldRoadSide = plan.plot.road.side
  const newRoadSide = SIDE_CW[oldRoadSide]

  const sb = plan.plot.setbacks_ft
  const mW = oldRoadSide === "W" ? sb.front : sb.left
  const mE = oldRoadSide === "E" ? sb.front : sb.right
  const mN = oldRoadSide === "N" ? sb.front : sb.back
  const mS = oldRoadSide === "S" ? sb.front : sb.back

  // 90° CW: W->N, N->E, E->S, S->W
  const nmN = mW
  const nmE = mN
  const nmS = mE
  const nmW = mS
  const nextSetbacks: SetbacksFt =
    newRoadSide === "N"
      ? { front: nmN, back: nmS, left: nmW, right: nmE }
      : newRoadSide === "S"
        ? { front: nmS, back: nmN, left: nmW, right: nmE }
        : newRoadSide === "E"
          ? { front: nmE, back: Math.min(nmN, nmS), left: nmW, right: nmE }
          : { front: nmW, back: Math.min(nmN, nmS), left: nmW, right: nmE }

  const nextW = pl
  const nextL = pw
  const oldFrontage = oldRoadSide === "N" || oldRoadSide === "S" ? pw : pl
  const newFrontage = newRoadSide === "N" || newRoadSide === "S" ? nextW : nextL
  const nextRoadLen =
    Math.abs(plan.plot.road.length_ft - oldFrontage) <= 0.5
      ? newFrontage
      : Math.min(plan.plot.road.length_ft, newFrontage)

  const rotPt = (x: number, z: number): Position2D => ({
    x_ft: roundQuarter(pl - z),
    z_ft: roundQuarter(x),
  })
  const rotRect = (x: number, z: number, w: number, l: number) => ({
    x_ft: roundQuarter(pl - (z + l)),
    z_ft: roundQuarter(x),
    width_ft: l,
    length_ft: w,
  })

  return {
    ...plan,
    plot: {
      ...plan.plot,
      width_ft: nextW,
      length_ft: nextL,
      facing: FACING_CW[plan.plot.facing],
      road: {
        ...plan.plot.road,
        side: newRoadSide,
        length_ft: nextRoadLen,
      },
      setbacks_ft: nextSetbacks,
    },
    floors: plan.floors.map((floor) => {
      const bu = floor.built_up_area
      const nfp = rotRect(bu.footprint.x_ft, bu.footprint.z_ft, bu.footprint.width_ft, bu.footprint.length_ft)
      return {
        ...floor,
        built_up_area: {
          ...bu,
          footprint: nfp,
          spaces: bu.spaces.map((sp) => {
            const oldW = sp.size.width_ft
            const oldL = sp.size.length_ft
            const nr = rotRect(sp.position.x_ft, sp.position.z_ft, oldW, oldL)
            return {
              ...sp,
              position: { x_ft: nr.x_ft, z_ft: nr.z_ft },
              size: { width_ft: nr.width_ft, length_ft: nr.length_ft },
              doors: sp.doors.map((d) => ({
                ...d,
                wall: SIDE_CW[d.wall],
                offset_ft:
                  d.wall === "E" || d.wall === "W"
                    ? roundQuarter(Math.max(0, oldL - d.offset_ft))
                    : d.offset_ft,
              })),
              windows: sp.windows.map((w) => ({
                ...w,
                wall: SIDE_CW[w.wall],
                offset_ft:
                  w.wall === "E" || w.wall === "W"
                    ? roundQuarter(Math.max(0, oldL - w.offset_ft))
                    : w.offset_ft,
              })),
              furniture: sp.furniture.map((fn) => ({
                ...fn,
                x_ft: Math.max(0, Math.min(nr.width_ft, roundQuarter(oldL - fn.z_ft))),
                z_ft: Math.max(0, Math.min(nr.length_ft, roundQuarter(fn.x_ft))),
                rotation_deg: (fn.rotation_deg + 90) % 360,
              })),
            }
          }),
          custom_walls: bu.custom_walls.map((cw) => ({
            ...cw,
            start: rotPt(cw.start.x_ft, cw.start.z_ft),
            end: rotPt(cw.end.x_ft, cw.end.z_ft),
          })),
          stairs: bu.stairs.map((st) => {
            const sr = rotRect(st.position.x_ft, st.position.z_ft, st.size.width_ft, st.size.length_ft)
            return {
              ...st,
              position: { x_ft: sr.x_ft, z_ft: sr.z_ft },
              size: { width_ft: sr.width_ft, length_ft: sr.length_ft },
              direction: SIDE_CW[st.direction],
            }
          }),
          columns: bu.columns.map((c) => ({
            ...c,
            position: rotPt(c.position.x_ft, c.position.z_ft),
            width_in: c.depth_in,
            depth_in: c.width_in,
          })),
        },
      }
    }),
  }
}

/**
 * Rotates the entire building & plot 90° CW, 90° CCW, or 180° while keeping
 * True North fixed at Top (-Z). Updates facing, road, setbacks, rooms, doors,
 * windows, furniture, custom walls, stairs, and columns accurately.
 */
export function rotatePlan90(
  plan: ArchitecturalPlanDocument,
  direction: "cw" | "ccw" | "180" = "cw"
): ArchitecturalPlanDocument {
  const steps = direction === "cw" ? 1 : direction === "180" ? 2 : 3
  let current = plan
  for (let i = 0; i < steps; i++) {
    current = rotatePlanOnceCw(current)
  }
  return current
}

/**
 * Clears all rooms, custom walls, stairs, and columns on a single floor while keeping footprint intact.
 */
export function clearFloorSpaces(
  plan: ArchitecturalPlanDocument,
  floorId: string
): ArchitecturalPlanDocument {
  return {
    ...plan,
    floors: plan.floors.map((f) =>
      f.id === floorId
        ? {
            ...f,
            built_up_area: {
              ...f.built_up_area,
              spaces: [],
              custom_walls: [],
              stairs: [],
              columns: [],
            },
          }
        : f
    ),
  }
}

/**
 * Resets all floors to an empty plot/built-up footprint while preserving plot size, facing, wall height & thickness.
 */
export function resetPlanToEmptyPlot(plan: ArchitecturalPlanDocument): ArchitecturalPlanDocument {
  return {
    ...plan,
    floors: plan.floors.map((f) => ({
      ...f,
      built_up_area: {
        ...f.built_up_area,
        spaces: [],
        custom_walls: [],
        stairs: [],
        columns: [],
      },
    })),
  }
}

