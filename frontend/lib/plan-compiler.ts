import { makeId } from "./measurements"
import { FURNITURE_MAP } from "./room-catalog"
import type {
  ArchitecturalPlanDocument,
  CompiledColumn,
  CompiledFloor,
  CompiledFurniture,
  CompiledOpening,
  CompiledRoom,
  CompiledStair,
  CompiledWall,
  FloorSpec,
  PlanAreaSummary,
  Side,
  SpaceSpec,
  WallKind,
} from "./plan-types"

const PARAPET_TYPES = new Set(["balcony", "terrace"])
const NO_WALL_TYPES = new Set(["cutout"])
const OPEN_CONNECTION_PAIRS = new Set([
  "dining|living",
  "living|passage",
  "dining|passage",
  "living|staircase",
  "dining|staircase",
  "passage|staircase",
  "living|sitout",
  "passage|sitout",
  "kitchen|living",
  "dining|kitchen",
  "parking|passage",
])

function roundQ(v: number): number {
  return Math.round(v * 4) / 4
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

function effHeight(sp: SpaceSpec, floor: FloorSpec): number {
  if (typeof sp.ceiling_height_ft === "number") return sp.ceiling_height_ft
  if (PARAPET_TYPES.has(sp.type)) return 3.5
  return floor.default_wall_height_ft
}

function classifyEdge(
  a: SpaceSpec | null,
  b: SpaceSpec | null,
  floor: FloorSpec
): { kind: WallKind; thicknessFt: number; heightFt: number; spaceIds: string[] } | null {
  const ra = a && !NO_WALL_TYPES.has(a.type) && a.floor_material !== "grass" ? a : null
  const rb = b && !NO_WALL_TYPES.has(b.type) && b.floor_material !== "grass" ? b : null
  if (!ra && !rb) return null
  if (ra && rb && ra.id === rb.id) return null

  const extDefault = floor.default_exterior_wall_thickness_in ?? 9
  const intDefault = floor.default_interior_wall_thickness_in ?? 4.5

  if (!ra || !rb) {
    const sp = (ra ?? rb)!
    if (sp.type === "parking" || sp.type === "sitout") return null
    if (PARAPET_TYPES.has(sp.type)) {
      return { kind: "parapet", thicknessFt: (sp.wall_thickness_in ?? Math.min(6, extDefault)) / 12, heightFt: effHeight(sp, floor), spaceIds: [sp.id] }
    }
    return { kind: "exterior", thicknessFt: (sp.wall_thickness_in ?? extDefault) / 12, heightFt: effHeight(sp, floor), spaceIds: [sp.id] }
  }

  const h = Math.max(effHeight(ra, floor), effHeight(rb, floor))
  const spaceIds = [ra.id, rb.id]
  if ((ra.type === "parking" || ra.type === "sitout") && (rb.type === "parking" || rb.type === "sitout")) {
    return null
  }
  if (ra.type === "parking" || ra.type === "sitout" || rb.type === "parking" || rb.type === "sitout") {
    const other = ra.type === "parking" || ra.type === "sitout" ? rb : ra
    if (PARAPET_TYPES.has(other.type)) return { kind: "parapet", thicknessFt: 0.5, heightFt: effHeight(other, floor), spaceIds }
    return { kind: "exterior", thicknessFt: (other.wall_thickness_in ?? extDefault) / 12, heightFt: effHeight(other, floor), spaceIds }
  }
  if (PARAPET_TYPES.has(ra.type) && PARAPET_TYPES.has(rb.type)) return null
  if (PARAPET_TYPES.has(ra.type) || PARAPET_TYPES.has(rb.type)) {
    const inside = PARAPET_TYPES.has(ra.type) ? rb : ra
    return { kind: "exterior", thicknessFt: (inside.wall_thickness_in ?? extDefault) / 12, heightFt: effHeight(inside, floor), spaceIds }
  }
  if (OPEN_CONNECTION_PAIRS.has(pairKey(ra.type, rb.type))) return null

  const thickIn = Math.min(ra.wall_thickness_in ?? intDefault, rb.wall_thickness_in ?? intDefault)
  return { kind: "interior", thicknessFt: thickIn / 12, heightFt: h, spaceIds }
}

export function compileFloor(floor: FloorSpec): CompiledFloor {
  const bu = floor.built_up_area
  // Traced rooms supply finishes and labels only. The drawing defines the walls.
  const spaces = floor.traced ? [] : (bu.spaces ?? []).filter((s) => !NO_WALL_TYPES.has(s.type) && s.floor_material !== "grass")

  const rooms: CompiledRoom[] = (bu.spaces ?? []).map((sp) => ({
    id: sp.id,
    name: sp.name,
    type: sp.type,
    x: sp.position.x_ft,
    z: sp.position.z_ft,
    width_ft: sp.size.width_ft,
    length_ft: sp.size.length_ft,
    ceiling_height_ft: effHeight(sp, floor),
    floor_material: sp.floor_material,
    color: sp.color,
    include_in_carpet: sp.include_in_carpet ?? true,
    show_label: sp.show_label ?? true,
    is_cutout: sp.type === "cutout",
    double_height: Boolean(sp.double_height),
  }))

  const xSet = new Set<number>()
  const zSet = new Set<number>()
  for (const s of spaces) {
    xSet.add(roundQ(s.position.x_ft))
    xSet.add(roundQ(s.position.x_ft + s.size.width_ft))
    zSet.add(roundQ(s.position.z_ft))
    zSet.add(roundQ(s.position.z_ft + s.size.length_ft))
  }
  const xs = Array.from(xSet).sort((a, b) => a - b)
  const zs = Array.from(zSet).sort((a, b) => a - b)

  const cover = (px: number, pz: number): SpaceSpec | null =>
    spaces.find(
      (s) =>
        px >= s.position.x_ft - 1e-4 &&
        px <= s.position.x_ft + s.size.width_ft + 1e-4 &&
        pz >= s.position.z_ft - 1e-4 &&
        pz <= s.position.z_ft + s.size.length_ft + 1e-4
    ) ?? null

  type RawSeg = {
    fixed: number
    start: number
    end: number
    kind: WallKind
    thicknessFt: number
    heightFt: number
    spaceIds: string[]
  }

  const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i])

  const rawH: RawSeg[] = []
  for (const z of zs) {
    for (let i = 0; i < xs.length - 1; i++) {
      const x1 = xs[i]
      const x2 = xs[i + 1]
      if (x2 - x1 < 0.25) continue
      const spec = classifyEdge(cover((x1 + x2) / 2, z - 0.1), cover((x1 + x2) / 2, z + 0.1), floor)
      if (!spec) continue
      const last = rawH[rawH.length - 1]
      if (
        last &&
        Math.abs(last.fixed - z) < 1e-4 &&
        Math.abs(last.end - x1) < 1e-4 &&
        last.kind === spec.kind &&
        Math.abs(last.thicknessFt - spec.thicknessFt) < 1e-4 &&
        Math.abs(last.heightFt - spec.heightFt) < 1e-4 &&
        sameIds(last.spaceIds, spec.spaceIds)
      ) {
        last.end = x2
      } else {
        rawH.push({ fixed: z, start: x1, end: x2, ...spec })
      }
    }
  }

  const rawV: RawSeg[] = []
  for (const x of xs) {
    for (let j = 0; j < zs.length - 1; j++) {
      const z1 = zs[j]
      const z2 = zs[j + 1]
      if (z2 - z1 < 0.25) continue
      const spec = classifyEdge(cover(x - 0.1, (z1 + z2) / 2), cover(x + 0.1, (z1 + z2) / 2), floor)
      if (!spec) continue
      const last = rawV[rawV.length - 1]
      if (
        last &&
        Math.abs(last.fixed - x) < 1e-4 &&
        Math.abs(last.end - z1) < 1e-4 &&
        last.kind === spec.kind &&
        Math.abs(last.thicknessFt - spec.thicknessFt) < 1e-4 &&
        Math.abs(last.heightFt - spec.heightFt) < 1e-4 &&
        sameIds(last.spaceIds, spec.spaceIds)
      ) {
        last.end = z2
      } else {
        rawV.push({ fixed: x, start: z1, end: z2, ...spec })
      }
    }
  }

  // Subtract intervals covered by collinear user-drawn CustomWallSpecs so drawing custom walls
  // and mapping enclosed rooms never creates duplicate overlapping walls or 3D Z-fighting.
  const customHIntervals: Array<{ z: number; a: number; b: number }> = []
  const customVIntervals: Array<{ x: number; a: number; b: number }> = []
  for (const cw of bu.custom_walls ?? []) {
    if (Math.abs(cw.start.z_ft - cw.end.z_ft) <= 0.15) {
      customHIntervals.push({
        z: (cw.start.z_ft + cw.end.z_ft) / 2,
        a: Math.min(cw.start.x_ft, cw.end.x_ft),
        b: Math.max(cw.start.x_ft, cw.end.x_ft),
      })
    } else if (Math.abs(cw.start.x_ft - cw.end.x_ft) <= 0.15) {
      customVIntervals.push({
        x: (cw.start.x_ft + cw.end.x_ft) / 2,
        a: Math.min(cw.start.z_ft, cw.end.z_ft),
        b: Math.max(cw.start.z_ft, cw.end.z_ft),
      })
    }
  }

  const subtractCovered = (
    start: number,
    end: number,
    blockers: Array<{ a: number; b: number }>
  ): Array<[number, number]> => {
    let rem: Array<[number, number]> = [[start, end]]
    for (const blk of blockers) {
      const next: Array<[number, number]> = []
      for (const [lo, hi] of rem) {
        if (blk.b <= lo + 0.05 || blk.a >= hi - 0.05) {
          next.push([lo, hi])
        } else {
          if (blk.a > lo + 0.05) next.push([lo, blk.a])
          if (blk.b < hi - 0.05) next.push([blk.b, hi])
        }
      }
      rem = next
      if (rem.length === 0) break
    }
    return rem.filter(([lo, hi]) => hi - lo >= 0.5)
  }

  const walls: CompiledWall[] = []
  for (const s of rawH) {
    if (s.end - s.start < 0.5) continue
    const matching = customHIntervals.filter((c) => Math.abs(c.z - s.fixed) <= 0.15)
    for (const [a, b] of subtractCovered(s.start, s.end, matching)) {
      walls.push({
        id: makeId("wall"),
        x1: a,
        z1: s.fixed,
        x2: b,
        z2: s.fixed,
        thickness_ft: s.thicknessFt,
        height_ft: s.heightFt,
        kind: s.kind,
        space_ids: s.spaceIds,
      })
    }
  }
  for (const s of rawV) {
    if (s.end - s.start < 0.5) continue
    const matching = customVIntervals.filter((c) => Math.abs(c.x - s.fixed) <= 0.15)
    for (const [a, b] of subtractCovered(s.start, s.end, matching)) {
      walls.push({
        id: makeId("wall"),
        x1: s.fixed,
        z1: a,
        x2: s.fixed,
        z2: b,
        thickness_ft: s.thicknessFt,
        height_ft: s.heightFt,
        kind: s.kind,
        space_ids: s.spaceIds,
      })
    }
  }

  const openings: CompiledOpening[] = []

  // Register custom walls & their direct openings first so room-level openings can also attach cleanly
  for (const cw of bu.custom_walls ?? []) {
    walls.push({
      id: cw.id,
      x1: cw.start.x_ft,
      z1: cw.start.z_ft,
      x2: cw.end.x_ft,
      z2: cw.end.z_ft,
      thickness_ft: cw.thickness_in / 12,
      height_ft: cw.height_ft,
      kind: cw.kind,
      color: cw.color,
      space_ids: [],
    })
    for (const d of cw.doors ?? []) {
      openings.push({
        id: d.id,
        wall_id: cw.id,
        kind: d.kind,
        offset_ft: d.offset_ft,
        width_ft: d.width_ft,
        height_ft: d.height_ft,
        sill_height_ft: 0,
        swing: d.swing ?? "in",
      })
    }
    for (const w of cw.windows ?? []) {
      openings.push({
        id: w.id,
        wall_id: cw.id,
        kind: w.kind,
        offset_ft: w.offset_ft,
        width_ft: w.width_ft,
        height_ft: w.height_ft,
        sill_height_ft: w.sill_height_ft,
        swing: "in",
      })
    }
  }

  const attach = (
    sp: SpaceSpec,
    side: Side,
    op: { id: string; kind: CompiledOpening["kind"]; offset_ft: number; width_ft: number; height_ft: number; sill_height_ft: number; swing?: "in" | "out" | "left" | "right" }
  ) => {
    let px = sp.position.x_ft
    let pz = sp.position.z_ft
    const horiz = side === "N" || side === "S"
    if (side === "N") {
      px += op.offset_ft
    } else if (side === "S") {
      px += op.offset_ft
      pz += sp.size.length_ft
    } else if (side === "W") {
      pz += op.offset_ft
    } else {
      px += sp.size.width_ft
      pz += op.offset_ft
    }

    for (const w of walls) {
      if (horiz && Math.abs(w.z1 - w.z2) < 0.15 && Math.abs((w.z1 + w.z2) / 2 - pz) < 0.18) {
        const minX = Math.min(w.x1, w.x2)
        const maxX = Math.max(w.x1, w.x2)
        if (px >= minX - 0.1 && px <= maxX + 0.1) {
          const offsetFromStart = w.x2 >= w.x1 ? px - w.x1 : w.x1 - px
          openings.push({
            id: op.id,
            wall_id: w.id,
            kind: op.kind,
            offset_ft: Math.max(0, offsetFromStart),
            width_ft: op.width_ft,
            height_ft: op.height_ft,
            sill_height_ft: op.sill_height_ft,
            swing: op.swing ?? "in",
          })
          return
        }
      }
      if (!horiz && Math.abs(w.x1 - w.x2) < 0.15 && Math.abs((w.x1 + w.x2) / 2 - px) < 0.18) {
        const minZ = Math.min(w.z1, w.z2)
        const maxZ = Math.max(w.z1, w.z2)
        if (pz >= minZ - 0.1 && pz <= maxZ + 0.1) {
          const offsetFromStart = w.z2 >= w.z1 ? pz - w.z1 : w.z1 - pz
          openings.push({
            id: op.id,
            wall_id: w.id,
            kind: op.kind,
            offset_ft: Math.max(0, offsetFromStart),
            width_ft: op.width_ft,
            height_ft: op.height_ft,
            sill_height_ft: op.sill_height_ft,
            swing: op.swing ?? "in",
          })
          return
        }
      }
    }
  }

  for (const sp of spaces) {
    for (const d of sp.doors ?? []) {
      attach(sp, d.wall, {
        id: d.id,
        kind: d.kind,
        offset_ft: d.offset_ft,
        width_ft: d.width_ft,
        height_ft: d.height_ft,
        sill_height_ft: 0,
        swing: d.swing,
      })
    }
    for (const w of sp.windows ?? []) {
      attach(sp, w.wall, {
        id: w.id,
        kind: w.kind,
        offset_ft: w.offset_ft,
        width_ft: w.width_ft,
        height_ft: w.height_ft,
        sill_height_ft: w.sill_height_ft,
      })
    }
  }

  const furniture: CompiledFurniture[] = []
  for (const sp of bu.spaces ?? []) {
    for (const fn of sp.furniture ?? []) {
      const cat = FURNITURE_MAP[fn.kind]
      const ceilingH = sp.ceiling_height_ft ?? floor.default_wall_height_ft
      const rawMount = fn.mount_height_ft ?? cat?.defaultMountHeightFt ?? 0
      // For ceiling-mounted fixtures, keep neatly below actual room ceiling
      const safeMount =
        cat?.mountType === "ceiling" && fn.mount_height_ft == null
          ? Math.max(5.5, ceilingH - fn.height_ft)
          : Math.max(0, rawMount)
      furniture.push({
        id: fn.id,
        space_id: sp.id,
        kind: fn.kind,
        x: sp.position.x_ft + fn.x_ft,
        z: sp.position.z_ft + fn.z_ft,
        width_ft: fn.width_ft,
        depth_ft: fn.depth_ft,
        height_ft: fn.height_ft,
        mount_height_ft: safeMount,
        rotation_deg: fn.rotation_deg ?? 0,
        label: fn.label,
      })
    }
  }

  const stairs: CompiledStair[] = (bu.stairs ?? []).map((st) => ({
    id: st.id,
    x: st.position.x_ft,
    z: st.position.z_ft,
    width_ft: st.size.width_ft,
    length_ft: st.size.length_ft,
    direction: st.direction,
    style: st.style,
    steps: st.steps,
  }))

  const columns: CompiledColumn[] = (bu.columns ?? []).map((c) => ({
    id: c.id,
    x: c.position.x_ft,
    z: c.position.z_ft,
    width_ft: c.width_in / 12,
    depth_ft: c.depth_in / 12,
  }))

  return {
    id: floor.id,
    name: floor.name,
    level_index: floor.level_index,
    default_wall_height_ft: floor.default_wall_height_ft,
    slab_thickness_ft: floor.slab_thickness_ft,
    footprint: bu.footprint,
    rooms,
    walls,
    openings,
    stairs,
    furniture,
    columns,
  }
}

