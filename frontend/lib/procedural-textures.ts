import * as THREE from "three"
import type { FloorMaterial } from "./plan-types"

export type ArchitecturalSurface =
  | "lift_steel"
  | "roof_tile"
  | "wall_interior"
  | "wall_exterior"
  | "wall_parapet"
  | "door_teak"
  | "wood_walnut"
  | "wood_oak"
  | "fabric_boucle"
  | "marble_carrara"
  | "asphalt_road"
  | "stone_stair"

export interface PBRTextureSet {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
  roughness: number
  metalness: number
  bumpScale: number
}

const floorCache = new Map<FloorMaterial, PBRTextureSet>()
const surfaceCache = new Map<ArchitecturalSurface, PBRTextureSet>()
const savedFinishes = new Set(["wood", "marble", "terrazzo", "wall_interior", "wall_exterior", "stone_stair", "lift_steel", "roof_tile"])

// Keep the local procedural finish visible while its reusable maps load.
// Never resize a canvas already uploaded to the GPU: use the asset's size up front.
function loadFinish(name: string, set: PBRTextureSet) {
  if (!savedFinishes.has(name)) return
  for (const [kind, texture] of [["color",set.map],["height",set.bumpMap]] as const) {
    const image = new Image()
    image.onload = () => {
      const canvas = texture.image
      canvas.getContext("2d")?.drawImage(image,0,0,canvas.width,canvas.height)
      texture.needsUpdate = true
    }
    image.src = `/architecture/finishes/${name}-${kind}.webp`
  }
}
let contact: THREE.CanvasTexture | undefined

// A single soft footprint for indirect shadow beneath floor-standing pieces.
export function getFurnitureContact() {
  if (contact || typeof document === "undefined") return contact
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext("2d")
  if (!ctx) return
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, "#000000a8")
  gradient.addColorStop(0.58, "#00000074")
  gradient.addColorStop(1, "#00000000")
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  contact = new THREE.CanvasTexture(canvas)
  return contact
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function finalizeTexture(canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 8
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.needsUpdate = true
  return tex
}

function createCanvasPair(size = 512) {
  const colorCanvas = document.createElement("canvas")
  colorCanvas.width = size
  colorCanvas.height = size
  const bumpCanvas = document.createElement("canvas")
  bumpCanvas.width = size
  bumpCanvas.height = size
  const c = colorCanvas.getContext("2d")!
  const b = bumpCanvas.getContext("2d")!
  // Neutral mid-grey bump baseline
  b.fillStyle = "#808080"
  b.fillRect(0, 0, size, size)
  return { colorCanvas, bumpCanvas, c, b, size }
}

