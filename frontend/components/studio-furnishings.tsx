import type { CompiledFloor, CompiledFurniture, CompiledRoom } from "@/lib/plan-types"
import { ArchitecturalAsset as Model, AssetGroup, feetPerMetre as ft } from "./architectural-asset"

const metric: [number, number, number] = [ft, ft, ft]
const quarter = Math.PI / 2

// Keep the plan's item centres and footprint. The traced bed dimensions are
// already in world axes; the model's headboard is on its local -Z side.
export function studioFurniture(item: CompiledFurniture, room: CompiledRoom) {
  const { x, z, width_ft: w, depth_ft: d } = item
  const yaw = -item.rotation_deg * Math.PI / 180
  switch (item.kind) {
    case "bed_queen":
      return <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
        <Model name="studio10/01-King" scale={[d / 2.2, ft, w / 2.27]} />
      </group>
    case "sofa_3":
      return <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
        <Model name="studio10/02-Sofa" scale={[w / 2.25, ft, d / 1.02]} />
      </group>
    case "dining_4": {
      const diameter = Math.min(w, d, 1.3 * ft)
      return <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
        <Model name="studio10/03-Round-table" scale={[diameter / 1.3, ft, diameter / 1.3]} />
        {[0, 1, 2, 3].map(i =>
          <group key={i} rotation={[0, quarter * (i + .5), 0]}>
            <Model name="studio10/04-Dining-chair" position={[0, 0, -diameter / 2 - .48]} scale={metric} />
          </group>
        )}
      </group>
    }
    case "kitchen_counter": {
      const length = Math.max(w, d)
      const count = Math.max(1, Math.round(length / (.924 * ft)))
      const span = length / count
      return <group position={[x, 0, z]} rotation={[0, yaw + (d > w ? -quarter : Math.PI), 0]}>
        {Array.from({ length: count }, (_, i) =>
          <Model key={i} name="studio10/10-Base-cabinet"
            position={[(i + .5) * span - length / 2, 0, 0]}
            scale={[span / .924, ft, Math.min(w, d) / .635]} />
        )}
        {d > w && <group position={[0, .9 * ft, 0]}>
          <Model name="studio10/05-Gooseneck" position={[0, 0, -.78]} scale={metric} />
          <Model name="studio10/06-Vessel" position={[0, 0, .14]} scale={[4, 1.8, ft]} />
        </group>}
      </group>
    }
    case "toilet": {
      // Mount against the east wall: exterior masonry or internal partition.
      const inset = room.id === "l3-r10" ? .1875 : .75
      return <group position={[room.x + room.width_ft - inset - .269 * ft, 0, z]} rotation={[0, -quarter, 0]}>
        <Model name="studio10/07-Wall-WC" scale={metric} />
      </group>
    }
    default:
      return null
  }
}

// Presentation-only fittings; never add guessed fixtures to the traced drawing.
export function StudioDetails({ floor, cutaway }: { floor: CompiledFloor; cutaway: boolean }) {
  return <>
    {floor.rooms.map(room => {
      if (room.type === "living") {
        return <AssetGroup key={room.id}>
          <Model name="studio10/09-Rubber-tree" position={[room.x + 2, 0, room.z + 2.6]} scale={metric} />
        </AssetGroup>
      }
      if (room.type !== "bathroom" || room.width_ft < 9) return null
      const east = room.id === "l3-r4"
      return <AssetGroup key={room.id}>
        <group position={[room.x + (east ? 5.2 : 2), 0, east ? room.z + room.length_ft - 1.75 : room.z + 1.75]}
          rotation={[0, east ? Math.PI : 0, 0]}>
          <Model name="studio10/10-Base-cabinet" scale={[ft, 2.35 / .9, 2 / .635]} />
          <Model name="studio10/06-Vessel" position={[0, 2.35, .19]} scale={metric} />
          <Model name="studio10/05-Gooseneck" position={[0, 2.35, -.67]} scale={[ft, 2.6, ft]} />
        </group>
      </AssetGroup>
    })}
    {floor.openings.map(op => {
      if (op.kind !== "window") return null
      const wall = floor.walls.find(w => w.id === op.wall_id)
      if (!wall || wall.kind !== "exterior" || wall.x1 !== wall.x2) return null
      const z = wall.z1 + Math.sign(wall.z2 - wall.z1) * op.offset_ft
      const bedroom = floor.rooms.find(r => r.type === "bedroom" && z > r.z && z < r.z + r.length_ft &&
        Math.min(Math.abs(wall.x1 - r.x), Math.abs(wall.x1 - r.x - r.width_ft)) < 1)
      if (!bedroom) return null
      const side = wall.x1 < bedroom.x + bedroom.width_ft / 2 ? 1 : -1
      const height = cutaway ? 3.55 : Math.min(wall.height_ft - .2, op.sill_height_ft + op.height_ft + .9)
      return <AssetGroup key={op.id}>
        <group position={[wall.x1 + side * (wall.thickness_ft / 2 + .37), 0, z]} rotation={[0, side * quarter, 0]}>
          <Model name="studio10/08-Drapery" scale={[(op.width_ft + .95) / 2.65, height / 2.63, ft]} />
        </group>
      </AssetGroup>
    })}
  </>
}
