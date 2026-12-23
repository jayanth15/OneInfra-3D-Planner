import type {
  ArchitecturalPlanDocument,
  CompiledFloor,
  CompiledOpening,
  CompiledRoom,
  CompiledWall,
} from "./plan-types"
import { sectionalLayout } from "./lounge-layout"

export const WALK_EYE_HEIGHT_FT = 5.5
export const WALK_PLAYER_RADIUS_FT = 0.85

export interface WallCollider {
  x1: number
  z1: number
  x2: number
  z2: number
  halfThickness: number
}

export interface WalkthroughSpawn {
  x: number
  z: number
  yawRad: number
  pitchRad: number
  floorIndex: number
  label: string
}

export interface WalkBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

/**
 * Computes Three.js YXZ Euler yaw (radians) so the camera faces from (fromX, fromZ) toward (toX, toZ).
 * With Three.js camera forward = (-sin(yaw), 0, -cos(yaw)), yaw = atan2(-dx, -dz).
 */
export function yawLookingAt(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX
  const dz = toZ - fromZ
  if (dx * dx + dz * dz < 1e-6) return 0
  return Math.atan2(-dx, -dz)
}

function isPassableDoorway(op: CompiledOpening): boolean {
  const isDoorLike =
    op.kind === "door" ||
    op.kind === "open_door" ||
    op.kind === "double_door" ||
    op.kind === "open_double_door" ||
    op.kind === "sliding_door" ||
    op.kind === "bifold_door" ||
    op.kind === "pocket_door" ||
    op.kind === "french_door" ||
    op.kind === "pivot_door" ||
    op.kind === "arch"
  return isDoorLike && op.sill_height_ft < 0.75 && op.height_ft >= 5.0
}

/**
 * Extracts solid 2D wall collider segments for a compiled floor,
 * carving out passable doorway/arch gaps so the user can walk cleanly through doors.
 */
export function buildFloorWallColliders(
  compiled: CompiledFloor,
  plan?: ArchitecturalPlanDocument,
  includePlotBoundary = false
): WallCollider[] {
  const colliders: WallCollider[] = []
  const openingsByWall = new Map<string, CompiledOpening[]>()
  for (const op of compiled.openings) {
    const list = openingsByWall.get(op.wall_id) ?? []
    list.push(op)
    openingsByWall.set(op.wall_id, list)
  }

  for (const wall of compiled.walls) {
    // Low parapets are still barriers on balconies/terraces so users don't walk off edges
    if (wall.height_ft < 1.5) continue
    const dx = wall.x2 - wall.x1
    const dz = wall.z2 - wall.z1
    const length = Math.hypot(dx, dz)
    if (length < 0.1) continue

    const ux = dx / length
    const uz = dz / length
    const halfT = Math.max(0.22, wall.thickness_ft / 2)

    const doorGaps = (openingsByWall.get(wall.id) ?? [])
      .filter(isPassableDoorway)
      .map((op) => {
        // Give a tiny extra clearance so 3' doors feel effortless to walk through
        const halfW = op.width_ft / 2 + 0.08
        return {
          left: Math.max(0, op.offset_ft - halfW),
          right: Math.min(length, op.offset_ft + halfW),
        }
      })
      .filter((g) => g.right > g.left + 0.1)
      .sort((a, b) => a.left - b.left)

    let cursor = 0
    for (const gap of doorGaps) {
      if (gap.left > cursor + 0.12) {
        colliders.push({
          x1: wall.x1 + ux * cursor,
          z1: wall.z1 + uz * cursor,
          x2: wall.x1 + ux * gap.left,
          z2: wall.z1 + uz * gap.left,
          halfThickness: halfT,
        })
      }
      cursor = Math.max(cursor, gap.right)
    }

    if (length - cursor > 0.12) {
      colliders.push({
        x1: wall.x1 + ux * cursor,
        z1: wall.z1 + uz * cursor,
        x2: wall.x2,
        z2: wall.z2,
        halfThickness: halfT,
      })
    }
  }

  // Optional ground-level compound walls (excluding the open road side so you can walk in from the street)
  if (includePlotBoundary && plan && plan.plot.boundary_wall_height_ft > 1.5) {
    const pw = plan.plot.width_ft
    const pl = plan.plot.length_ft
    const roadSide = plan.plot.road.side
    if (roadSide !== "N") {
      colliders.push({ x1: 0, z1: 0, x2: pw, z2: 0, halfThickness: 0.3 })
    }
    if (roadSide !== "S") {
      colliders.push({ x1: 0, z1: pl, x2: pw, z2: pl, halfThickness: 0.3 })
    }
    if (roadSide !== "W") {
      colliders.push({ x1: 0, z1: 0, x2: 0, z2: pl, halfThickness: 0.3 })
    }
    if (roadSide !== "E") {
      colliders.push({ x1: pw, z1: 0, x2: pw, z2: pl, halfThickness: 0.3 })
    }
  }

  return colliders
}

function closestPointOnSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): { cx: number; cz: number } {
  const vx = x2 - x1
  const vz = z2 - z1
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-8) return { cx: x1, cz: z1 }
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (pz - z1) * vz) / lenSq))
  return { cx: x1 + vx * t, cz: z1 + vz * t }
}

/**
 * Resolves 2D circle-vs-wall-capsule movement with smooth wall sliding and plot boundary clamping.
 */
export function resolveWalkMovement(
  curX: number,
  curZ: number,
  targetX: number,
  targetZ: number,
  colliders: WallCollider[],
  enableCollision: boolean,
  bounds: WalkBounds,
  playerRadius = WALK_PLAYER_RADIUS_FT
): { x: number; z: number } {
  let x = Math.max(bounds.minX, Math.min(bounds.maxX, targetX))
  let z = Math.max(bounds.minZ, Math.min(bounds.maxZ, targetZ))

  if (!enableCollision || colliders.length === 0) {
    return { x, z }
  }

  // Sub-step large deltas so fast frames never tunnel through thin interior walls
  const totalDx = x - curX
  const totalDz = z - curZ
  const totalDist = Math.hypot(totalDx, totalDz)
  const steps = Math.max(1, Math.min(6, Math.ceil(totalDist / 0.45)))

  let px = curX
  let pz = curZ
  for (let s = 1; s <= steps; s++) {
    px += totalDx / steps
    pz += totalDz / steps

    for (let iter = 0; iter < 3; iter++) {
      let pushed = false
      for (const col of colliders) {
        const minDist = playerRadius + col.halfThickness
        // Fast AABB reject
        const minSegX = Math.min(col.x1, col.x2) - minDist
        const maxSegX = Math.max(col.x1, col.x2) + minDist
        const minSegZ = Math.min(col.z1, col.z2) - minDist
        const maxSegZ = Math.max(col.z1, col.z2) + minDist
        if (px < minSegX || px > maxSegX || pz < minSegZ || pz > maxSegZ) continue

        const { cx, cz } = closestPointOnSegment(px, pz, col.x1, col.z1, col.x2, col.z2)
        const dx = px - cx
        const dz = pz - cz
        const distSq = dx * dx + dz * dz
        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq)
          if (dist > 1e-5) {
            const push = minDist - dist
            px += (dx / dist) * push
            pz += (dz / dist) * push
          } else {
            // Exactly on centerline: push perpendicular to wall segment
            const wx = col.x2 - col.x1
            const wz = col.z2 - col.z1
            const wLen = Math.hypot(wx, wz) || 1
            px += (-wz / wLen) * minDist
            pz += (wx / wLen) * minDist
          }
          pushed = true
        }
      }
      if (!pushed) break
    }
  }

  x = Math.max(bounds.minX, Math.min(bounds.maxX, px))
  z = Math.max(bounds.minZ, Math.min(bounds.maxZ, pz))
  return { x, z }
}

/**
 * Returns the room currently containing world point (x, z), preferring smaller rooms when nested.
 */
export function findRoomAtPosition(compiled: CompiledFloor | undefined, x: number, z: number): CompiledRoom | null {
  if (!compiled) return null
  let best: CompiledRoom | null = null
  let bestArea = Infinity
  for (const room of compiled.rooms) {
    if (
      x >= room.x &&
      x <= room.x + room.width_ft &&
      z >= room.z &&
      z <= room.z + room.length_ft
    ) {
      const area = room.width_ft * room.length_ft
      if (area < bestArea) {
        best = room
        bestArea = area
      }
    }
  }
  return best
}

/**
 * Computes a comfortable human eye-level spawn inside a specific room,
 * standing slightly back from center so the viewer gets a wide first glance of the room.
 */