export function compilePlan(plan: ArchitecturalPlanDocument): CompiledFloor[] {
  return (plan.floors ?? []).map(compileFloor)
}

export function computePlanAreasClient(plan: ArchitecturalPlanDocument): PlanAreaSummary {
  const plotSqFt = Math.round(plan.plot.width_ft * plan.plot.length_ft * 10) / 10
  let totalCarpet = 0
  let totalBuiltup = 0
  let totalBalcony = 0
  let totalParking = 0
  let groundFp = 0

  const floors = (plan.floors ?? []).map((floor, idx) => {
    const bu = floor.built_up_area
    const fpArea = bu.footprint.width_ft * bu.footprint.length_ft
    if (idx === 0) groundFp = fpArea

    let carpet = 0
    let balcony = 0
    let parking = 0
    let enclosed = 0
    for (const sp of bu.spaces ?? []) {
      if (sp.type === "cutout" || sp.floor_material === "grass") continue
      const area = sp.size.width_ft * sp.size.length_ft
      if (sp.type === "balcony" || sp.type === "terrace") balcony += area
      else if (sp.type === "parking" || sp.type === "sitout") parking += area
      else if (sp.include_in_carpet) {
        carpet += area
        enclosed += area
      } else {
        enclosed += area
      }
    }
    const wallAllow = (bu.custom_walls ?? []).reduce((sum, cw) => {
      if (cw.kind === "parapet") return sum
      return sum + Math.hypot(cw.end.x_ft - cw.start.x_ft, cw.end.z_ft - cw.start.z_ft) * (cw.thickness_in / 12) * 0.65
    }, 0)
    const builtUp = enclosed + (wallAllow > 0 ? wallAllow : enclosed * 0.12) + balcony * 0.5 + parking * 0.5 || fpArea

    totalCarpet += carpet
    totalBuiltup += builtUp
    totalBalcony += balcony
    totalParking += parking
    return {
      floor_id: floor.id,
      name: floor.name,
      footprint_sqft: Math.round(fpArea * 10) / 10,
      carpet_sqft: Math.round(carpet * 10) / 10,
      balcony_sqft: Math.round(balcony * 10) / 10,
      parking_sqft: Math.round(parking * 10) / 10,
      built_up_sqft: Math.round(builtUp * 10) / 10,
    }
  })

  return {
    plot_sqft: plotSqFt,
    road_width_ft: plan.plot.road.width_ft,
    road_length_ft: plan.plot.road.length_ft,
    total_carpet_sqft: Math.round(totalCarpet * 10) / 10,
    total_built_up_sqft: Math.round(totalBuiltup * 10) / 10,
    total_balcony_sqft: Math.round(totalBalcony * 10) / 10,
    total_parking_sqft: Math.round(totalParking * 10) / 10,
    open_setback_sqft: Math.round(Math.max(0, plotSqFt - groundFp) * 10) / 10,
    floors,
  }
}
