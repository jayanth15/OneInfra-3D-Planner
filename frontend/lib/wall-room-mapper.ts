import { makeId } from "./measurements"
import { roundHalf, roundQuarter, roundTenth } from "./plan-mutations"
import type {
  CustomWallSpec,
  FloorMaterial,
  FloorSpec,
  RoomType,
  SpaceSpec,
} from "./plan-types"
import { ROOM_TYPE_MAP } from "./room-catalog"

export interface DetectedWallZone {
  id: string
  x_ft: number
  z_ft: number
  width_ft: number
  length_ft: number
  area_sqft: number
  isExactRect: boolean
}

export interface MapRoomPreset {
  label: string
  type: RoomType
  material?: FloorMaterial
}

export const QUICK_MAP_ROOM_PRESETS: MapRoomPreset[] = [
  { label: "Living Hall", type: "living", material: "marble" },
  { label: "Mini Hall", type: "living", material: "vitrified" },
  { label: "Kitchen", type: "kitchen", material: "granite" },
  { label: "Dining Hall", type: "dining", material: "vitrified" },
  { label: "Master Bedroom", type: "bedroom", material: "wood" },
  { label: "Bedroom", type: "bedroom", material: "wood" },
  { label: "Bathroom", type: "bathroom", material: "ceramic" },
  { label: "Pooja Room", type: "pooja", material: "marble" },
  { label: "Study / WFH", type: "study", material: "wood" },
  { label: "Balcony", type: "balcony", material: "terrazzo" },
  { label: "Utility", type: "utility", material: "ceramic" },
  { label: "Car Parking", type: "parking", material: "concrete" },
  { label: "Sit-out", type: "sitout", material: "terrazzo" },
  { label: "Passage / Foyer", type: "passage", material: "vitrified" },
  { label: "Store Room", type: "store", material: "vitrified" },
]

interface AxisSegment {
  fixed: number
  a: number
  b: number
}

const AXIS_TOL = 0.3
const COORD_MERGE_TOL = 0.25

function mergeSortedCoords(raw: number[]): number[] {
  const sorted = [...raw].sort((a, b) => a - b)
  const out: number[] = []
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]) > COORD_MERGE_TOL) {
      out.push(roundQuarter(v))
    }
  }
  return out
}

function segmentCovers(segs: AxisSegment[], fixed: number, lo: number, hi: number): boolean {
  const targetLen = hi - lo
  if (targetLen < 0.05) return false

  // Gather all collinear segment sub-intervals overlapping [lo, hi]
  const intervals: Array<[number, number]> = []
  for (const s of segs) {
    if (Math.abs(s.fixed - fixed) > AXIS_TOL) continue
    const ovLo = Math.max(lo, s.a - AXIS_TOL)
    const ovHi = Math.min(hi, s.b + AXIS_TOL)
    if (ovHi > ovLo + 0.01) {
      intervals.push([ovLo, ovHi])
    }
  }
  if (intervals.length === 0) return false
  intervals.sort((p, q) => p[0] - q[0])

  let coveredEnd = intervals[0][0]
  if (coveredEnd > lo + 0.15) return false
  for (const [a, b] of intervals) {
    if (a > coveredEnd + 0.15) return false
    if (b > coveredEnd) coveredEnd = b
  }
  return coveredEnd >= hi - 0.15
}

/**
 * Detects enclosed rectangular/orthogonal regions bounded by drawn custom walls
 * (and existing room walls) that are not yet mapped to a named room/space.
 *
 * Uses exact planar grid subdivision + flood-fill from outside the wall graph,
 * so outer shells subdivided by interior partition walls automatically split
 * into individual mappable rooms (Living Hall, Mini Hall, Kitchen, etc.).
 */
