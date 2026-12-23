import type { CompiledFurniture } from "./plan-types"

// Local +Z is the back of the original L-shaped seat. Keep that arrangement
// unless the table intersects it and the opposite edge has more clearance.
export function sectionalLayout(sofa: CompiledFurniture, furniture: CompiledFurniture[]) {
  const table = furniture.find((f) => f.kind === "coffee_table" && f.space_id === sofa.space_id)
  const depth = sofa.depth_ft
  const width = sofa.width_ft
  const normal = { back: 1, seat: depth * 0.54, side: -1, chaise: width * 0.4 }
  if (!table) return normal
  const angle = sofa.rotation_deg * Math.PI / 180
  const diff = table.rotation_deg * Math.PI / 180 - angle
  const dx = table.x - sofa.x
  const dz = table.z - sofa.z
  const x = dx * Math.cos(angle) + dz * Math.sin(angle)
  const z = dz * Math.cos(angle) - dx * Math.sin(angle)
  const c = Math.abs(Math.cos(diff))
  const s = Math.abs(Math.sin(diff))
  const halfX = (table.width_ft * c + table.depth_ft * s) / 2
  const halfZ = (table.depth_ft * c + table.width_ft * s) / 2
  if (Math.abs(x) >= width / 2 + halfX || Math.abs(z) >= depth / 2 + halfZ) return normal
  const side = x < 0 ? 1 : -1
  const back = z > 0 ? -1 : 1
  return {
    side, back,
    seat: Math.min(normal.seat, Math.max(depth * 0.4, depth / 2 + Math.abs(z) - halfZ - 0.23)),
    chaise: Math.min(normal.chaise, Math.max(width * 0.28, width / 2 + Math.abs(x) - halfX - 0.23)),
  }
}