function paintSubtleNoise(
  ctx: CanvasRenderingContext2D,
  s: number,
  seed: number,
  count: number,
  alphaLight: number,
  alphaDark: number,
  maxRadius = 3
) {
  const rand = mulberry32(seed)
  for (let i = 0; i < count; i++) {
    const x = rand() * s
    const y = rand() * s
    const r = 0.7 + rand() * maxRadius
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(255,255,255,${(rand() * alphaLight).toFixed(3)})`
        : `rgba(30,28,26,${(rand() * alphaDark).toFixed(3)})`
    ctx.fillRect(x, y, r, r)
  }
}

// ---------- Modern Floor Textures (512x512 PBR) ----------

function drawModernVitrified(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  // Contemporary warm ivory-greige large-format porcelain tiles
  c.fillStyle = "#f1eee8"
  c.fillRect(0, 0, s, s)

  const tiles = 2
  const step = s / tiles
  const rand = mulberry32(101)
  const tones = ["#f3f0ea", "#efece5", "#f2efe9", "#ece8e0"]

  for (let gx = 0; gx < tiles; gx++) {
    for (let gy = 0; gy < tiles; gy++) {
      const tx = gx * step
      const ty = gy * step
      c.fillStyle = tones[(gx * 2 + gy) % tones.length]
      c.fillRect(tx, ty, step, step)

      // Soft stone-cloud variation inside each porcelain slab
      for (let k = 0; k < 14; k++) {
        const cx = tx + rand() * step
        const cy = ty + rand() * step
        const rad = 28 + rand() * 72
        const grad = c.createRadialGradient(cx, cy, 4, cx, cy, rad)
        grad.addColorStop(0, rand() > 0.5 ? "rgba(255,255,255,0.16)" : "rgba(182,174,162,0.11)")
        grad.addColorStop(1, "rgba(255,255,255,0)")
        c.fillStyle = grad
        c.fillRect(tx, ty, step, step)
      }
    }
  }

  paintSubtleNoise(b, s, 102, 1600, 0.06, 0.06, 2)

  // Razor-thin modern epoxy grout joints
  c.strokeStyle = "#d9d4cb"
  c.lineWidth = 2.2
  b.strokeStyle = "#3a3a3a"
  b.lineWidth = 3.2
  for (let i = 0; i <= tiles; i++) {
    const p = i * step
    c.beginPath(); c.moveTo(p, 0); c.lineTo(p, s); c.stroke()
    c.beginPath(); c.moveTo(0, p); c.lineTo(s, p); c.stroke()
    b.beginPath(); b.moveTo(p, 0); b.lineTo(p, s); b.stroke()
    b.beginPath(); b.moveTo(0, p); b.lineTo(s, p); b.stroke()
  }
}

function drawModernMarble(
  c: CanvasRenderingContext2D,
  b: CanvasRenderingContext2D,
  s: number,
  seed = 201,
  brightCarrara = false
) {
  // Luxury Italian Statuario / Calacatta Gold Marble
  c.fillStyle = brightCarrara ? "#fafaf8" : "#f7f5f0"
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(seed)

  // Soft cloudy alabaster base washes
  for (let i = 0; i < 18; i++) {
    const x = rand() * s
    const y = rand() * s
    const r = 60 + rand() * 140
    const grad = c.createRadialGradient(x, y, 5, x, y, r)
    grad.addColorStop(0, rand() > 0.45 ? "rgba(210,206,198,0.14)" : "rgba(255,255,255,0.22)")
    grad.addColorStop(1, "rgba(255,255,255,0)")
    c.fillStyle = grad
    c.fillRect(0, 0, s, s)
  }

  // Organic multi-layered mineral veins (primary slate + fine warm gold accent)
  for (let v = 0; v < 8; v++) {
    const isGold = !brightCarrara && v % 3 === 0
    const startX = rand() * s
    const dir = rand() > 0.5 ? 1 : -1
    const drawVein = (ctx: CanvasRenderingContext2D, stroke: string, width: number) => {
      ctx.save()
      ctx.strokeStyle = stroke
      ctx.lineWidth = width
      ctx.lineCap = "round"
      ctx.beginPath()
      let x = startX
      let y = 0
      ctx.moveTo(x, y)
      const phase = rand() * Math.PI * 2
      while (y <= s + 20) {
        y += 14
        x += dir * (4 + rand() * 8) + Math.sin(y * 0.025 + phase) * 9
        ctx.lineTo(x, y)
      }
      ctx.stroke()
      ctx.restore()
    }
    // Feathered halo + crisp core vein
    drawVein(c, isGold ? "rgba(186,162,126,0.12)" : "rgba(135,142,152,0.12)", 7 + rand() * 7)
    drawVein(c, isGold ? "rgba(176,148,108,0.26)" : "rgba(118,124,134,0.24)", 1.6 + rand() * 1.6)
    drawVein(b, "rgba(105,105,105,0.25)", 2)
  }

  // Subtle book-matched tile hairline seam
  c.strokeStyle = "rgba(198,194,186,0.45)"
  c.lineWidth = 1.5
  c.strokeRect(0.75, 0.75, s - 1.5, s - 1.5)
  b.strokeStyle = "#5a5a5a"
  b.lineWidth = 2
  b.strokeRect(1, 1, s - 2, s - 2)
}

function drawModernWood(
  c: CanvasRenderingContext2D,
  b: CanvasRenderingContext2D,
  s: number,
  palette: string[],
  planks = 6,
  seed = 301
) {
  const rand = mulberry32(seed)
  const h = s / planks

  for (let i = 0; i < planks; i++) {
    const y0 = i * h
    const base = palette[i % palette.length]
    c.fillStyle = base
    c.fillRect(0, y0, s, h)

    // Subtle longitudinal plank tonal gradient
    const g = c.createLinearGradient(0, y0, s, y0 + h)
    g.addColorStop(0, "rgba(255,255,255,0.06)")
    g.addColorStop(0.5, "rgba(0,0,0,0.0)")
    g.addColorStop(1, "rgba(35,20,8,0.08)")
    c.fillStyle = g
    c.fillRect(0, y0, s, h)

    // Organic sinusoidal wood grain fibers
    for (let f = 0; f < 16; f++) {
      const fy = y0 + (f + 0.5) * (h / 16)
      const amp = 1.0 + rand() * 2.4
      const freq = 0.008 + rand() * 0.015
      const phase = rand() * Math.PI * 2
      const dark = rand() > 0.32
      c.strokeStyle = dark
        ? `rgba(45,26,12,${(0.05 + rand() * 0.09).toFixed(3)})`
        : `rgba(255,235,205,${(0.04 + rand() * 0.06).toFixed(3)})`
      c.lineWidth = 0.8 + rand() * 1.4
      c.beginPath()
      for (let x = 0; x <= s; x += 16) {
        const yy = Math.max(y0 + 1, Math.min(y0 + h - 1, fy + Math.sin(x * freq + phase) * amp))
        if (x === 0) c.moveTo(x, yy)
        else c.lineTo(x, yy)
      }
      c.stroke()

      b.strokeStyle = dark ? "rgba(95,95,95,0.35)" : "rgba(155,155,155,0.3)"
      b.lineWidth = 1
      b.beginPath()
      b.moveTo(0, fy)
      b.lineTo(s, fy)
      b.stroke()
    }

    // Crisp micro-bevel seam between planks
    c.strokeStyle = "rgba(42,25,12,0.42)"
    c.lineWidth = 2
    c.beginPath(); c.moveTo(0, y0); c.lineTo(s, y0); c.stroke()
    b.strokeStyle = "#2d2d2d"
    b.lineWidth = 3
    b.beginPath(); b.moveTo(0, y0); b.lineTo(s, y0); b.stroke()

    // Staggered plank butt joint
    const seam = Math.floor(((i * 173 + 91) % (s - 100)) + 50)
    c.strokeStyle = "rgba(42,25,12,0.36)"
    c.lineWidth = 1.6
    c.beginPath(); c.moveTo(seam, y0); c.lineTo(seam, y0 + h); c.stroke()
    b.strokeStyle = "#363636"
    b.lineWidth = 2.2
    b.beginPath(); b.moveTo(seam, y0); b.lineTo(seam, y0 + h); b.stroke()
  }
}

function drawModernGranite(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number, tiled = true) {
  // Contemporary honed charcoal/anthracite basalt granite
  c.fillStyle = "#52565c"
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(401)

  // Deep mineral crystal flecks (quartz, mica, obsidian)
  for (let i = 0; i < 3600; i++) {
    const x = rand() * s
    const y = rand() * s
    const w = 1 + rand() * 3.2
    const h = 1 + rand() * 2.8
    const pick = rand()
    if (pick < 0.25) c.fillStyle = "rgba(235,238,244,0.22)"
    else if (pick < 0.55) c.fillStyle = "rgba(32,35,40,0.35)"
    else c.fillStyle = "rgba(130,136,146,0.24)"
    c.fillRect(x, y, w, h)

    b.fillStyle = pick < 0.5 ? "rgba(155,155,155,0.28)" : "rgba(95,95,95,0.28)"
    b.fillRect(x, y, w, h)
  }

  // A tread is one continuous stone, without tile joints.
  if (!tiled) return
  // Clean large-format stone grid
  c.strokeStyle = "rgba(32,34,38,0.45)"
  c.lineWidth = 2
  b.strokeStyle = "#3b3b3b"
  b.lineWidth = 2.5
  const step = s / 2
  for (let i = 0; i <= 2; i++) {
    c.beginPath(); c.moveTo(i * step, 0); c.lineTo(i * step, s); c.stroke()
    c.beginPath(); c.moveTo(0, i * step); c.lineTo(s, i * step); c.stroke()
    b.beginPath(); b.moveTo(i * step, 0); b.lineTo(i * step, s); b.stroke()
    b.beginPath(); b.moveTo(0, i * step); b.lineTo(s, i * step); b.stroke()
  }
}

function drawModernCeramic(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  // Contemporary warm spa stone-grey matte bathroom tile
  c.fillStyle = "#e3e6e8"
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(501)
  const cols = 4
  const rows = 4
  const cw = s / cols
  const rh = s / rows

  for (let gx = 0; gx < cols; gx++) {
    for (let gy = 0; gy < rows; gy++) {
      const shade = 224 + Math.floor((rand() - 0.5) * 10)
      c.fillStyle = `rgb(${shade}, ${shade + 3}, ${shade + 5})`
      c.fillRect(gx * cw + 2, gy * rh + 2, cw - 4, rh - 4)
    }
  }
  paintSubtleNoise(c, s, 502, 1200, 0.05, 0.05, 2)
  paintSubtleNoise(b, s, 503, 1200, 0.07, 0.07, 2)

  c.strokeStyle = "#c8ced4"
  c.lineWidth = 2.5
  b.strokeStyle = "#353535"
  b.lineWidth = 3.5
  for (let i = 0; i <= cols; i++) {
    c.beginPath(); c.moveTo(i * cw, 0); c.lineTo(i * cw, s); c.stroke()
    b.beginPath(); b.moveTo(i * cw, 0); b.lineTo(i * cw, s); b.stroke()
  }
  for (let j = 0; j <= rows; j++) {
    c.beginPath(); c.moveTo(0, j * rh); c.lineTo(s, j * rh); c.stroke()
    b.beginPath(); b.moveTo(0, j * rh); b.lineTo(s, j * rh); b.stroke()
  }
}

function drawModernTerrazzo(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  // Designer Italian Venetian Terrazzo
  c.fillStyle = "#ebe5db"
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(601)
  const chipColors = ["#c4b5a2", "#aaa197", "#cbac94", "#a5aaa4", "#888784", "#f7f3ec"]

  for (let i = 0; i < 1550; i++) {
    const x = rand() * s
    const y = rand() * s
    const sides = 4 + Math.floor(rand() * 3)
    const rad = 1 + rand() * 3.8
    c.fillStyle = chipColors[Math.floor(rand() * chipColors.length)]
    c.beginPath()
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2 + rand() * 0.5
      const r = rad * (0.65 + rand() * 0.45)
      const px = x + Math.cos(a) * r
      const py = y + Math.sin(a) * r
      if (k === 0) c.moveTo(px, py)
      else c.lineTo(px, py)
    }
    c.closePath()
    c.fill()

    b.fillStyle = "rgba(165,165,165,0.45)"
    b.beginPath()
    b.arc(x, y, rad * 0.6, 0, Math.PI * 2)
    b.fill()
  }

  c.strokeStyle = "rgba(155,146,134,0.35)"
  c.lineWidth = 2
  c.strokeRect(1, 1, s - 2, s - 2)
}

function drawModernPavers(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  // Modern architectural interlocking stone pavers for driveway/parking
  c.fillStyle = "#6e737b"
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(701)
  const rows = 8
  const cols = 4
  const rh = s / rows
  const cw = s / cols

  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw / 2
    for (let col = -1; col <= cols; col++) {
      const px = col * cw + offset
      const py = r * rh
      const tone = 132 + Math.floor((rand() - 0.5) * 28)
      c.fillStyle = `rgb(${tone}, ${tone + 3}, ${tone + 7})`
      c.fillRect(px + 3, py + 3, cw - 6, rh - 6)

      // Top bevel highlight
      c.fillStyle = "rgba(255,255,255,0.12)"
      c.fillRect(px + 3, py + 3, cw - 6, 4)

      b.fillStyle = "#bcbcbc"
      b.fillRect(px + 4, py + 4, cw - 8, rh - 8)
      b.strokeStyle = "#2b2b2b"
      b.lineWidth = 4
      b.strokeRect(px + 1, py + 1, cw - 2, rh - 2)
    }
  }
  paintSubtleNoise(c, s, 702, 2400, 0.08, 0.09, 2)
}

function drawModernGrass(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  // Lush landscaped lawn turf
  c.fillStyle = "#628b4d"
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(801)

  for (let i = 0; i < 24; i++) {
    const x = rand() * s
    const y = rand() * s
    const rad = 40 + rand() * 90
    const grad = c.createRadialGradient(x, y, 4, x, y, rad)
    grad.addColorStop(0, rand() > 0.5 ? "rgba(128,172,94,0.22)" : "rgba(68,104,52,0.22)")
    grad.addColorStop(1, "rgba(0,0,0,0)")
    c.fillStyle = grad
    c.fillRect(0, 0, s, s)
  }

  for (let i = 0; i < 2800; i++) {
    const x = rand() * s
    const y = rand() * s
    const len = 4 + rand() * 7
    const tilt = (rand() - 0.5) * 3
    c.strokeStyle =
      rand() > 0.45
        ? `rgba(138,184,102,${(0.22 + rand() * 0.25).toFixed(2)})`
        : `rgba(54,88,42,${(0.24 + rand() * 0.25).toFixed(2)})`
    c.lineWidth = 1.2
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + tilt, y - len); c.stroke()

    b.strokeStyle = rand() > 0.5 ? "rgba(180,180,180,0.35)" : "rgba(75,75,75,0.35)"
    b.beginPath(); b.moveTo(x, y); b.lineTo(x + tilt, y - len); b.stroke()
  }
}

// ---------- Modern Architectural Surface Textures (Walls, Doors, Fabric, Road) ----------

function drawPlasterWall(
  c: CanvasRenderingContext2D,
  b: CanvasRenderingContext2D,
  s: number,
  baseColor: string,
  grainAmount: number,
  seed: number
) {
  c.fillStyle = baseColor
  c.fillRect(0, 0, s, s)
  const rand = mulberry32(seed)

  // Wrap tonal clouds across opposite edges. Clipping a gradient at a tile
  // boundary makes a visible grid when the camera tracks along a wall.
  for (let i = 0; i < 22; i++) {
    const x = rand() * s
    const y = rand() * s
    const r = 60 + rand() * 130
    const tone = rand() > .5 ? "255,255,255" : "120,112,102"
    const alpha = .012 + grainAmount*.018
    for (const cx of [x-s,x,x+s]) for (const cy of [y-s,y,y+s]) {
      if (cx+r < 0 || cy+r < 0 || cx-r > s || cy-r > s) continue
      const grad = c.createRadialGradient(cx,cy,0,cx,cy,r)
      grad.addColorStop(0,`rgba(${tone},${alpha})`)
      grad.addColorStop(1,`rgba(${tone},0)`)
      c.fillStyle = grad
      c.fillRect(cx-r,cy-r,r*2,r*2)
    }
  }

  // Fine mineral stucco micro-grain
  const specks = Math.floor(2200 * grainAmount)
  paintSubtleNoise(c, s, seed + 1, specks, 0.05 * grainAmount, 0.055 * grainAmount, 2.2)
  paintSubtleNoise(b, s, seed + 2, specks * 2, 0.14 * grainAmount, 0.14 * grainAmount, 2.5)
}

function drawDesignerTeakDoor(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  // Contemporary Burma Teak / Smoked Walnut door with precision horizontal architectural grooves
  const rand = mulberry32(901)
  c.fillStyle = "#6e472b"
  c.fillRect(0, 0, s, s)

  // Rich vertical veneer grain
  for (let x = 0; x < s; x += 2) {
    const wave = Math.sin(x * 0.07) * 0.5 + 0.5
    c.fillStyle =
      wave > 0.5
        ? `rgba(138,94,58,${(0.08 + rand() * 0.08).toFixed(3)})`
        : `rgba(42,24,12,${(0.07 + rand() * 0.08).toFixed(3)})`
    c.fillRect(x, 0, 2, s)
  }

  for (let f = 0; f < 90; f++) {
    const fx = rand() * s
    c.strokeStyle = rand() > 0.4 ? "rgba(38,20,10,0.16)" : "rgba(182,132,86,0.12)"
    c.lineWidth = 1 + rand() * 2.2
    c.beginPath()
    for (let y = 0; y <= s; y += 24) {
      const xx = fx + Math.sin(y * 0.014 + f) * 3.5
      if (y === 0) c.moveTo(xx, y)
      else c.lineTo(xx, y)
    }
    c.stroke()
  }

  // Modern minimalist horizontal routed grooves (4 sleek brass/dark inlays)
  const grooves = [0.22, 0.4, 0.58, 0.76]
  for (const g of grooves) {
    const gy = Math.floor(s * g)
    c.fillStyle = "#2b190d"
    c.fillRect(28, gy, s - 56, 6)
    c.fillStyle = "rgba(218,185,126,0.55)"
    c.fillRect(28, gy + 2, s - 56, 2)
    b.fillStyle = "#222222"
    b.fillRect(28, gy, s - 56, 7)
  }

  // Subtle perimeter shadow frame
  c.strokeStyle = "rgba(32,18,8,0.45)"
  c.lineWidth = 12
  c.strokeRect(6, 6, s - 12, s - 12)
}

function drawBoucleFabric(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  c.fillStyle = "#e8e3dc"
  c.fillRect(0, 0, s, s)
  const step = 8
  for (let y = 0; y < s; y += step) {
    for (let x = 0; x < s; x += step) {
      const alt = ((x + y) / step) % 2 === 0
      c.fillStyle = alt ? "rgba(255,255,255,0.22)" : "rgba(110,104,96,0.12)"
      c.fillRect(x, y, step - 1, step / 2)
      b.fillStyle = alt ? "#9a9a9a" : "#666666"
      b.fillRect(x, y, step - 1, step - 1)
    }
  }
  paintSubtleNoise(c, s, 950, 2600, 0.07, 0.07, 1.8)
}

function drawAsphaltRoad(c: CanvasRenderingContext2D, b: CanvasRenderingContext2D, s: number) {
  c.fillStyle = "#363b42"
  c.fillRect(0, 0, s, s)
  paintSubtleNoise(c, s, 980, 6500, 0.11, 0.22, 2.2)
  paintSubtleNoise(b, s, 981, 6500, 0.22, 0.22, 2.2)

  // Subtle modern dashed lane markings
  c.fillStyle = "rgba(241,245,249,0.68)"
  c.fillRect(s * 0.485, s * 0.08, s * 0.03, s * 0.34)
  c.fillRect(s * 0.485, s * 0.58, s * 0.03, s * 0.34)
}

// ---------- Public Cached Material Loaders ----------

export function getFloorMaterialSet(material: FloorMaterial): PBRTextureSet | null {
  if (typeof document === "undefined") return null
  const existing = floorCache.get(material)
  if (existing) return existing

  const { colorCanvas, bumpCanvas, c, b, size } = createCanvasPair(savedFinishes.has(material) ? 1024 : 512)
  let roughness = 0.55
  let metalness = 0.03
  let bumpScale = 0.025

  switch (material) {
    case "vitrified":
      drawModernVitrified(c, b, size)
      roughness = 0.28
      metalness = 0.05
      bumpScale = 0.015
      break
    case "marble":
      drawModernMarble(c, b, size, 201, false)
      roughness = 0.16
      metalness = 0.07
      bumpScale = 0.012
      break
    case "wood":
      drawModernWood(
        c,
        b,
        size,
        ["#b3865c", "#a67950", "#be9268", "#9d7149", "#b78b60", "#ac7f55"],
        6,
        301
      )
      roughness = 0.46
      metalness = 0.03
      bumpScale = 0.035
      break
    case "granite":
      drawModernGranite(c, b, size)
      roughness = 0.26
      metalness = 0.08
      bumpScale = 0.028
      break
    case "ceramic":
      drawModernCeramic(c, b, size)
      roughness = 0.42
      metalness = 0.04
      bumpScale = 0.03
      break
    case "terrazzo":
      drawModernTerrazzo(c, b, size)
      roughness = 0.36
      metalness = 0.05
      bumpScale = 0.02
      break
    case "concrete":
      drawModernPavers(c, b, size)
      roughness = 0.84
      metalness = 0.02
      bumpScale = 0.065
      break
    case "grass":
      drawModernGrass(c, b, size)
      roughness = 0.94
      metalness = 0.0
      bumpScale = 0.07
      break
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(colorCanvas, true),
    bumpMap: finalizeTexture(bumpCanvas, false),
    roughness,
    metalness,
    bumpScale,
  }
  loadFinish(material, set)
  floorCache.set(material, set)
  return set
}

export function getFloorTexture(material: FloorMaterial): THREE.CanvasTexture | null {
  return getFloorMaterialSet(material)?.map ?? null
}

export function getArchitecturalTextureSet(surface: ArchitecturalSurface): PBRTextureSet | null {
  if (typeof document === "undefined") return null
  const existing = surfaceCache.get(surface)
  if (existing) return existing

  const { colorCanvas, bumpCanvas, c, b, size } = createCanvasPair(surface === "wall_exterior" ? 1024 : 512)
  let roughness = 0.8
  let metalness = 0.02
  let bumpScale = 0.025

  switch (surface) {
    case "lift_steel":
      c.fillStyle = "#b8bec1"
      c.fillRect(0,0,size,size)
      roughness = .34
      metalness = .62
      bumpScale = .008
      break
    case "roof_tile":
      drawModernVitrified(c,b,size)
      roughness = .82
      break
    case "wall_interior":
      drawPlasterWall(c, b, size, "#f5f2ed", .58, 1101)
      paintSubtleNoise(c, size, 1116, 24000, .09, .055, .7)
      // Soft hand-trowelled lime plaster, with a second, finer layer of mineral grain.
      paintSubtleNoise(b, size, 1117, 28000, .16, .18, 1.2)
      roughness = 0.84
      metalness = 0.0
      bumpScale = 0.016
      break
    case "wall_exterior": {
      drawPlasterWall(c, b, size, "#e2d6c2", 1.4, 1201)
      const random = mulberry32(917)
      // Honed limestone courses, inset mortar seams and a fine bevel.
      for (let j=0; j<4; j++) for (let i=0; i<2; i++) {
        const x = i*size/2, y = j*size/4
        c.fillStyle = random() < .5 ? "#fffcf024" : "#8b71570e"
        c.fillRect(x,y,size/2,size/4)
        for (const ctx of [c,b]) {
          ctx.lineWidth = 1.6
          ctx.strokeStyle = ctx===c ? "#84735d70" : "#222"
          ctx.strokeRect(x,y,size/2,size/4)
          ctx.strokeStyle = ctx===c ? "#fffaf060" : "#eee"
          ctx.lineWidth = .9
          ctx.strokeRect(x+1.6,y+1.6,size/2-3.2,size/4-3.2)
        }
      }
      roughness = 0.88
      metalness = 0.0
      bumpScale = 0.042
      break
    }
    case "wall_parapet":
      drawPlasterWall(c, b, size, "#e5e2dc", 1.1, 1301)
      roughness = 0.86
      metalness = 0.02
      bumpScale = 0.036
      break
    case "door_teak":
      drawDesignerTeakDoor(c, b, size)
      roughness = 0.42
      metalness = 0.06
      bumpScale = 0.045
      break
    case "wood_walnut":
      drawModernWood(
        c,
        b,
        size,
        ["#5a3b26", "#513420", "#64422b", "#4c301e"],
        4,
        1401
      )
      roughness = 0.44
      metalness = 0.04
      bumpScale = 0.03
      break
    case "wood_oak":
      drawModernWood(
        c,
        b,
        size,
        ["#c8a67d", "#be9b72", "#d0b088", "#b9956b"],
        5,
        1501
      )
      roughness = 0.48
      metalness = 0.02
      bumpScale = 0.026
      break
    case "fabric_boucle":
      drawBoucleFabric(c, b, size)
      roughness = 0.92
      metalness = 0.0
      bumpScale = 0.05
      break
    case "marble_carrara":
      drawModernMarble(c, b, size, 1601, true)
      roughness = 0.14
      metalness = 0.08
      bumpScale = 0.01
      break
    case "asphalt_road":
      drawAsphaltRoad(c, b, size)
      roughness = 0.92
      metalness = 0.02
      bumpScale = 0.055
      break
    case "stone_stair":
      drawModernGranite(c, b, size, false)
      roughness = 0.34
      metalness = 0.06
      bumpScale = 0.025
      break
  }

  const set: PBRTextureSet = {
    map: finalizeTexture(colorCanvas, true),
    bumpMap: finalizeTexture(bumpCanvas, false),
    roughness,
    metalness,
    bumpScale,
  }
  loadFinish(surface, set)
  surfaceCache.set(surface, set)
  return set
}
