import type { CompiledStair } from "./plan-types"

type Point = { x: number; z: number }
export type StairRoute = ReturnType<typeof stairRoute>

// Local +Z follows the UP arrow. Positive lanes leave the lobby;
// negative lanes return to the same end one storey higher.
export function stairRoute(stair: CompiledStair, level: number, base: number, height: number) {
  const angle = { W: -Math.PI / 2, E: Math.PI / 2, N: Math.PI, S: 0 }[stair.direction]
  const horizontal = stair.direction === "W" || stair.direction === "E"
  const width = horizontal ? stair.length_ft : stair.width_ft
  const depth = horizontal ? stair.width_ft : stair.length_ft
  const x = stair.x + stair.width_ft / 2
  const z = stair.z + stair.length_ft / 2
  const s = Math.round(Math.sin(angle)), c = Math.round(Math.cos(angle))
  const run = depth * .72
  const split = Math.floor(stair.steps / 2)
  return {
    id: stair.id, level, base, height, width, depth, x, z, angle, run, split,
    middle: split / stair.steps,
    local(p: Point) {
      return { lane: c * (p.x - x) - s * (p.z - z), distance: depth / 2 + s * (p.x - x) + c * (p.z - z) }
    },
    world(lane: number, distance: number) {
      return { x: x + c * lane + s * (distance - depth / 2), z: z - s * lane + c * (distance - depth / 2) }
    },
  }
}

export function navigateStairs(routes: StairRoute[], active: StairRoute | null, floor: number,
  elevation: number, from: Point, to: Point) {
  const flat = { ...to, elevation, floor, active: null as StairRoute | null }
  let route = active
  if (!route) {
    let inside = false
    for (const r of routes) {
      if (floor !== r.level && floor !== r.level + 1) continue
      const p = r.local(to)
      if (p.distance <= 0 || p.distance > r.depth || Math.abs(p.lane) >= r.width / 2) continue
      inside = true
      if (r.local(from).distance <= 0 && floor === r.level + (p.lane < 0 ? 1 : 0)) {
        route = r
        break
      }
      // Ground entrance passes beneath the return flight.
      if (floor === 0 && p.lane < 0) {
        const clearance = r.height * (1 - (1 - r.middle) * Math.min(1, p.distance / r.run))
        return { ...flat, elevation: elevation + Math.min(0, clearance - 6.25) }
      }
    }
    if (inside && !route) return { ...flat, ...from }
  }
  if (!route) return flat
  const prev = route.local(from)
  let { lane, distance } = route.local(to)
  const edge = route.width / 2 - .45
  lane = Math.min(edge, Math.max(-edge, lane))
  distance = Math.min(distance, route.depth - .5)
  if (Math.min(prev.distance, distance) < route.run + .25) {
    const side = prev.distance <= 0 ? Math.sign(lane) || 1 : Math.sign(prev.lane) || 1
    if (Math.abs(prev.lane) < .35 && prev.distance >= route.run) distance = route.run + .25
    else lane = side * Math.max(.35, lane * side)
  }
  const t = Math.min(1, Math.max(0, distance / route.run))
  const progress = lane >= 0 ? t * route.middle : 1 - t * (1 - route.middle)
  return { ...route.world(lane, distance), elevation: route.base + progress * route.height,
    floor: distance <= 0 ? route.level + Number(lane < 0) : floor,
    active: distance <= 0 ? null : route }
}