export function computeRoomSpawn(
  room: CompiledRoom,
  compiled: CompiledFloor,
  floorIndex: number
): WalkthroughSpawn {
  const cx = room.x + room.width_ft / 2
  const cz = room.z + room.length_ft / 2

  // Approach furnished rooms from an unoccupied position facing the main piece.
  const furniture = compiled.furniture.filter((item) => item.space_id === room.id && item.mount_height_ft < 5)
  const focusKinds = ["bed_king", "sofa_l", "sofa_3", "dining_4", "dining_6", "pooja_mandir", "kitchen_counter", "washbasin", "bathtub"]
  const focus = furniture.find((item) => focusKinds.includes(item.kind))
  if (focus && room.width_ft > 4 && room.length_ft > 4) {
    const front = focus.kind === "sofa_l" ? -sectionalLayout(focus, furniture).back : 1
    const angle = focus.rotation_deg * Math.PI / 180
    const candidates = [-1, -.55, 0, .55, 1].flatMap((sx) =>
      [-1, -.55, 0, .55, 1].map((sz) => ({
        x: Math.max(room.x + 1.2, Math.min(room.x + room.width_ft - 1.2, cx + sx * (room.width_ft / 2 - 1.4))),
        z: Math.max(room.z + 1.2, Math.min(room.z + room.length_ft - 1.2, cz + sz * (room.length_ft / 2 - 1.4))),
      }))
    )
    const score = ({ x, z }: { x: number; z: number }) => {
      const dx = x - focus.x
      const dz = z - focus.z
      const distance = Math.hypot(dx, dz)
      if (focus.kind.startsWith("dining_")) return distance
      // rotation_deg is clockwise in plan; the renderer negates it around Y.
      const localX = dx * Math.cos(angle) + dz * Math.sin(angle)
      const localZ = dz * Math.cos(angle) - dx * Math.sin(angle)
      return distance + front * localZ - 0.8 * Math.abs(localX)
    }
    const spot = candidates.sort((a, b) => score(b) - score(a)).find(({ x, z }) =>
      furniture.every((item) => {
        const a = item.rotation_deg * Math.PI / 180
        const dx = x - item.x
        const dz = z - item.z
        const localX = dx * Math.cos(a) + dz * Math.sin(a)
        const localZ = dz * Math.cos(a) - dx * Math.sin(a)
        return Math.abs(localX) > item.width_ft / 2 + 0.9 || Math.abs(localZ) > item.depth_ft / 2 + 0.9
      })
    )
    if (spot) {
      const distance = Math.hypot(spot.x - focus.x, spot.z - focus.z)
      const targetHeight = focus.kind.startsWith("dining_") ? focus.height_ft
        : focus.kind === "pooja_mandir" ? focus.height_ft * 0.56
        : focus.kind === "kitchen_counter" ? 4.4
        : focus.kind === "washbasin" ? 3.9
        : focus.kind === "bathtub" ? 1.4 : 1.4
      return {
        ...spot,
        yawRad: yawLookingAt(spot.x, spot.z, focus.x, focus.z),
        pitchRad: -Math.min(0.63, Math.atan2(WALK_EYE_HEIGHT_FT - targetHeight, distance)),
        floorIndex,
        label: room.name,
      }
    }
  }

  // Look along the room's longest axis for the best architectural composition
  let spawnX = cx
  let spawnZ = cz
  let lookX = cx
  let lookZ = cz - 4

  if (room.width_ft >= room.length_ft && room.width_ft >= 7) {
    const offset = Math.min(room.width_ft * 0.22, 3.5)
    spawnX = cx - offset
    lookX = cx + offset
    lookZ = cz
  } else if (room.length_ft >= 7) {
    const offset = Math.min(room.length_ft * 0.22, 3.5)
    spawnZ = cz + offset
    lookX = cx
    lookZ = cz - offset
  } else {
    // Small room (bath / pooja): stand near center looking toward center of floor
    const otherRooms = compiled.rooms.filter((r) => r.id !== room.id && !r.is_cutout)
    if (otherRooms.length > 0) {
      const avgX = otherRooms.reduce((s, r) => s + r.x + r.width_ft / 2, 0) / otherRooms.length
      const avgZ = otherRooms.reduce((s, r) => s + r.z + r.length_ft / 2, 0) / otherRooms.length
      lookX = avgX
      lookZ = avgZ
    }
  }

  return {
    x: spawnX,
    z: spawnZ,
    yawRad: yawLookingAt(spawnX, spawnZ, lookX, lookZ),
    pitchRad: -0.04,
    floorIndex,
    label: room.name,
  }
}