export function detectEnclosedWallZones(floor: FloorSpec): DetectedWallZone[] {
  const bu = floor.built_up_area
  const customWalls = bu.custom_walls ?? []
  if (customWalls.length === 0) return []

  const hSegs: AxisSegment[] = []
  const vSegs: AxisSegment[] = []
  const rawX: number[] = []
  const rawZ: number[] = []

  const addSeg = (x1: number, z1: number, x2: number, z2: number) => {
    const dx = Math.abs(x2 - x1)
    const dz = Math.abs(z2 - z1)
    if (dx < 0.1 && dz < 0.1) return
    if (dz <= AXIS_TOL && dx >= 0.4) {
      const z = (z1 + z2) / 2
      const lo = Math.min(x1, x2)
      const hi = Math.max(x1, x2)
      hSegs.push({ fixed: z, a: lo, b: hi })
      rawX.push(lo, hi)
      rawZ.push(z)
    } else if (dx <= AXIS_TOL && dz >= 0.4) {
      const x = (x1 + x2) / 2
      const lo = Math.min(z1, z2)
      const hi = Math.max(z1, z2)
      vSegs.push({ fixed: x, a: lo, b: hi })
      rawX.push(x)
      rawZ.push(lo, hi)
    }
  }

  for (const cw of customWalls) {
    addSeg(cw.start.x_ft, cw.start.z_ft, cw.end.x_ft, cw.end.z_ft)
  }

  // Also include existing space perimeter edges so drawing 2 walls against an existing room encloses cleanly
  for (const sp of bu.spaces ?? []) {
    if (sp.type === "cutout") continue
    const x1 = sp.position.x_ft
    const z1 = sp.position.z_ft
    const x2 = x1 + sp.size.width_ft
    const z2 = z1 + sp.size.length_ft
    addSeg(x1, z1, x2, z1)
    addSeg(x1, z2, x2, z2)
    addSeg(x1, z1, x1, z2)
    addSeg(x2, z1, x2, z2)
  }

  const xs = mergeSortedCoords(rawX)
  const zs = mergeSortedCoords(rawZ)
  const cols = xs.length - 1
  const rows = zs.length - 1
  if (cols <= 0 || rows <= 0 || cols * rows > 4000) return []

  // Precompute wall barriers on horizontal and vertical cell edges
  // hBlocked[row][col] = barrier along z = zs[row], x in [xs[col], xs[col+1]]
  const hBlocked: boolean[][] = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols }, (_, c) => segmentCovers(hSegs, zs[r], xs[c], xs[c + 1]))
  )
  // vBlocked[row][col] = barrier along x = xs[col], z in [zs[row], zs[row+1]]
  const vBlocked: boolean[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) => segmentCovers(vSegs, xs[c], zs[r], zs[r + 1]))
  )

  // Flood-fill outside cells starting from boundary cells with an open outer border
  const outside: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false))
  const queue: Array<[number, number]> = []

  const enqueueOutside = (r: number, c: number) => {
    if (r < 0 || r >= rows || c < 0 || c >= cols || outside[r][c]) return
    outside[r][c] = true
    queue.push([r, c])
  }

  for (let c = 0; c < cols; c++) {
    if (!hBlocked[0][c]) enqueueOutside(0, c)
    if (!hBlocked[rows][c]) enqueueOutside(rows - 1, c)
  }
  for (let r = 0; r < rows; r++) {
    if (!vBlocked[r][0]) enqueueOutside(r, 0)
    if (!vBlocked[r][cols]) enqueueOutside(r, cols - 1)
  }

  let head = 0
  while (head < queue.length) {
    const [r, c] = queue[head++]
    if (r > 0 && !hBlocked[r][c]) enqueueOutside(r - 1, c)
    if (r + 1 < rows && !hBlocked[r + 1][c]) enqueueOutside(r + 1, c)
    if (c > 0 && !vBlocked[r][c]) enqueueOutside(r, c - 1)
    if (c + 1 < cols && !vBlocked[r][c + 1]) enqueueOutside(r, c + 1)
  }

  // Group remaining interior (enclosed) cells into connected regions
  const visited: boolean[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => outside[r][c])
  )
  const zones: DetectedWallZone[] = []

  for (let r0 = 0; r0 < rows; r0++) {
    for (let c0 = 0; c0 < cols; c0++) {
      if (visited[r0][c0]) continue
      const comp: Array<[number, number]> = []
      const q: Array<[number, number]> = [[r0, c0]]
      visited[r0][c0] = true
      let qi = 0
      while (qi < q.length) {
        const [r, c] = q[qi++]
        comp.push([r, c])
        const neighbors: Array<[number, number, boolean]> = [
          [r - 1, c, r > 0 && !hBlocked[r][c]],
          [r + 1, c, r + 1 < rows && !hBlocked[r + 1][c]],
          [r, c - 1, c > 0 && !vBlocked[r][c]],
          [r, c + 1, c + 1 < cols && !vBlocked[r][c + 1]],
        ]
        for (const [nr, nc, open] of neighbors) {
          if (open && !visited[nr][nc]) {
            visited[nr][nc] = true
            q.push([nr, nc])
          }
        }
      }

      let minC = cols
      let maxC = -1
      let minR = rows
      let maxR = -1
      let cellArea = 0
      for (const [r, c] of comp) {
        if (c < minC) minC = c
        if (c > maxC) maxC = c
        if (r < minR) minR = r
        if (r > maxR) maxR = r
        cellArea += (xs[c + 1] - xs[c]) * (zs[r + 1] - zs[r])
      }

      const x = roundQuarter(xs[minC])
      const z = roundQuarter(zs[minR])
      const w = roundQuarter(xs[maxC + 1] - xs[minC])
      const l = roundQuarter(zs[maxR + 1] - zs[minR])
      if (w < 2.0 || l < 2.0) continue

      const boxArea = w * l
      const isExactRect = Math.abs(cellArea - boxArea) <= 0.5

      // Skip zones already substantially covered by an existing SpaceSpec
      let coveredArea = 0
      for (const sp of bu.spaces ?? []) {
        const ox = Math.max(0, Math.min(x + w, sp.position.x_ft + sp.size.width_ft) - Math.max(x, sp.position.x_ft))
        const oz = Math.max(0, Math.min(z + l, sp.position.z_ft + sp.size.length_ft) - Math.max(z, sp.position.z_ft))
        coveredArea += ox * oz
      }
      if (coveredArea > boxArea * 0.45) continue

      zones.push({
        id: `zone_${x}_${z}_${w}_${l}`,
        x_ft: x,
        z_ft: z,
        width_ft: w,
        length_ft: l,
        area_sqft: roundTenth(boxArea),
        isExactRect,
      })
    }
  }

  return zones.sort((a, b) => a.z_ft - b.z_ft || a.x_ft - b.x_ft)
}

