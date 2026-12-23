import * as THREE from "three"
import type { CompiledFloor, CompiledRoom } from "./plan-types"

// Estimate diffuse window light locally for floors without offline bakes.
// Use floor coordinates so an open hall split into several slab cells has
// continuous lighting. Only sample at load time, never as the camera moves.
export function interiorLight(floor: CompiledFloor, room: CompiledRoom) {
  const lights = floor.openings.flatMap(op => {
    if (op.kind !== "window" && op.kind !== "french_window") return []
    const w = floor.walls.find(w => w.id === op.wall_id)
    if (!w || w.kind !== "exterior") return []
    const dx = w.x2-w.x1, dz = w.z2-w.z1
    const length = Math.hypot(dx,dz)
    if (length < .01) return []
    return [{ w, x:w.x1 + dx*op.offset_ft/length, z:w.z1 + dz*op.offset_ft/length,
      area:op.width_ft*op.height_ft, radius:op.width_ft/2 }]
  })
  if (!lights.length) return null
  const canvas = document.createElement("canvas")
  const width = canvas.width = Math.min(128, Math.ceil(room.width_ft*3))
  const height = canvas.height = Math.min(128, Math.ceil(room.length_ft*3))
  const ctx = canvas.getContext("2d")!
  const image = ctx.createImageData(width,height)
  const walls = floor.walls.filter(w => w.kind !== "glass" && w.height_ft > 4)
  for (let j=0;j<height;j++) for (let i=0;i<width;i++) {
    const x = room.x + (i+.5)*room.width_ft/width
    const z = room.z + (j+.5)*room.length_ft/height
    let brightness = 0
    for (const light of lights) {
      const dx = light.x-x, dz = light.z-z
      const distance = Math.hypot(dx,dz)
      if (distance > 32) continue
      const blocked = walls.some(w => {
        if (w === light.w) return false
        const sx = w.x2-w.x1, sz = w.z2-w.z1
        const det = dx*sz-dz*sx
        if (Math.abs(det)<.001) return false
        const t = ((w.x1-x)*sz-(w.z1-z)*sx)/det
        const u = ((w.x1-x)*dz-(w.z1-z)*dx)/det
        return t>0 && t<1 && u>0 && u<1
      })
      const spread = 4 + light.radius*.65
      brightness += (blocked ? .06 : 1) * Math.min(1,light.area/35) *
        (1-distance/32)**2 / (1+(distance/spread)**2)
    }
    const k = 4*(j*width+i)
    const value = Math.min(190,brightness*165)
    image.data[k] = value
    image.data[k+1] = value*.95
    image.data[k+2] = value*.87
    image.data[k+3] = 255
  }
  ctx.putImageData(image,0,0)
  return new THREE.CanvasTexture(canvas)
}