/**
 * Computes a street-level front exterior spawn on the road side looking directly at the building facade.
 */
export function computeExteriorFrontSpawn(plan: ArchitecturalPlanDocument): WalkthroughSpawn {
  const pw = plan.plot.width_ft
  const pl = plan.plot.length_ft
  const cx = pw / 2
  const cz = pl / 2
  const side = plan.plot.road.side
  const standOff = Math.min(18, Math.max(10, Math.min(pw, pl) * 0.35))

  let x = cx
  let z = pl + standOff
  if (side === "N") {
    x = cx
    z = -standOff
  } else if (side === "S") {
    x = cx
    z = pl + standOff
  } else if (side === "E") {
    x = pw + standOff
    z = cz
  } else if (side === "W") {
    x = -standOff
    z = cz
  }

  return {
    x,
    z,
    yawRad: yawLookingAt(x, z, cx, cz),
    pitchRad: 0.04,
    floorIndex: 0,
    label: "Front Exterior View",
  }
}

/**
 * Chooses the best initial walkthrough spawn point:
 * 1) Currently selected room (if on active floor)
 * 2) Living Hall / Foyer / Sitout / Dining room
 * 3) Largest non-void room on the active floor
 * 4) Center of built-up footprint looking inward from the road side
 */
export function computeDefaultWalkthroughSpawn(
  plan: ArchitecturalPlanDocument,
  compiledFloors: CompiledFloor[],
  activeFloorIndex: number,
  selectedRoomId?: string | null
): WalkthroughSpawn {
  const fIdx = Math.max(0, Math.min(compiledFloors.length - 1, activeFloorIndex))
  const compiled = compiledFloors[fIdx]

  if (compiled) {
    if (selectedRoomId) {
      const selected = compiled.rooms.find((r) => r.id === selectedRoomId && !r.is_cutout)
      if (selected) return computeRoomSpawn(selected, compiled, fIdx)
    }

    const priorityTypes = ["living", "sitout", "dining", "passage"] as const
    for (const rType of priorityTypes) {
      const match = compiled.rooms.find((r) => r.type === rType && !r.is_cutout)
      if (match) return computeRoomSpawn(match, compiled, fIdx)
    }

    const walkableRooms = compiled.rooms
      .filter((r) => !r.is_cutout)
      .sort((a, b) => b.width_ft * b.length_ft - a.width_ft * a.length_ft)

    if (walkableRooms[0]) {
      return computeRoomSpawn(walkableRooms[0], compiled, fIdx)
    }
  }

  // Fallback for empty / custom-wall-only plans: stand inside built-up footprint
  const floor = plan.floors[fIdx]
  if (floor) {
    const fp = floor.built_up_area.footprint
    const fx = fp.x_ft + fp.width_ft / 2
    const fz = fp.z_ft + fp.length_ft / 2
    return {
      x: fx,
      z: fz,
      yawRad: 0,
      pitchRad: -0.02,
      floorIndex: fIdx,
      label: floor.name,
    }
  }

  return computeExteriorFrontSpawn(plan)
}

/**
 * Quick check whether a floor has any walkable doors/arches at all.
 */
export function floorHasPassableDoors(compiled: CompiledFloor | undefined): boolean {
  if (!compiled) return false
  return compiled.openings.some(isPassableDoorway)
}

/**
 * Helper to check if a room is an enclosed interior room that should have a ceiling slab in walkthrough mode.
 */
export function roomHasCeiling(room: CompiledRoom): boolean {
  if (room.is_cutout) return false
  return (
    room.type !== "balcony" &&
    room.type !== "terrace" &&
    room.type !== "cutout" &&
    room.type !== "parking"
  )
}

export function getWalkBounds(plan: ArchitecturalPlanDocument): WalkBounds {
  const pad = 26
  return {
    minX: -pad,
    maxX: plan.plot.width_ft + pad,
    minZ: -pad,
    maxZ: plan.plot.length_ft + pad,
  }
}

export function wallLengthFt(wall: CompiledWall): number {
  return Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1)
}