/**
 * Generates 4 clean editable exterior CustomWallSpecs matching the floor's built-up footprint,
 * letting users immediately draw partition walls inside and map enclosed areas as rooms.
 */
export function createOuterWallsFromFootprint(floor: FloorSpec): CustomWallSpec[] {
  const fp = floor.built_up_area.footprint
  const x1 = roundHalf(fp.x_ft)
  const z1 = roundHalf(fp.z_ft)
  const x2 = roundHalf(fp.x_ft + fp.width_ft)
  const z2 = roundHalf(fp.z_ft + fp.length_ft)
  const h = floor.default_wall_height_ft
  const t = floor.default_exterior_wall_thickness_in ?? 9

  return [
    {
      id: makeId("cw"),
      start: { x_ft: x1, z_ft: z1 },
      end: { x_ft: x2, z_ft: z1 },
      height_ft: h,
      thickness_in: t,
      kind: "exterior",
      doors: [],
      windows: [],
    },
    {
      id: makeId("cw"),
      start: { x_ft: x2, z_ft: z1 },
      end: { x_ft: x2, z_ft: z2 },
      height_ft: h,
      thickness_in: t,
      kind: "exterior",
      doors: [],
      windows: [],
    },
    {
      id: makeId("cw"),
      start: { x_ft: x2, z_ft: z2 },
      end: { x_ft: x1, z_ft: z2 },
      height_ft: h,
      thickness_in: t,
      kind: "exterior",
      doors: [],
      windows: [],
    },
    {
      id: makeId("cw"),
      start: { x_ft: x1, z_ft: z2 },
      end: { x_ft: x1, z_ft: z1 },
      height_ft: h,
      thickness_in: t,
      kind: "exterior",
      doors: [],
      windows: [],
    },
  ]
}

/**
 * Clamps doors and windows on a CustomWallSpec so they remain within the wall's length and height.
 */
export function clampWallOpenings(wall: CustomWallSpec): CustomWallSpec {
  const len = Math.hypot(wall.end.x_ft - wall.start.x_ft, wall.end.z_ft - wall.start.z_ft)
  if (len < 0.25) return wall

  const clampOp = <T extends { offset_ft: number; width_ft: number; height_ft: number }>(op: T): T => {
    const safeW = Math.min(op.width_ft, Math.max(0.75, roundQuarter(len - 0.25)))
    const half = safeW / 2
    const safeOff = Math.max(
      Math.min(len / 2, half),
      Math.min(Math.max(len / 2, len - half), op.offset_ft)
    )
    const safeH = Math.min(op.height_ft, Math.max(1, wall.height_ft))
    return {
      ...op,
      width_ft: roundQuarter(safeW),
      offset_ft: roundQuarter(safeOff),
      height_ft: roundQuarter(safeH),
    }
  }

  return {
    ...wall,
    doors: (wall.doors ?? []).map(clampOp),
    windows: (wall.windows ?? []).map((w) => {
      const base = clampOp(w)
      const safeSill = Math.min(w.sill_height_ft, Math.max(0, wall.height_ft - base.height_ft))
      return { ...base, sill_height_ft: roundQuarter(safeSill) }
    }),
  }
}

/**
 * Sets a custom wall's exact length along its current direction (keeping start point fixed),
 * clamped inside plot bounds, and keeps attached openings within the updated length.
 */
export function setCustomWallLength(
  wall: CustomWallSpec,
  nextLengthFt: number,
  plotW: number,
  plotL: number
): CustomWallSpec {
  const dx = wall.end.x_ft - wall.start.x_ft
  const dz = wall.end.z_ft - wall.start.z_ft
  const curLen = Math.hypot(dx, dz)
  const ux = curLen > 0.01 ? dx / curLen : 1
  const uz = curLen > 0.01 ? dz / curLen : 0
  const safeLen = Math.max(0.5, nextLengthFt)
  const nx = Math.max(0, Math.min(plotW, roundQuarter(wall.start.x_ft + ux * safeLen)))
  const nz = Math.max(0, Math.min(plotL, roundQuarter(wall.start.z_ft + uz * safeLen)))
  return clampWallOpenings({
    ...wall,
    end: { x_ft: nx, z_ft: nz },
  })
}

/**
 * Creates a clean SpaceSpec mapped to a detected enclosed wall zone and expands
 * the floor's built-up footprint if needed so validation passes cleanly.
 */
export function buildMappedSpaceForZone(
  floor: FloorSpec,
  zone: DetectedWallZone,
  opts: {
    name: string
    type: RoomType
    floor_material?: FloorMaterial
    ceiling_height_ft?: number | null
  },
  plotW: number,
  plotL: number
): { space: SpaceSpec; nextFloor: FloorSpec } {
  const meta = ROOM_TYPE_MAP[opts.type] ?? ROOM_TYPE_MAP.custom
  const baseName = opts.name.trim() || meta.label
  const existingNames = new Set(floor.built_up_area.spaces.map((s) => s.name.toLowerCase()))
  let finalName = baseName
  let suffix = 2
  while (existingNames.has(finalName.toLowerCase())) {
    finalName = `${baseName} ${suffix++}`
  }

  const space: SpaceSpec = {
    id: makeId(opts.type),
    name: finalName,
    type: opts.type,
    position: { x_ft: zone.x_ft, z_ft: zone.z_ft },
    size: { width_ft: zone.width_ft, length_ft: zone.length_ft },
    area_sqft: roundTenth(zone.width_ft * zone.length_ft),
    ceiling_height_ft:
      opts.ceiling_height_ft ??
      (opts.type === "balcony" || opts.type === "terrace" ? 3.5 : floor.default_wall_height_ft),
    floor_material: opts.floor_material ?? meta.defaultMaterial,
    include_in_carpet: meta.defaultIncludeInCarpet,
    show_label: true,
    doors: [],
    windows: [],
    furniture: [],
  }

  // Expand built_up_area.footprint cleanly if the wall-enclosed room extends beyond it (within plot)
  const fp = floor.built_up_area.footprint
  const minX = Math.max(0, Math.min(fp.x_ft, zone.x_ft))
  const minZ = Math.max(0, Math.min(fp.z_ft, zone.z_ft))
  const maxX = Math.min(plotW, Math.max(fp.x_ft + fp.width_ft, zone.x_ft + zone.width_ft))
  const maxZ = Math.min(plotL, Math.max(fp.z_ft + fp.length_ft, zone.z_ft + zone.length_ft))

  const nextFloor: FloorSpec = {
    ...floor,
    built_up_area: {
      ...floor.built_up_area,
      footprint: {
        x_ft: roundQuarter(minX),
        z_ft: roundQuarter(minZ),
        width_ft: roundQuarter(Math.max(4, maxX - minX)),
        length_ft: roundQuarter(Math.max(4, maxZ - minZ)),
      },
      spaces: [...floor.built_up_area.spaces, space],
    },
  }

  return { space, nextFloor }
}
