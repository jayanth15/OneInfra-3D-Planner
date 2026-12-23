"use client"

import * as React from "react"
import { FinishedSlab, LiftEntrance, MasonryBox, ReturnStair, SlabEdge, TerraceRoof } from "./architectural-shell"
import { interiorLight } from "@/lib/interior-light"
import { FIRST_PERSON_ENABLED } from "@/lib/studio-config"
import { navigateStairs, stairRoute, type StairRoute } from "@/lib/stair-route"
import { Canvas, useFrame, useThree } from "@react-three/fiber"
import { Environment, Grid, Lightformer, OrbitControls } from "@react-three/drei"
import {
  Building2Icon,
  CrosshairIcon,
  FootprintsIcon,
  HomeIcon,
  LayersIcon,
  LogOutIcon,
  ShieldIcon,
  ShieldOffIcon,
  SparklesIcon,
} from "lucide-react"
import * as THREE from "three"
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib"

import { ModernFurnitureMesh } from "@/components/furniture-3d"
import { StudioDetails, studioFurniture } from "./studio-furnishings"
import { ArchitecturalAsset, AssetGroup, feetPerMetre } from "./architectural-asset"
import { Button } from "@/components/ui/button"
import {
  WalkthroughJoystick,
  type JoystickVector,
} from "@/components/walkthrough-joystick"
import { formatArea, formatDimensions, getFloorElevationFt } from "@/lib/measurements"
import { compileFloor } from "@/lib/plan-compiler"
import { daylightKey, daylightUrl } from "@/lib/daylight"
import type {
  ArchitecturalPlanDocument,
  AreaUnit,
  CompiledFloor,
  CompiledOpening,
  CompiledRoom,
  CompiledStair,
  CompiledWall,
} from "@/lib/plan-types"
import {
  getArchitecturalTextureSet,
  getFloorMaterialSet,
} from "@/lib/procedural-textures"
import {
  WALK_EYE_HEIGHT_FT,
  buildFloorWallColliders,
  computeDefaultWalkthroughSpawn,
  computeExteriorFrontSpawn,
  computeRoomSpawn,
  findRoomAtPosition,
  getWalkBounds,
  resolveWalkMovement,
  roomHasCeiling,
  type WallCollider,
  type WalkthroughSpawn,
} from "@/lib/walkthrough-engine"

export type ViewLevelMode = "all" | "exploded" | string
export type CameraPreset = "iso" | "top" | "front" | "side" | "reset"
export type View3DMode = "orbit" | "walkthrough"

interface FloorPlan3DProps {
  projectSlug?: string
  plan: ArchitecturalPlanDocument
  levelMode: ViewLevelMode
  cutaway: boolean
  showLabels: boolean
  showFurniture?: boolean
  unit: AreaUnit
  selectedRoomId?: string | null
  errorSpaceIds?: Set<string>
  cameraRequest?: { preset: CameraPreset; seq: number } | null
  focusRoom?: { floorId: string; roomId: string; seq: number } | null
  onSelectRoom?: (floorId: string, roomId: string) => void
  /** Controlled 3D camera mode: exterior Orbit or First-Person Walkthrough */
  viewMode?: View3DMode
  onViewModeChange?: (mode: View3DMode) => void
  /** Show the built-in Walkthrough button on the 3D viewport (default true) */
  allowWalkthrough?: boolean
  className?: string
}

// ---------- Wall CSG-free Segmentation ----------

interface WallSegmentBox {
  centerX: number
  centerY: number
  width: number
  height: number
}

function splitWallAroundOpenings(length: number, height: number, openings: CompiledOpening[]) {
  const clamped = openings
    .map((op) => {
      const half = op.width_ft / 2
      const left = Math.max(0.05, op.offset_ft - half)
      const right = Math.min(length - 0.05, op.offset_ft + half)
      const bottom = Math.max(0, Math.min(height - 0.25, op.sill_height_ft))
      const top = Math.min(height, bottom + op.height_ft)
      return { ...op, left, right, bottom, top }
    })
    .filter((op) => op.right - op.left > 0.2 && op.top - op.bottom > 0.2)
    .sort((a, b) => a.left - b.left)

  const solids: WallSegmentBox[] = []
  let cursor = 0
  for (const op of clamped) {
    if (op.left > cursor + 0.05) {
      const w = op.left - cursor
      solids.push({ centerX: cursor + w / 2 - length / 2, centerY: height / 2, width: w, height })
    }
    const opW = op.right - op.left
    const opCenterX = op.left + opW / 2 - length / 2
    if (op.bottom > 0.05) {
      solids.push({ centerX: opCenterX, centerY: op.bottom / 2, width: opW, height: op.bottom })
    }
    if (height - op.top > 0.05) {
      const topH = height - op.top
      solids.push({ centerX: opCenterX, centerY: op.top + topH / 2, width: opW, height: topH })
    }
    cursor = Math.max(cursor, op.right)
  }
  if (length - cursor > 0.05) {
    const w = length - cursor
    solids.push({ centerX: cursor + w / 2 - length / 2, centerY: height / 2, width: w, height })
  }
  return { solids, clamped }
}

// ---------- Native CanvasTexture Sprite Badges (Zero React Root Errors) ----------

function createBadgeTexture(
  title: string,
  subtitle?: string,
  opts?: { bg?: string; border?: string; titleColor?: string; subColor?: string }
): { tex: THREE.CanvasTexture; aspect: number } | null {
  if (typeof document === "undefined") return null
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) return null

  const scale = 2
  const titleFont = `700 ${22 * scale}px Inter, system-ui, sans-serif`
  const subFont = `500 ${16 * scale}px Inter, system-ui, sans-serif`
  ctx.font = titleFont
  const tw = ctx.measureText(title).width
  let sw = 0
  if (subtitle) {
    ctx.font = subFont
    sw = ctx.measureText(subtitle).width
  }
  const padX = 18 * scale
  const padY = 10 * scale
  const w = Math.max(120 * scale, Math.ceil(Math.max(tw, sw) + padX * 2))
  const h = subtitle ? 64 * scale + padY : 40 * scale + padY
  canvas.width = w
  canvas.height = h

  const radius = 12 * scale
  ctx.fillStyle = opts?.bg ?? "rgba(255,255,255,0.92)"
  ctx.strokeStyle = opts?.border ?? "rgba(148,163,184,0.85)"
  ctx.lineWidth = 3 * scale
  ctx.beginPath()
  ctx.roundRect(4, 4, w - 8, h - 8, radius)
  ctx.fill()
  ctx.stroke()

  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.font = titleFont
  ctx.fillStyle = opts?.titleColor ?? "#0f172a"
  ctx.fillText(title, w / 2, subtitle ? h * 0.36 : h * 0.5)

  if (subtitle) {
    ctx.font = subFont
    ctx.fillStyle = opts?.subColor ?? "#4f46e5"
    ctx.fillText(subtitle, w / 2, h * 0.7)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return { tex, aspect: w / h }
}

function LabelSprite({
  position,
  title,
  subtitle,
  heightWorld = 1.9,
  selected = false,
  isError = false,
  bg,
  border,
  titleColor,
  subColor,
  onClick,
}: {
  position: [number, number, number]
  title: string
  subtitle?: string
  heightWorld?: number
  selected?: boolean
  isError?: boolean
  bg?: string
  border?: string
  titleColor?: string
  subColor?: string
  onClick?: () => void
}) {
  const badge = React.useMemo(
    () =>
      createBadgeTexture(title, subtitle, {
        bg: isError ? "#dc2626" : selected ? "#4f46e5" : bg,
        border: isError ? "#7f1d1d" : selected ? "#312e81" : border,
        titleColor: isError || selected ? "#ffffff" : titleColor,
        subColor: isError ? "#fee2e2" : selected ? "#e0e7ff" : subColor,
      }),
    [title, subtitle, selected, isError, bg, border, titleColor, subColor]
  )

  React.useEffect(() => () => { badge?.tex.dispose() }, [badge])
  if (!badge) return null

  return (
    <sprite
      position={position}
      scale={[heightWorld * badge.aspect, heightWorld, 1]}
      renderOrder={20}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick() } : undefined}
    >
      <spriteMaterial map={badge.tex} transparent depthTest={false} sizeAttenuation />
    </sprite>
  )
}

// ---------- Modern Architectural Staircase 3D ----------

function StairMesh({ stair, floorHeight }: { stair: CompiledStair; floorHeight: number }) {
  const stoneSet = React.useMemo(() => getArchitecturalTextureSet("stone_stair"), [])
  const stepCount = Math.max(8, stair.steps)
  const rise = floorHeight / stepCount
  if (stair.style === "u_turn") return <ReturnStair stair={stair} height={floorHeight} />

  const tread = stair.length_ft / stepCount
  const slopeAngle = Math.atan2(floorHeight, stair.length_ft)
  const railLen = Math.hypot(floorHeight, stair.length_ft)
  return (
    <group position={[stair.x + stair.width_ft / 2, 0, stair.z + stair.length_ft / 2]}>
      {Array.from({ length: stepCount }).map((_, i) => {
        const zPos = -stair.length_ft / 2 + (i + 0.5) * tread
        return (
          <group key={i}>
            <mesh position={[0, (i + 0.45) * rise, zPos]} castShadow receiveShadow>
              <boxGeometry args={[stair.width_ft, rise * 0.86, tread]} />
              <meshStandardMaterial color="#f4f2ee" roughness={0.82} />
            </mesh>
            <mesh position={[0, (i + 1) * rise - 0.04, zPos + 0.04]} castShadow receiveShadow>
              <boxGeometry args={[stair.width_ft + 0.04, 0.1, tread + 0.1]} />
              <meshStandardMaterial
                map={stoneSet?.map}
                bumpMap={stoneSet?.bumpMap}
                bumpScale={0.02}
                color="#646970"
                roughness={0.34}
                metalness={0.08}
              />
            </mesh>
          </group>
        )
      })}
      {/* Modern glass balustrade + matte-black steel handrail along side */}
      <mesh
        position={[stair.width_ft / 2 - 0.08, floorHeight / 2 + 1.45, 0]}
        rotation={[-slopeAngle, 0, 0]}
      >
        <boxGeometry args={[0.07, 2.7, railLen]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.36} roughness={0.06} metalness={0.35} />
      </mesh>
      <mesh
        position={[stair.width_ft / 2 - 0.08, floorHeight / 2 + 2.82, 0]}
        rotation={[-slopeAngle, 0, 0]}
      >
        <boxGeometry args={[0.14, 0.12, railLen]} />
        <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.72} />
      </mesh>
    </group>
  )
}

// ---------- Room Slab & Interior Ceiling (Modern PBR) ----------

function useDaylightMap(url?: string) {
  const [loaded, setLoaded] = React.useState<{ url: string; map: THREE.Texture } | null>(null)
  React.useEffect(() => {
    if (!url) return
    let active = true
    const texture = new THREE.TextureLoader().load(url, (map) => {
      if (!active) return
      map.colorSpace = THREE.SRGBColorSpace
      map.channel = 1
      setLoaded({ url, map })
    })
    return () => {
      active = false
      texture.dispose()
    }
  }, [url])
  return loaded && loaded.url === url ? loaded.map : null
}

function RoomFloorMesh({
  lightingFloor,
  daylight,
  room,
  slabThickness,
  defaultFloorHeight,
  unit,
  showLabel,
  selected,
  isError,
  walkthrough,
  onClick,
  onWalkToPoint,
}: {
  room: CompiledRoom
  daylight?: string
  lightingFloor?: CompiledFloor
  slabThickness: number
  defaultFloorHeight: number
  unit: AreaUnit
  showLabel: boolean
  selected: boolean
  isError: boolean
  walkthrough?: boolean
  onClick: () => void
  onWalkToPoint?: (x: number, z: number) => void
}) {
  const lightMap = useDaylightMap(daylight)
  const localLight = React.useMemo(() => {
    if (!lightingFloor || room.is_cutout || daylight) return null
    const map = interiorLight(lightingFloor,room)
    if (map) map.channel = 1
    return map
  }, [lightingFloor,room,daylight])
  React.useEffect(() => () => localLight?.dispose(), [localLight])
  const matPack = room.is_cutout ? null : getFloorMaterialSet(room.floor_material)
  const tileScale = room.floor_material === "wood" ? 6 : room.floor_material === "marble" ? 7 : 4.5

  const cx = room.x + room.width_ft / 2
  const cz = room.z + room.length_ft / 2
  const sqft = room.width_ft * room.length_ft
  const oddH = !room.is_cutout && room.type !== "balcony" && room.type !== "terrace" && Math.abs(room.ceiling_height_ft - defaultFloorHeight) > 0.05
  const labelH = Math.max(1.15, Math.min(1.85, Math.min(room.width_ft, room.length_ft) * 0.22))

  if (room.is_cutout) {
    if (walkthrough) return null
    return (
      <group position={[cx, 0, cz]}>
        <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[room.width_ft, room.length_ft]} />
          <meshBasicMaterial color="#94a3b8" transparent opacity={0.14} />
        </mesh>
        {showLabel ? (
          <LabelSprite
            position={[0, 1.0, 0]}
            title={`${room.name} (VOID)`}
            subtitle="Open Cutout"
            heightWorld={1.4}
            bg="rgba(241,245,249,0.9)"
            border="rgba(100,116,139,0.8)"
            subColor="#475569"
          />
        ) : null}
      </group>
    )
  }

  return (
    <group position={[cx, 0, cz]}>
      <mesh
        position={[0, -slabThickness / 2, 0]}
        receiveShadow
        castShadow
        onClick={(e) => {
          e.stopPropagation()
          if (walkthrough) {
            if (e.delta <= 6) onWalkToPoint?.(e.point.x, e.point.z)
            return
          }
          onClick()
        }}
      >
        <FinishedSlab w={room.width_ft} h={slabThickness} d={room.length_ft} x={cx} z={cz} scale={tileScale}/>
        <meshStandardMaterial attach="material-0" color="#efe9de" roughness={.92} />
        <meshStandardMaterial
          attach="material-1"
          map={matPack?.map}
          lightMap={lightMap ?? localLight}
          lightMapIntensity={lightMap ? 4.5 : 1.8}
          bumpMap={matPack?.bumpMap}
          bumpScale={matPack?.bumpScale ?? 0.02}
          color={isError ? "#fecaca" : selected && !walkthrough ? "#c7d2fe" : "#ffffff"}
          roughness={matPack?.roughness ?? 0.45}
          metalness={matPack?.metalness ?? 0.04}
        />
      </mesh>
      {(isError || selected) && !walkthrough ? (
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[room.width_ft - 0.15, room.length_ft - 0.15]} />
          <meshBasicMaterial color={isError ? "#dc2626" : "#4f46e5"} transparent opacity={isError ? 0.24 : 0.18} />
        </mesh>
      ) : null}
      {showLabel && room.show_label && room.width_ft >= 3.5 && room.length_ft >= 3.5 ? (
        <LabelSprite
          position={[0, 1.35, 0]}
          title={room.name}
          subtitle={`${formatArea(sqft, unit)} · ${formatDimensions(room.width_ft, room.length_ft)}${oddH ? ` · H:${room.ceiling_height_ft}'` : ""}`}
          heightWorld={labelH}
          selected={selected}
          isError={isError}
          onClick={onClick}
        />
      ) : null}
    </group>
  )
}

function RoomCeilingMesh({ room }: { room: CompiledRoom }) {
  if (!roomHasCeiling(room)) return null
  const cx = room.x + room.width_ft / 2
  const cz = room.z + room.length_ft / 2
  const ceilingY = Math.max(4, room.ceiling_height_ft - 0.04)
  const fixtureR = Math.min(0.75, Math.max(0.32, Math.min(room.width_ft, room.length_ft) * 0.06))

  return (
    <group position={[cx, ceilingY, cz]}>
      {/* Smooth modern gypsum false-ceiling underside */}
      <mesh rotation={[Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[room.width_ft, room.length_ft]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.9} metalness={0} />
      </mesh>
      {/* Recessed perimeter with a narrow warm light reveal */}
      {room.width_ft >= 9 && room.length_ft >= 9 ? (
        <>
          <mesh position={[0,-.08,0]}>
            <boxGeometry args={[room.width_ft-1.8,.12,room.length_ft-1.8]} />
            <meshStandardMaterial color="#ffedcf" emissive="#ffce88" emissiveIntensity={.85}/>
          </mesh>
          <mesh position={[0,-.16,0]} receiveShadow>
            <boxGeometry args={[room.width_ft-2,.2,room.length_ft-2]} />
            <meshStandardMaterial color="#f7f2e9" roughness={.88}/>
          </mesh>
        </>
      ) : null}
      {/* Exterior roof top skin */}
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[room.width_ft, room.length_ft]} />
        <meshStandardMaterial color="#cbd5e1" roughness={0.88} metalness={0} />
      </mesh>
      {/* Recessed warm architectural LED downlight panel */}
      {room.width_ft >= 4 && room.length_ft >= 4 ? (
        <mesh position={[0, room.width_ft >= 9 && room.length_ft >= 9 ? -.28 : -.04, 0]}>
          <cylinderGeometry args={[fixtureR, fixtureR, 0.06, 20]} />
          <meshStandardMaterial
            color="#fffbeb"
            emissive="#fef3c7"
            emissiveIntensity={0.75}
            roughness={0.25}
          />
        </mesh>
      ) : null}
    </group>
  )
}

// ---------- Modern Textured Walls, Designer Teak Doors & Sleek Aluminum Windows ----------

function WallMesh({
  footprint,
  wall,
  bedroom,
  openings,
  defaultFloorHeight,
  cutaway,
  openDoors,
  errorSpaceIds,
}: {
  wall: CompiledWall
  footprint: CompiledFloor["footprint"]
  bedroom?: CompiledRoom
  openings: CompiledOpening[]
  defaultFloorHeight: number
  cutaway: boolean
  openDoors?: boolean
  errorSpaceIds?: Set<string>
}) {
  const wallSurface = React.useMemo(() => {
    if (wall.kind === "glass") return null
    if (wall.kind === "parapet") return getArchitecturalTextureSet("wall_parapet")
    if (wall.kind === "exterior") return getArchitecturalTextureSet("wall_exterior")
    return getArchitecturalTextureSet("wall_interior")
  }, [wall.kind])

  const doorTeak = React.useMemo(() => getArchitecturalTextureSet("door_teak"), [])

  const dx = wall.x2 - wall.x1
  const dz = wall.z2 - wall.z1
  const length = Math.hypot(dx, dz)
  if (length < 0.05) return null

  const angle = -Math.atan2(dz, dx)
  const midX = (wall.x1 + wall.x2) / 2
  const midZ = (wall.z1 + wall.z2) / 2
  // Local +Z is the left normal in XZ. Resolve the inward side independent
  // of the order in which each centre line was drawn.
  const inward = dx*(footprint.z_ft+footprint.length_ft/2-midZ) -
    dz*(footprint.x_ft+footprint.width_ft/2-midX)
  const inside = wall.kind === "exterior" ? Math.sign(inward) : 0
  const plaster = inside ? getArchitecturalTextureSet("wall_interior") : null

  const collidesUpper = wall.height_ft > defaultFloorHeight + 0.05
  // Keep colliding walls visibly tall even in cutaway so the user immediately SEES the height mismatch!
  const effectiveHeight =
    cutaway && !collidesUpper
      ? Math.min(wall.height_ft, wall.kind === "parapet" ? 3.0 : 3.6)
      : wall.height_ft

  const { solids, clamped } = splitWallAroundOpenings(length, effectiveHeight, openings)
  const touchesError = collidesUpper || wall.space_ids.some((id) => errorSpaceIds?.has(id))

  // Use white multiplier when texture supplies the base plaster color, or apply user's custom wall color cleanly
  const wallColor =
    touchesError && collidesUpper
      ? "#ef4444"
      : wall.color
        ? wall.color
        : wall.kind === "glass"
          ? "#bae6fd"
          : "#ffffff"

  return (
    <group position={[midX, 0, midZ]} rotation={[0, angle, 0]}>
      {solids.map((seg, i) => {
        const isBaseSeg = seg.centerY - seg.height / 2 < 0.08
        return (
          <group key={i}>
            <mesh position={[seg.centerX, seg.centerY, 0]} castShadow receiveShadow>
              <MasonryBox w={seg.width} h={seg.height} d={wall.thickness_ft} x={seg.centerX} y={seg.centerY} inside={inside} height={wall.height_ft}/>
              <meshStandardMaterial
                attach={inside ? "material-0" : "material"}
                vertexColors
                map={wall.kind === "glass" ? undefined : wallSurface?.map}
                bumpMap={wall.kind === "glass" ? undefined : wallSurface?.bumpMap}
                bumpScale={wall.kind === "glass" ? 0 : (wallSurface?.bumpScale ?? 0.025)}
                color={wallColor}
                roughness={wall.kind === "glass" ? 0.06 : (wallSurface?.roughness ?? 0.85)}
                metalness={wall.kind === "glass" ? 0.32 : 0.0}
                transparent={wall.kind === "glass"}
                opacity={wall.kind === "glass" ? 0.36 : 1}
              />
              {inside !== 0 && <meshStandardMaterial attach="material-1" vertexColors
                map={plaster?.map} bumpMap={plaster?.bumpMap} bumpScale={plaster?.bumpScale}
                color={wallColor} roughness={.88} />}
            </mesh>
            {/* Modern satin architectural baseboard skirting along floor line */}
            {isBaseSeg && wall.kind !== "glass" && wall.kind !== "parapet" && seg.height > 1.2 ? (
              <mesh position={[seg.centerX, 0.16, 0]} receiveShadow>
                <boxGeometry args={[seg.width + 0.01, 0.32, wall.thickness_ft + 0.05]} />
                <meshStandardMaterial color="#e7e3dc" roughness={0.48} metalness={0.04} />
              </mesh>
            ) : null}
          </group>
        )
      })}

      {/* Sleek charcoal granite coping cap on parapet / balcony walls */}
      {wall.kind === "parapet" ? (
        <mesh position={[0, effectiveHeight + 0.06, 0]} castShadow receiveShadow>
          <boxGeometry args={[length + 0.08, 0.14, wall.thickness_ft + 0.16]} />
          <meshStandardMaterial color="#334155" roughness={0.32} metalness={0.18} />
        </mesh>
      ) : null}

      {clamped.map((op) => {
        const opW = op.right - op.left
        const opH = op.top - op.bottom
        const opX = op.left + opW / 2 - length / 2
        const opY = op.bottom + opH / 2
        const frameT = wall.thickness_ft + 0.1

        if (op.kind === "sliding_door" && op.id.endsWith("-lift-door")) {
          return <group key={op.id} position={[opX,opY,0]}>
            <LiftEntrance width={opW} height={opH} depth={frameT} cutaway={cutaway}/>
          </group>
        }

        if (op.kind === "arch") {
          return (
            <group key={op.id} position={[opX, opY, 0]}>
              {/* Clean architectural casing trim for open arch */}
              <mesh position={[-opW / 2 + 0.06, 0, 0]}><boxGeometry args={[0.12, opH, frameT]} /><meshStandardMaterial color="#e5e0d8" roughness={0.65} /></mesh>
              <mesh position={[opW / 2 - 0.06, 0, 0]}><boxGeometry args={[0.12, opH, frameT]} /><meshStandardMaterial color="#e5e0d8" roughness={0.65} /></mesh>
              <mesh position={[0, opH / 2 - 0.06, 0]}><boxGeometry args={[opW, 0.12, frameT]} /><meshStandardMaterial color="#e5e0d8" roughness={0.65} /></mesh>
            </group>
          )
        }

        if (
          op.kind === "door" ||
          op.kind === "open_door" ||
          op.kind === "double_door" ||
          op.kind === "open_double_door" ||
          op.kind === "sliding_door" ||
          op.kind === "bifold_door" ||
          op.kind === "pocket_door" ||
          op.kind === "french_door" ||
          op.kind === "pivot_door"
        ) {
          const isMetalFrame =
            op.kind === "sliding_door" ||
            op.kind === "bifold_door" ||
            op.kind === "french_door" ||
            op.kind === "pivot_door"
          const leafH = Math.max(0.5, opH - 0.18)
          const singleLeafW = Math.max(0.4, opW - 0.24)
          const doubleLeafW = Math.max(0.3, opW / 2 - 0.16)
          const swingDir = op.swing === "out" ? -1 : 1
          const alwaysOpen = op.kind === "open_door" || op.kind === "open_double_door"
          const showOpen = Boolean(openDoors || alwaysOpen)
          const openAngle = showOpen ? (alwaysOpen ? 1.38 : 1.28) * swingDir : 0
          const frameColor = isMetalFrame ? "#1e293b" : "#3b2618"

          const standardDoor = (
            <group key={op.id} position={[opX, opY, 0]}>
              {/* Modern architectural door jamb casing */}
              <mesh position={[-opW / 2 + 0.08, 0, 0]} castShadow>
                <boxGeometry args={[0.16, opH, frameT]} />
                <meshStandardMaterial color={frameColor} roughness={isMetalFrame ? 0.32 : 0.48} metalness={isMetalFrame ? 0.65 : 0.06} />
              </mesh>
              <mesh position={[opW / 2 - 0.08, 0, 0]} castShadow>
                <boxGeometry args={[0.16, opH, frameT]} />
                <meshStandardMaterial color={frameColor} roughness={isMetalFrame ? 0.32 : 0.48} metalness={isMetalFrame ? 0.65 : 0.06} />
              </mesh>
              <mesh position={[0, opH / 2 - 0.08, 0]} castShadow>
                <boxGeometry args={[opW + 0.04, 0.16, frameT]} />
                <meshStandardMaterial color={frameColor} roughness={isMetalFrame ? 0.32 : 0.48} metalness={isMetalFrame ? 0.65 : 0.06} />
              </mesh>

              {op.kind === "sliding_door" ? (
                openDoors ? (
                  <>
                    {/* Slim matte-black aluminum sliding glass door (slid open for walkthrough) */}
                    <group position={[-opW * 0.24, 0, -0.06]}>
                      <mesh>
                        <boxGeometry args={[opW * 0.48, leafH, 0.07]} />
                        <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} roughness={0.05} metalness={0.35} />
                      </mesh>
                      <mesh position={[opW * 0.23, 0, 0]}>
                        <boxGeometry args={[0.08, leafH, 0.1]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.7} />
                      </mesh>
                    </group>
                    <group position={[-opW * 0.15, 0, 0.06]}>
                      <mesh>
                        <boxGeometry args={[opW * 0.48, leafH, 0.07]} />
                        <meshStandardMaterial color="#bae6fd" transparent opacity={0.3} roughness={0.05} metalness={0.35} />
                      </mesh>
                      <mesh position={[opW * 0.23, 0, 0]}>
                        <boxGeometry args={[0.08, leafH, 0.1]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.7} />
                      </mesh>
                    </group>
                  </>
                ) : (
                  <group>
                    <mesh position={[0, 0, 0]}>
                      <boxGeometry args={[opW - 0.22, leafH, 0.08]} />
                      <meshStandardMaterial color="#bae6fd" transparent opacity={0.36} roughness={0.05} metalness={0.35} />
                    </mesh>
                    <mesh position={[0, 0, 0]}>
                      <boxGeometry args={[0.1, leafH, 0.12]} />
                      <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.72} />
                    </mesh>
                    <mesh position={[0.12, -0.1, 0.08]}>
                      <boxGeometry args={[0.04, 1.2, 0.06]} />
                      <meshStandardMaterial color="#0f172a" roughness={0.25} metalness={0.85} />
                    </mesh>
                  </group>
                )
              ) : op.kind === "bifold_door" ? (
                (() => {
                  // Luxury 4-leaf matte-black aluminum & glass accordion bi-fold door
                  const leafW = Math.max(0.5, (opW - 0.28) / 4)
                  const foldAngle = openDoors ? 1.28 : 0.82
                  const stepX = leafW * Math.cos(foldAngle)
                  const depthZ = leafW * Math.sin(foldAngle) * 0.5 * swingDir
                  return (
                    <group>
                      {/* Bottom & top aluminum track rails */}
                      <mesh position={[0, -opH / 2 + 0.04, 0]}>
                        <boxGeometry args={[opW, 0.06, 0.16]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.75} />
                      </mesh>
                      {[0, 1, 2, 3].map((idx) => {
                        const isEven = idx % 2 === 0
                        const rot = (isEven ? foldAngle : -foldAngle) * swingDir
                        const cx = -opW / 2 + 0.16 + idx * stepX + stepX / 2
                        return (
                          <group key={idx} position={[cx, 0, depthZ]} rotation={[0, rot, 0]}>
                            <mesh>
                              <boxGeometry args={[leafW - 0.06, leafH, 0.06]} />
                              <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} roughness={0.05} metalness={0.35} />
                            </mesh>
                            {/* Slim black aluminum stile borders */}
                            <mesh position={[-leafW / 2 + 0.05, 0, 0]}>
                              <boxGeometry args={[0.09, leafH, 0.1]} />
                              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} />
                            </mesh>
                            <mesh position={[leafW / 2 - 0.05, 0, 0]}>
                              <boxGeometry args={[0.09, leafH, 0.1]} />
                              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} />
                            </mesh>
                            <mesh position={[0, leafH / 2 - 0.05, 0]}>
                              <boxGeometry args={[leafW, 0.09, 0.1]} />
                              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} />
                            </mesh>
                            <mesh position={[0, -leafH / 2 + 0.05, 0]}>
                              <boxGeometry args={[leafW, 0.09, 0.1]} />
                              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} />
                            </mesh>
                          </group>
                        )
                      })}
                    </group>
                  )
                })()
              ) : op.kind === "pocket_door" ? (
                (() => {
                  // Sleek modern concealed pocket sliding door (retracted halfway in Orbit, 85% open in Walkthrough)
                  const visibleW = singleLeafW * (openDoors ? 0.16 : 0.48)
                  return (
                    <group>
                      {/* Top concealed aluminum slider track */}
                      <mesh position={[0, opH / 2 - 0.14, 0]}>
                        <boxGeometry args={[opW - 0.18, 0.06, 0.14]} />
                        <meshStandardMaterial color="#334155" roughness={0.3} metalness={0.75} />
                      </mesh>
                      {/* Flush teak door leaf partially slid into wall pocket */}
                      <mesh position={[-opW / 2 + 0.14 + visibleW / 2, 0, 0]} castShadow>
                        <boxGeometry args={[visibleW, leafH, 0.14]} />
                        <meshStandardMaterial
                          map={doorTeak?.map}
                          bumpMap={doorTeak?.bumpMap}
                          bumpScale={0.04}
                          color="#efe2d4"
                          roughness={0.4}
                          metalness={0.08}
                        />
                      </mesh>
                      {/* Recessed brushed-chrome edge pocket pull */}
                      <mesh position={[-opW / 2 + 0.14 + visibleW - 0.06, -0.25, 0]}>
                        <boxGeometry args={[0.06, 0.65, 0.17]} />
                        <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.9} />
                      </mesh>
                    </group>
                  )
                })()
              ) : op.kind === "french_door" ? (
                (() => {
                  // Slim matte-black multi-pane glass French Double Doors
                  const fAngle = openDoors ? 1.28 * swingDir : 0
                  const renderFrenchLeaf = (xOffset: number) => (
                    <group position={[xOffset, 0, 0]}>
                      <mesh>
                        <boxGeometry args={[doubleLeafW - 0.04, leafH, 0.07]} />
                        <meshStandardMaterial color="#bae6fd" transparent opacity={0.36} roughness={0.05} metalness={0.38} />
                      </mesh>
                      {/* Outer slim black steel frame */}
                      <mesh position={[-doubleLeafW / 2 + 0.05, 0, 0]}><boxGeometry args={[0.1, leafH, 0.12]} /><meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} /></mesh>
                      <mesh position={[doubleLeafW / 2 - 0.05, 0, 0]}><boxGeometry args={[0.1, leafH, 0.12]} /><meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} /></mesh>
                      <mesh position={[0, leafH / 2 - 0.05, 0]}><boxGeometry args={[doubleLeafW, 0.1, 0.12]} /><meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} /></mesh>
                      <mesh position={[0, -leafH / 2 + 0.14, 0]}><boxGeometry args={[doubleLeafW, 0.28, 0.12]} /><meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} /></mesh>
                      {/* Horizontal designer glazing muntin bars */}
                      {[-0.22, 0.08, 0.34].map((frac) => (
                        <mesh key={frac} position={[0, leafH * frac, 0]}>
                          <boxGeometry args={[doubleLeafW - 0.08, 0.06, 0.1]} />
                          <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.72} />
                        </mesh>
                      ))}
                    </group>
                  )
                  return (
                    <>
                      <group position={[-opW / 2 + 0.14, 0, 0]} rotation={[0, fAngle, 0]}>
                        {renderFrenchLeaf(doubleLeafW / 2)}
                        <mesh position={[doubleLeafW - 0.16, -0.35, 0.1]}>
                          <boxGeometry args={[0.18, 0.06, 0.08]} />
                          <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.9} />
                        </mesh>
                      </group>
                      <group position={[opW / 2 - 0.14, 0, 0]} rotation={[0, -fAngle, 0]}>
                        {renderFrenchLeaf(-doubleLeafW / 2)}
                        <mesh position={[-doubleLeafW + 0.16, -0.35, 0.1]}>
                          <boxGeometry args={[0.18, 0.06, 0.08]} />
                          <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.9} />
                        </mesh>
                      </group>
                    </>
                  )
                })()
              ) : op.kind === "pivot_door" ? (
                (() => {
                  // Oversized luxury contemporary architectural pivot door (offset pivot axis)
                  const pivotOffset = singleLeafW * 0.22
                  const pAngle = (openDoors ? 1.32 : 0.42) * swingDir
                  return (
                    <group position={[-opW / 2 + 0.14 + pivotOffset, 0, 0]} rotation={[0, pAngle, 0]}>
                      <mesh position={[singleLeafW / 2 - pivotOffset, 0, 0]} castShadow>
                        <boxGeometry args={[singleLeafW, leafH, 0.2]} />
                        <meshStandardMaterial
                          map={doorTeak?.map}
                          bumpMap={doorTeak?.bumpMap}
                          bumpScale={0.05}
                          color="#ffffff"
                          roughness={0.36}
                          metalness={0.08}
                        />
                      </mesh>
                      {/* Matte-black perimeter edge inlay & vertical sidelight accent strip */}
                      <mesh position={[singleLeafW * 0.12 - pivotOffset, 0, 0]}>
                        <boxGeometry args={[0.14, leafH, 0.22]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.75} />
                      </mesh>
                      {/* Full-height brushed-gold architectural pull bar on both faces */}
                      <mesh position={[singleLeafW - pivotOffset - 0.34, 0, 0.16]}>
                        <cylinderGeometry args={[0.045, 0.045, leafH * 0.68, 12]} />
                        <meshStandardMaterial color="#d4af37" roughness={0.2} metalness={0.92} />
                      </mesh>
                      <mesh position={[singleLeafW - pivotOffset - 0.34, 0, -0.16]}>
                        <cylinderGeometry args={[0.045, 0.045, leafH * 0.68, 12]} />
                        <meshStandardMaterial color="#d4af37" roughness={0.2} metalness={0.92} />
                      </mesh>
                    </group>
                  )
                })()
              ) : op.kind === "double_door" || op.kind === "open_double_door" ? (
                showOpen ? (
                  <>
                    {/* Designer Burma Teak double door hinged cleanly open */}
                    <group position={[-opW / 2 + 0.14, 0, 0]} rotation={[0, (alwaysOpen ? 1.38 : 1.25) * swingDir, 0]}>
                      <mesh position={[doubleLeafW / 2, 0, 0]} castShadow>
                        <boxGeometry args={[doubleLeafW, leafH, 0.16]} />
                        <meshStandardMaterial
                          map={doorTeak?.map}
                          bumpMap={doorTeak?.bumpMap}
                          bumpScale={0.045}
                          color="#ffffff"
                          roughness={0.4}
                          metalness={0.08}
                        />
                      </mesh>
                      <mesh position={[doubleLeafW - 0.24, -0.1, 0.13]}>
                        <cylinderGeometry args={[0.035, 0.035, 2.2, 10]} />
                        <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.9} />
                      </mesh>
                    </group>
                    <group position={[opW / 2 - 0.14, 0, 0]} rotation={[0, -(alwaysOpen ? 1.38 : 1.25) * swingDir, 0]}>
                      <mesh position={[-doubleLeafW / 2, 0, 0]} castShadow>
                        <boxGeometry args={[doubleLeafW, leafH, 0.16]} />
                        <meshStandardMaterial
                          map={doorTeak?.map}
                          bumpMap={doorTeak?.bumpMap}
                          bumpScale={0.045}
                          color="#ffffff"
                          roughness={0.4}
                          metalness={0.08}
                        />
                      </mesh>
                      <mesh position={[-doubleLeafW + 0.24, -0.1, 0.13]}>
                        <cylinderGeometry args={[0.035, 0.035, 2.2, 10]} />
                        <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.9} />
                      </mesh>
                    </group>
                  </>
                ) : (
                  <>
                    <mesh position={[-opW / 4, 0, 0]} castShadow>
                      <boxGeometry args={[opW / 2 - 0.15, leafH, 0.16]} />
                      <meshStandardMaterial
                        map={doorTeak?.map}
                        bumpMap={doorTeak?.bumpMap}
                        bumpScale={0.045}
                        color="#ffffff"
                        roughness={0.4}
                        metalness={0.08}
                      />
                    </mesh>
                    <mesh position={[opW / 4, 0, 0]} castShadow>
                      <boxGeometry args={[opW / 2 - 0.15, leafH, 0.16]} />
                      <meshStandardMaterial
                        map={doorTeak?.map}
                        bumpMap={doorTeak?.bumpMap}
                        bumpScale={0.045}
                        color="#ffffff"
                        roughness={0.4}
                        metalness={0.08}
                      />
                    </mesh>
                    {[-0.22, 0.22].map((hx) => (
                      <React.Fragment key={hx}>
                        <mesh position={[hx, -0.1, 0.13]}>
                          <cylinderGeometry args={[0.035, 0.035, 2.2, 10]} />
                          <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.9} />
                        </mesh>
                        <mesh position={[hx, -0.1, -0.13]}>
                          <cylinderGeometry args={[0.035, 0.035, 2.2, 10]} />
                          <meshStandardMaterial color="#d4af37" roughness={0.22} metalness={0.9} />
                        </mesh>
                      </React.Fragment>
                    ))}
                  </>
                )
              ) : (
                <group position={[-opW / 2 + 0.14, 0, 0]} rotation={[0, openAngle, 0]}>
                  {/* Modern grooved flush teak door (closed or permanently open for open_door) */}
                  <mesh position={[singleLeafW / 2, 0, 0]} castShadow>
                    <boxGeometry args={[singleLeafW, leafH, 0.15]} />
                    <meshStandardMaterial
                      map={doorTeak?.map}
                      bumpMap={doorTeak?.bumpMap}
                      bumpScale={0.04}
                      color="#f2e6da"
                      roughness={0.42}
                      metalness={0.06}
                    />
                  </mesh>
                  <mesh position={[Math.max(0.24, singleLeafW - 0.3), -0.35, 0.12]}>
                    <boxGeometry args={[0.24, 0.06, 0.08]} />
                    <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.85} />
                  </mesh>
                  <mesh position={[Math.max(0.24, singleLeafW - 0.3), -0.35, -0.12]}>
                    <boxGeometry args={[0.24, 0.06, 0.08]} />
                    <meshStandardMaterial color="#1e293b" roughness={0.25} metalness={0.85} />
                  </mesh>
                </group>
              )}
            </group>
          )
          if ((op.kind === "door" || op.kind === "open_door") && !cutaway &&
              Math.abs(opW - 3) < 0.001 && Math.abs(opH - 7) < 0.001 &&
              Math.abs(wall.thickness_ft - 0.375) < 0.001) {
            return (
              <AssetGroup key={op.id} fallback={standardDoor}>
                <group position={[opX, op.bottom, 0]} scale={feetPerMetre}>
                  <ArchitecturalAsset name="teak-entry-3x7" swing={openAngle} />
                </group>
              </AssetGroup>
            )
          }
          return standardDoor
        }

        if (op.kind === "window" || op.kind === "french_window" || op.kind === "ventilator") {
          if (cutaway && !collidesUpper && op.bottom >= effectiveHeight - 0.8) return null
          const standardWindow = (
            <group key={op.id} position={[opX, opY, 0]}>
              {/* Reflective modern double-glazed glass */}
              <mesh position={[0, 0, 0]}>
                <boxGeometry args={[opW - 0.14, opH - 0.14, 0.06]} />
                <meshStandardMaterial
                  color="#bae6fd"
                  transparent
                  opacity={op.kind === "ventilator" ? 0.62 : 0.36}
                  roughness={0.05}
                  metalness={0.38}
                />
              </mesh>
              {/* Slim matte-anthracite UPVC / Aluminum perimeter frame */}
              <mesh position={[0, opH / 2 - 0.06, 0]}>
                <boxGeometry args={[opW + 0.02, 0.12, frameT]} />
                <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.68} />
              </mesh>
              <mesh position={[-opW / 2 + 0.06, 0, 0]}>
                <boxGeometry args={[0.12, opH, frameT]} />
                <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.68} />
              </mesh>
              <mesh position={[opW / 2 - 0.06, 0, 0]}>
                <boxGeometry args={[0.12, opH, frameT]} />
                <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.68} />
              </mesh>
              {/* Polished dark granite window sill ledge projecting inside/outside */}
              <mesh position={[0, -opH / 2 + 0.05, 0]} castShadow>
                <boxGeometry args={[opW + 0.18, 0.14, frameT + 0.16]} />
                <meshStandardMaterial color="#334155" roughness={0.22} metalness={0.2} />
              </mesh>
              {/* Vertical mullions (or horizontal louvers for ventilator) */}
              {op.kind === "ventilator" ? (
                [-0.25, 0, 0.25].map((frac) => (
                  <mesh key={frac} position={[0, opH * frac, 0]} rotation={[0.35, 0, 0]}>
                    <boxGeometry args={[opW - 0.18, 0.06, 0.24]} />
                    <meshStandardMaterial color="#475569" roughness={0.35} metalness={0.55} />
                  </mesh>
                ))
              ) : (
                <>
                  <mesh position={[0, 0, 0]}>
                    <boxGeometry args={[0.09, opH - 0.1, 0.14]} />
                    <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.7} />
                  </mesh>
                  {opW >= 5.5 ? (
                    <>
                      <mesh position={[-opW / 4, 0, 0]}>
                        <boxGeometry args={[0.07, opH - 0.1, 0.12]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.7} />
                      </mesh>
                      <mesh position={[opW / 4, 0, 0]}>
                        <boxGeometry args={[0.07, opH - 0.1, 0.12]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.32} metalness={0.7} />
                      </mesh>
                    </>
                  ) : null}
                </>
              )}
            </group>
          )
          if (cutaway || op.kind !== "window") return standardWindow
          const slider = Math.abs(opW - 4) < 0.001 && Math.abs(opH - 4) < 0.001
          // Dot the room centre against the wall's local +Z to find the indoor face.
          const side = bedroom ? Math.sign(
            dx * (bedroom.z + bedroom.length_ft / 2 - midZ) -
            dz * (bedroom.x + bedroom.width_ft / 2 - midX)
          ) : 0
          const drop = Math.min(effectiveHeight - 0.15, op.top + 0.85)
          const width = Math.min(opW + 1.6, op.left * 2 + opW - 0.15, (length - op.right) * 2 + opW - 0.15)
          return (
            <React.Fragment key={op.id}>
              {slider ? (
                <AssetGroup fallback={standardWindow}>
                  <ArchitecturalAsset name="graphite-slider-4x4" position={[opX, op.bottom, 0]}
                    scale={[feetPerMetre, feetPerMetre, wall.thickness_ft / 0.1143]} />
                </AssetGroup>
              ) : standardWindow}
              {side !== 0 && width >= opW && drop > op.top && (
                <AssetGroup>
                  <group position={[opX, 0, side * (wall.thickness_ft / 2 + 0.33)]}
                    rotation={[0, side < 0 ? Math.PI : 0, 0]}>
                    <ArchitecturalAsset name="flax-curtains" scale={[width / 2.18, drop / 2.47, feetPerMetre]} />
                  </group>
                </AssetGroup>
              )}
            </React.Fragment>
          )
        }
        return null
      })}
    </group>
  )
}

function FloorLevelGroup({
  studio10,
  bakeKey,
  compiled,
  elevationY,
  cutaway,
  showLabels,
  showFurniture,
  showCeilings,
  openDoors,
  walkthrough,
  unit,
  selectedRoomId,
  errorSpaceIds,
  onSelectRoom,
  onWalkToPoint,
}: {
  compiled: CompiledFloor
  studio10: boolean
  bakeKey?: string
  elevationY: number
  cutaway: boolean
  showLabels: boolean
  showFurniture: boolean
  showCeilings?: boolean
  openDoors?: boolean
  walkthrough?: boolean
  unit: AreaUnit
  selectedRoomId?: string | null
  errorSpaceIds?: Set<string>
  onSelectRoom?: (floorId: string, roomId: string) => void
  onWalkToPoint?: (x: number, z: number) => void
}) {
  const openingsByWall = React.useMemo(() => {
    const map = new Map<string, CompiledOpening[]>()
    for (const op of compiled.openings) {
      const list = map.get(op.wall_id) ?? []
      list.push(op)
      map.set(op.wall_id, list)
    }
    return map
  }, [compiled.openings])

  const colPlaster = React.useMemo(() => getArchitecturalTextureSet("wall_parapet"), [])

  return (
    <group position={[0, elevationY, 0]}>
      {elevationY > 0 && <SlabEdge floor={compiled} />}
      {compiled.rooms.map((room, roomIndex) => (
        <React.Fragment key={room.id}>
          <RoomFloorMesh
            room={room}
            lightingFloor={bakeKey && showCeilings ? compiled : undefined}
            daylight={bakeKey && showCeilings ? daylightUrl(bakeKey, roomIndex) : undefined}
            slabThickness={compiled.slab_thickness_ft}
            defaultFloorHeight={compiled.default_wall_height_ft}
            unit={unit}
            showLabel={showLabels}
            selected={selectedRoomId === room.id}
            isError={Boolean(errorSpaceIds?.has(room.id))}
            walkthrough={walkthrough}
            onClick={() => onSelectRoom?.(compiled.id, room.id)}
            onWalkToPoint={onWalkToPoint}
          />
          {showCeilings && !(room.type === "staircase" && compiled.stairs.length) ? <RoomCeilingMesh room={room} /> : null}
        </React.Fragment>
      ))}
      {compiled.walls.map((wall) => (
        <WallMesh
          key={wall.id}
          wall={wall}
          footprint={compiled.footprint}
          bedroom={showFurniture && wall.kind === "exterior"
            ? compiled.rooms.find((room) => room.type === "bedroom" && wall.space_ids.includes(room.id))
            : undefined}
          openings={openingsByWall.get(wall.id) ?? []}
          defaultFloorHeight={compiled.default_wall_height_ft}
          cutaway={cutaway}
          openDoors={openDoors}
          errorSpaceIds={errorSpaceIds}
        />
      ))}
      {compiled.columns.map((col) => {
        const h = cutaway ? Math.min(compiled.default_wall_height_ft, 3.6) : compiled.default_wall_height_ft
        return (
          <mesh key={col.id} position={[col.x, h / 2, col.z]} castShadow receiveShadow>
            <boxGeometry args={[col.width_ft+.012, h, col.depth_ft+.012]} />
            <meshStandardMaterial
              map={colPlaster?.map}
              bumpMap={colPlaster?.bumpMap}
              bumpScale={0.03}
              color="#eceae4"
              roughness={0.82}
            />
          </mesh>
        )
      })}
      {compiled.stairs.map((st) => (
        <StairMesh
          key={st.id}
          stair={st}
          floorHeight={compiled.default_wall_height_ft + compiled.slab_thickness_ft}
        />
      ))}
      {showFurniture && studio10 && <StudioDetails floor={compiled} cutaway={cutaway} />}
      {showFurniture
        ? compiled.furniture.map((item) => {
          const room = compiled.rooms.find(r => r.id === item.space_id)
          const upgrade = studio10 && room && studioFurniture(item, room)
          const original = (
            <ModernFurnitureMesh
              key={item.id}
              item={item}
              furniture={compiled.furniture}
              room={room}
              cutaway={cutaway}
              floorHeight={compiled.default_wall_height_ft}
            />
          )
          return upgrade ? <AssetGroup key={item.id} fallback={original}>{upgrade}</AssetGroup> : original
        })
        : null}
    </group>
  )
}

// ---------- Modern Plot, Landscaped Turf, Capped Compound Wall & Asphalt Road ----------

function PlotSite({
  plan,
  walkthrough,
  onWalkToPoint,
}: {
  plan: ArchitecturalPlanDocument
  walkthrough?: boolean
  onWalkToPoint?: (x: number, z: number) => void
}) {
  const { width_ft: pw, length_ft: pl, boundary_wall_height_ft: bh, road } = plan.plot
  const grassPack = React.useMemo(() => {
    const base = getFloorMaterialSet("grass")
    if (!base) return null
    const map = base.map.clone()
    map.needsUpdate = true
    map.repeat.set(Math.max(2, pw / 8), Math.max(2, pl / 8))
    const bumpMap = base.bumpMap.clone()
    bumpMap.needsUpdate = true
    bumpMap.repeat.set(Math.max(2, pw / 8), Math.max(2, pl / 8))
    return { map, bumpMap }
  }, [pw, pl])

  const roadSet = React.useMemo(() => getArchitecturalTextureSet("asphalt_road"), [])
  const compoundSet = React.useMemo(() => getArchitecturalTextureSet("wall_exterior"), [])

  React.useEffect(
    () => () => {
      grassPack?.map.dispose()
      grassPack?.bumpMap.dispose()
    },
    [grassPack]
  )

  const cx = pw / 2
  const cz = pl / 2
  const wallT = 0.6
  const rw = Math.min(20, Math.max(8, road.width_ft * 0.45))
  const rLen = Math.max(4, road.length_ft)

  const roadGeom = () => {
    if (road.side === "E") return { pos: [pw + rw / 2 + 0.6, -0.58, cz] as const, args: [rw, 0.26, rLen] as const }
    if (road.side === "W") return { pos: [-rw / 2 - 0.6, -0.58, cz] as const, args: [rw, 0.26, rLen] as const }
    if (road.side === "N") return { pos: [cx, -0.58, -rw / 2 - 0.6] as const, args: [rLen, 0.26, rw] as const }
    return { pos: [cx, -0.58, pl + rw / 2 + 0.6] as const, args: [rLen, 0.26, rw] as const }
  }
  const rg = roadGeom()

  return (
    <group>
      {/* Landscaped grass plot */}
      <mesh
        position={[cx, -0.78, cz]}
        receiveShadow
        onClick={
          walkthrough
            ? (e) => {
                e.stopPropagation()
                if (e.delta <= 6) onWalkToPoint?.(e.point.x, e.point.z)
              }
            : undefined
        }
      >
        <boxGeometry args={[pw, 0.5, pl]} />
        <meshStandardMaterial
          map={grassPack?.map}
          bumpMap={grassPack?.bumpMap}
          bumpScale={0.06}
          color="#d8eac8"
          roughness={0.94}
        />
      </mesh>

      {/* Modern asphalt road with subtle aggregate grain */}
      <mesh
        position={[rg.pos[0], rg.pos[1], rg.pos[2]]}
        receiveShadow
        onClick={
          walkthrough
            ? (e) => {
                e.stopPropagation()
                if (e.delta <= 6) onWalkToPoint?.(e.point.x, e.point.z)
              }
            : undefined
        }
      >
        <boxGeometry args={[rg.args[0], rg.args[1], rg.args[2]]} />
        <meshStandardMaterial
          map={roadSet?.map}
          bumpMap={roadSet?.bumpMap}
          bumpScale={0.05}
          color="#ffffff"
          roughness={0.9}
        />
      </mesh>
      {!walkthrough ? (
        <LabelSprite
          position={[rg.pos[0], 0.9, rg.pos[2]]}
          title={road.label || `ROAD ${road.width_ft}'W × ${road.length_ft}'L`}
          heightWorld={1.6}
          bg="rgba(15,23,42,0.86)"
          border="rgba(100,116,139,0.7)"
          titleColor="#ffffff"
        />
      ) : null}

      {/* Modern textured compound wall with sleek dark granite coping cap */}
      {bh > 0 ? (
        <group>
          {road.side !== "N" ? (
            <group>
              <mesh position={[cx, bh / 2 - 0.55, 0]} castShadow receiveShadow>
                <boxGeometry args={[pw, bh, wallT]} />
                <meshStandardMaterial map={compoundSet?.map} bumpMap={compoundSet?.bumpMap} bumpScale={0.04} color="#ede9e0" roughness={0.86} />
              </mesh>
              <mesh position={[cx, bh - 0.5, 0]} castShadow>
                <boxGeometry args={[pw + 0.1, 0.14, wallT + 0.18]} />
                <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.18} />
              </mesh>
            </group>
          ) : null}
          {road.side !== "S" ? (
            <group>
              <mesh position={[cx, bh / 2 - 0.55, pl]} castShadow receiveShadow>
                <boxGeometry args={[pw, bh, wallT]} />
                <meshStandardMaterial map={compoundSet?.map} bumpMap={compoundSet?.bumpMap} bumpScale={0.04} color="#ede9e0" roughness={0.86} />
              </mesh>
              <mesh position={[cx, bh - 0.5, pl]} castShadow>
                <boxGeometry args={[pw + 0.1, 0.14, wallT + 0.18]} />
                <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.18} />
              </mesh>
            </group>
          ) : null}
          {road.side !== "W" ? (
            <group>
              <mesh position={[0, bh / 2 - 0.55, cz]} castShadow receiveShadow>
                <boxGeometry args={[wallT, bh, pl]} />
                <meshStandardMaterial map={compoundSet?.map} bumpMap={compoundSet?.bumpMap} bumpScale={0.04} color="#ede9e0" roughness={0.86} />
              </mesh>
              <mesh position={[0, bh - 0.5, cz]} castShadow>
                <boxGeometry args={[wallT + 0.18, 0.14, pl + 0.1]} />
                <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.18} />
              </mesh>
            </group>
          ) : null}
          {road.side !== "E" ? (
            <group>
              <mesh position={[pw, bh / 2 - 0.55, cz]} castShadow receiveShadow>
                <boxGeometry args={[wallT, bh, pl]} />
                <meshStandardMaterial map={compoundSet?.map} bumpMap={compoundSet?.bumpMap} bumpScale={0.04} color="#ede9e0" roughness={0.86} />
              </mesh>
              <mesh position={[pw, bh - 0.5, cz]} castShadow>
                <boxGeometry args={[wallT + 0.18, 0.14, pl + 0.1]} />
                <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.18} />
              </mesh>
            </group>
          ) : null}
        </group>
      ) : null}

      {!walkthrough ? (
        <group position={[pw + 4.2, 0.05, -2.5]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[2.1, 24]} /><meshStandardMaterial color="#ffffff" roughness={0.8} /></mesh>
          <mesh position={[0, 0.12, -0.5]} rotation={[-Math.PI / 2, 0, 0]}><coneGeometry args={[0.7, 2.2, 3]} /><meshStandardMaterial color="#dc2626" /></mesh>
          <LabelSprite position={[0, 1.35, -2.2]} title="N" heightWorld={1.6} bg="rgba(255,255,255,0.92)" border="rgba(220,38,38,0.8)" titleColor="#dc2626" />
        </group>
      ) : null}
    </group>
  )
}

function subscribeViewportOrTouch(cb: () => void) {
  if (typeof window === "undefined") return () => {}
  const mqCoarse = window.matchMedia("(pointer: coarse)")
  const mqNarrow = window.matchMedia("(max-width: 1023px)")
  mqCoarse.addEventListener("change", cb)
  mqNarrow.addEventListener("change", cb)
  return () => {
    mqCoarse.removeEventListener("change", cb)
    mqNarrow.removeEventListener("change", cb)
  }
}

function getViewportOrTouchSnapshot(): boolean {
  if (typeof window === "undefined") return false
  return (
    window.matchMedia("(pointer: coarse)").matches ||
    window.matchMedia("(max-width: 1023px)").matches ||
    navigator.maxTouchPoints > 0
  )
}

function getViewportOrTouchServerSnapshot(): boolean {
  return false
}

function useIsCompactOrTouch(): boolean {
  return React.useSyncExternalStore(
    subscribeViewportOrTouch,
    getViewportOrTouchSnapshot,
    getViewportOrTouchServerSnapshot
  )
}

const qualityCaps = { "Ultra HD": 3, Balanced: 2, Performance: 1.25 }
type Quality = keyof typeof qualityCaps
const qualityKey = "oneinfra.renderQuality"

function savedQuality(): Quality {
  try {
    const value = localStorage.getItem(qualityKey)
    if (value === "Balanced" || value === "Performance") return value
  } catch { /* Storage can be disabled in private browsers. */ }
  return "Ultra HD"
}

function AdaptiveResolution({ quality, compact }: { quality: Quality; compact: boolean }) {
  const last = React.useRef(new THREE.Vector3())
  const motion = React.useRef({ until: 0, slowFrames: 0, slow: false })
  useFrame(({ camera, size, viewport, setDpr }, delta) => {
    const now = performance.now()
    const m = motion.current
    // Track the camera itself so damping, presets and room focus count as motion.
    if (last.current.distanceToSquared(camera.position) > 0.000001) {
      if (now >= m.until) {
        m.slowFrames = 0
        m.slow = false
      }
      if (delta > 1 / 28 && ++m.slowFrames >= 4) m.slow = true
      last.current.copy(camera.position)
      m.until = now + 280
    }
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    const lowMemory = memory !== undefined && memory <= 4
    const pixels = lowMemory ? 2_500_000 : compact ? 4_000_000 : 9_000_000
    const limit = Math.sqrt(pixels / Math.max(1, size.width * size.height))
    const movingCap = m.slow || lowMemory || quality === "Performance" ? 1 : 1.5
    const dpr = Math.min(Math.max(1, window.devicePixelRatio), qualityCaps[quality],
      limit, now < m.until ? movingCap : Infinity)
    if (viewport.dpr !== dpr) setDpr(dpr)
  })
  return null
}

function CameraRig({
  studio10,
  plan,
  levelMode,
  cameraRequest,
  focusRoom,
  compassNeedleRef,
}: {
  studio10: boolean
  plan: ArchitecturalPlanDocument
  levelMode: ViewLevelMode
  cameraRequest?: { preset: CameraPreset; seq: number } | null
  focusRoom?: { floorId: string; roomId: string; seq: number } | null
  compassNeedleRef: React.RefObject<SVGGElement | null>
}) {
  const { camera, size } = useThree()
  const controlsRef = React.useRef<OrbitControlsImpl | null>(null)
  const animRef = React.useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null)
  const dirVecRef = React.useRef(new THREE.Vector3())
  const opticsInitRef = React.useRef(false)

  const cx = plan.plot.width_ft / 2
  const cz = plan.plot.length_ft / 2
  const span = Math.max(plan.plot.width_ft, plan.plot.length_ft)
  const stack = getFloorElevationFt(plan.floors, plan.floors.length)
  const targetY = levelMode === "exploded" ? (stack + (plan.floors.length-1)*12)/2 : levelMode === "all" ? stack/2 : 2
  // Fit both axes at the highest visible floor, including narrow split views.
  const aspect = Math.max(.1, size.width / Math.max(1,size.height))
  const topY = targetY*2 + Math.max(plan.plot.width_ft/aspect,plan.plot.length_ft)*.57/Math.tan(19*Math.PI/180)

  const setPreset = React.useCallback(
    (preset: CameraPreset) => {
      const target = new THREE.Vector3(cx, targetY, cz)
      if (preset === "top") {
        animRef.current = { pos: new THREE.Vector3(cx, topY, cz + 0.01), target }
      } else if (preset === "front") {
        const dist = span * 1.5
        const side = plan.plot.road.side
        if (side === "N") animRef.current = { pos: new THREE.Vector3(cx, targetY + 14, cz - dist), target }
        else if (side === "S") animRef.current = { pos: new THREE.Vector3(cx, targetY + 14, cz + dist), target }
        else if (side === "W") animRef.current = { pos: new THREE.Vector3(cx - dist, targetY + 14, cz), target }
        else animRef.current = { pos: new THREE.Vector3(cx + dist, targetY + 14, cz), target }
      } else if (preset === "side") {
        animRef.current = { pos: new THREE.Vector3(cx - span * 1.45, targetY + 18, cz + span * 0.45), target }
      } else {
        animRef.current = { pos: new THREE.Vector3(cx + span * (plan.plot.road.side === "W" ? -1.12 : 1.12), span * 1.02, cz + span * 1.12), target }
      }
    },
    [cx, cz, span, targetY, topY, plan.plot.road.side]
  )

  React.useEffect(() => { if (cameraRequest) setPreset(cameraRequest.preset) }, [cameraRequest, setPreset])

  React.useEffect(() => {
    if (!focusRoom) return
    const fIdx = plan.floors.findIndex((f) => f.id === focusRoom.floorId)
    const floor = plan.floors[fIdx]
    const sp = floor?.built_up_area.spaces.find((r) => r.id === focusRoom.roomId)
    if (!floor || !sp) return
    const elev =
      levelMode === "exploded"
        ? getFloorElevationFt(plan.floors, fIdx) + fIdx * 12
        : levelMode === "all"
          ? getFloorElevationFt(plan.floors, fIdx)
          : 0
    const rx = sp.position.x_ft + sp.size.width_ft / 2
    const rz = sp.position.z_ft + sp.size.length_ft / 2
    if (/^(lift|elevator)$/i.test(sp.name)) {
      const entry = floor.built_up_area.custom_walls.find(w => w.doors.some(d => d.id.endsWith("-lift-door")))
      if (entry) {
        const dx = entry.end.x_ft-entry.start.x_ft, dz = entry.end.z_ft-entry.start.z_ft
        const length = Math.hypot(dx,dz) || 1
        animRef.current = {
          pos: new THREE.Vector3(rx-11*dz/length+5*dx/length,elev+12,rz+11*dx/length+5*dz/length),
          target: new THREE.Vector3(rx-4*dz/length,elev+1.2,rz+4*dx/length)
        }
        return
      }
    }
    // Look towards the fronts of the fitted cabinets and headboards.
    if (studio10 && levelMode === floor.id && ["bedroom", "kitchen", "living", "dining", "bathroom"].includes(sp.type)) {
      const kitchen = sp.type === "kitchen"
      const close = sp.type === "dining" || sp.type === "bathroom"
      const dist = Math.max(close ? 13 : 16, (close ? 9 : 13) / aspect)
      const target = new THREE.Vector3(rx, elev + 1.4, rz)
      if (sp.type === "living") target.z -= 1.8
      if (kitchen) target.add(new THREE.Vector3(1, 0, .9))
      const offset = new THREE.Vector3(-.56, .86, kitchen ? -.54 : .44)
      animRef.current = { pos: target.clone().addScaledVector(offset, dist), target }
      return
    }
    const dist = Math.max(16, Math.max(sp.size.width_ft, sp.size.length_ft) * 1.55)
    animRef.current = {
      pos: new THREE.Vector3(rx + dist * 0.72, elev + dist * 0.95, rz + dist * 0.72),
      target: new THREE.Vector3(rx, elev + 1.2, rz),
    }
  }, [focusRoom, plan.floors, levelMode, studio10, aspect])

  useFrame((state, delta) => {
    // Restore exterior dollhouse optics on first frame (e.g., when returning from Walkthrough)
    if (!opticsInitRef.current) {
      opticsInitRef.current = true
      const cam = state.camera as THREE.PerspectiveCamera
      const comingFromWalkthrough = cam.isPerspectiveCamera && Math.abs(cam.fov - 38) > 1
      if (cam.isPerspectiveCamera) {
        cam.fov = 38
        cam.near = 0.5
        cam.updateProjectionMatrix()
      }
      if (comingFromWalkthrough) {
        setPreset("iso")
      }
    }

    // Update live True North HUD compass arrow (World North = -Z)
    const needle = compassNeedleRef.current
    if (needle) {
      camera.getWorldDirection(dirVecRef.current)
      const dx = dirVecRef.current.x
      const dz = dirVecRef.current.z
      if (dx * dx + dz * dz > 1e-4) {
        const deg = -(Math.atan2(dx, -dz) * 180) / Math.PI
        needle.setAttribute("transform", `rotate(${deg.toFixed(1)} 22 22)`)
      }
    }

    const anim = animRef.current
    const ctrl = controlsRef.current
    if (!anim || !ctrl) return
    const t = Math.min(1, delta * 5.2)
    state.camera.position.lerp(anim.pos, t)
    ctrl.target.lerp(anim.target, t)
    ctrl.update()
    if (state.camera.position.distanceTo(anim.pos) < 0.15 && ctrl.target.distanceTo(anim.target) < 0.1) {
      animRef.current = null
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[cx, targetY, cz]}
      enableDamping
      dampingFactor={0.07}
      minDistance={12}
      maxDistance={Math.max(span * 3.8,topY)}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => { animRef.current = null }}
    />
  )
}

interface WalkTargetState {
  x: number
  z: number
  y: number
}

function FirstPersonRig({
  routes, floorIndex, onFloorChange,
  plan,
  activeFloorCompiled,
  floorElevationY,
  colliders,
  wallCollision,
  initialSpawn,
  teleportRequest,
  joystickRef,
  walkTargetRef,
  pointerLockRequestSeq,
  onPointerLockChange,
  onCurrentRoomChange,
  onExitWalkthrough,
  compassNeedleRef,
}: {
  plan: ArchitecturalPlanDocument
  activeFloorCompiled: CompiledFloor | undefined
  routes: StairRoute[]
  floorIndex: number
  onFloorChange: (level: number) => void
  floorElevationY: number
  colliders: WallCollider[]
  wallCollision: boolean
  initialSpawn: WalkthroughSpawn
  teleportRequest: { spawn: WalkthroughSpawn; seq: number } | null
  joystickRef: React.MutableRefObject<JoystickVector>
  walkTargetRef: React.MutableRefObject<WalkTargetState | null>
  pointerLockRequestSeq: number
  onPointerLockChange: (locked: boolean) => void
  onCurrentRoomChange: (room: CompiledRoom | null) => void
  onExitWalkthrough: () => void
  compassNeedleRef: React.RefObject<SVGGElement | null>
}) {
  const { gl } = useThree()
  const bounds = React.useMemo(() => getWalkBounds(plan), [plan])

  const posRef = React.useRef({
    x: initialSpawn.x,
    y: floorElevationY + WALK_EYE_HEIGHT_FT,
    z: initialSpawn.z,
  })
  const yawRef = React.useRef(initialSpawn.yawRad)
  const pitchRef = React.useRef(initialSpawn.pitchRad)
  const keysRef = React.useRef<Set<string>>(new Set())
  const lookPointerRef = React.useRef<{ id: number; lastX: number; lastY: number } | null>(null)
  const ringGroupRef = React.useRef<THREE.Group | null>(null)
  const dirVecRef = React.useRef(new THREE.Vector3())
  const opticsInitRef = React.useRef(false)
  const lastRoomCheckRef = React.useRef<{ x: number; z: number; roomId: string | null }>({
    x: Number.NaN,
    z: Number.NaN,
    roomId: "__init__",
  })
  const lastAppliedTeleportSeq = React.useRef<number>(0)
  const climbing = React.useRef<StairRoute | null>(null)
  const lastPointerLockSeq = React.useRef<number>(0)

  // Apply explicit room / floor / front-view teleport requests
  React.useEffect(() => {
    if (!teleportRequest || teleportRequest.seq === lastAppliedTeleportSeq.current) return
    lastAppliedTeleportSeq.current = teleportRequest.seq
    const sp = teleportRequest.spawn
    climbing.current = null
    posRef.current.x = sp.x
    posRef.current.z = sp.z
    yawRef.current = sp.yawRad
    pitchRef.current = sp.pitchRad
    walkTargetRef.current = null
    lastRoomCheckRef.current.x = Number.NaN
  }, [teleportRequest, walkTargetRef])

  // Optional Desktop FPS Mouse-Lock request
  React.useEffect(() => {
    if (pointerLockRequestSeq <= lastPointerLockSeq.current) return
    lastPointerLockSeq.current = pointerLockRequestSeq
    const dom = gl.domElement
    if (document.pointerLockElement === dom) {
      document.exitPointerLock?.()
    } else {
      dom.requestPointerLock?.()
    }
  }, [pointerLockRequestSeq, gl.domElement])

  // Keyboard, Drag-to-Look (Desktop + Mobile Touch), and Pointer-Lock listeners
  React.useEffect(() => {
    const dom = gl.domElement
    const keys = keysRef.current

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return
      }
      const code = e.code
      if (
        code === "KeyW" ||
        code === "KeyA" ||
        code === "KeyS" ||
        code === "KeyD" ||
        code === "KeyQ" ||
        code === "KeyE" ||
        code === "ArrowUp" ||
        code === "ArrowDown" ||
        code === "ArrowLeft" ||
        code === "ArrowRight" ||
        code === "ShiftLeft" ||
        code === "ShiftRight"
      ) {
        e.preventDefault()
        keys.add(code)
      } else if (code === "Escape") {
        if (document.pointerLockElement === dom) {
          document.exitPointerLock?.()
        } else {
          onExitWalkthrough()
        }
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code)
    }

    const handleBlur = () => {
      keys.clear()
      lookPointerRef.current = null
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return
      if (lookPointerRef.current !== null) return
      lookPointerRef.current = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY }
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (document.pointerLockElement === dom) return
      const active = lookPointerRef.current
      if (!active || active.id !== e.pointerId) return
      const dx = e.clientX - active.lastX
      const dy = e.clientY - active.lastY
      active.lastX = e.clientX
      active.lastY = e.clientY

      const sens = e.pointerType === "touch" ? 0.0052 : 0.0042
      // Street-View / Matterport natural drag-to-look
      yawRef.current += dx * sens
      pitchRef.current = Math.max(-1.15, Math.min(1.15, pitchRef.current + dy * sens))
    }

    const handlePointerUp = (e: PointerEvent) => {
      if (lookPointerRef.current?.id === e.pointerId) {
        lookPointerRef.current = null
      }
    }

    const handleMouseMoveLocked = (e: MouseEvent) => {
      if (document.pointerLockElement !== dom) return
      const sens = 0.0024
      yawRef.current -= e.movementX * sens
      pitchRef.current = Math.max(-1.15, Math.min(1.15, pitchRef.current - e.movementY * sens))
    }

    const handlePointerLockState = () => {
      onPointerLockChange(document.pointerLockElement === dom)
    }

    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("keyup", handleKeyUp)
    window.addEventListener("blur", handleBlur)
    dom.addEventListener("pointerdown", handlePointerDown)
    window.addEventListener("pointermove", handlePointerMove)
    window.addEventListener("pointerup", handlePointerUp)
    window.addEventListener("pointercancel", handlePointerUp)
    document.addEventListener("mousemove", handleMouseMoveLocked)
    document.addEventListener("pointerlockchange", handlePointerLockState)

    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
      window.removeEventListener("blur", handleBlur)
      dom.removeEventListener("pointerdown", handlePointerDown)
      window.removeEventListener("pointermove", handlePointerMove)
      window.removeEventListener("pointerup", handlePointerUp)
      window.removeEventListener("pointercancel", handlePointerUp)
      document.removeEventListener("mousemove", handleMouseMoveLocked)
      document.removeEventListener("pointerlockchange", handlePointerLockState)
      if (document.pointerLockElement === dom) {
        document.exitPointerLock?.()
      }
      onPointerLockChange(false)
      keys.clear()
    }
  }, [gl.domElement, onExitWalkthrough, onPointerLockChange])

  useFrame((state, rawDelta) => {
    if (!opticsInitRef.current) {
      opticsInitRef.current = true
      const cam = state.camera as THREE.PerspectiveCamera
      if (cam.isPerspectiveCamera) {
        cam.fov = 64
        cam.near = 0.15
        cam.updateProjectionMatrix()
      }
      state.camera.rotation.order = "YXZ"
    }

    const dt = Math.min(0.08, rawDelta)
    const keys = keysRef.current

    // Keyboard turning (ArrowLeft/Right or Q/E)
    const turnSpeed = 1.85
    if (keys.has("ArrowLeft") || keys.has("KeyQ")) yawRef.current += turnSpeed * dt
    if (keys.has("ArrowRight") || keys.has("KeyE")) yawRef.current -= turnSpeed * dt

    // Forward/Strafe input from keyboard + mobile virtual joystick
    let moveFwd = joystickRef.current.y
    let moveRight = joystickRef.current.x

    if (keys.has("KeyW") || keys.has("ArrowUp")) moveFwd += 1
    if (keys.has("KeyS") || keys.has("ArrowDown")) moveFwd -= 1
    if (keys.has("KeyD")) moveRight += 1
    if (keys.has("KeyA")) moveRight -= 1

    const hasManualMove = Math.abs(moveFwd) > 0.02 || Math.abs(moveRight) > 0.02
    if (hasManualMove) {
      walkTargetRef.current = null
    }

    const sprint = keys.has("ShiftLeft") || keys.has("ShiftRight")
    const speed = sprint ? 14.5 : 8.5

    let targetX = posRef.current.x
    let targetZ = posRef.current.z

    if (hasManualMove) {
      const len = Math.hypot(moveFwd, moveRight)
      const normFwd = len > 1 ? moveFwd / len : moveFwd
      const normRight = len > 1 ? moveRight / len : moveRight

      // Three.js YXZ forward = (-sin(yaw), -cos(yaw)), right = (cos(yaw), -sin(yaw))
      const sinY = Math.sin(yawRef.current)
      const cosY = Math.cos(yawRef.current)
      const dirX = -sinY * normFwd + cosY * normRight
      const dirZ = -cosY * normFwd - sinY * normRight

      targetX += dirX * speed * dt
      targetZ += dirZ * speed * dt
    } else if (walkTargetRef.current) {
      // Tap/Click-on-floor smooth Matterport-style glide
      const wt = walkTargetRef.current
      const dx = wt.x - posRef.current.x
      const dz = wt.z - posRef.current.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.45) {
        walkTargetRef.current = null
      } else {
        const step = Math.min(dist, 9.5 * dt)
        targetX += (dx / dist) * step
        targetZ += (dz / dist) * step
      }
    }

    const prevX = posRef.current.x
    const prevZ = posRef.current.z
    const candidate = resolveWalkMovement(
      prevX,
      prevZ,
      targetX,
      targetZ,
      colliders,
      wallCollision,
      bounds
    )

    const flight = climbing.current
    const resolved = navigateStairs(routes, flight ? routes.find(r =>
      r.id === flight.id && r.level === flight.level && r.x === flight.x && r.z === flight.z
    ) ?? null : null,
      floorIndex, floorElevationY, posRef.current, candidate)
    climbing.current = resolved.active
    if (resolved.floor !== floorIndex) {
      onFloorChange(resolved.floor)
      lastRoomCheckRef.current.x = Number.NaN
    }
    // Cancel tap-to-walk target if blocked by a solid wall
    if (
      walkTargetRef.current &&
      !hasManualMove &&
      Math.hypot(resolved.x - prevX, resolved.z - prevZ) < 0.015
    ) {
      walkTargetRef.current = null
    }

    posRef.current.x = resolved.x
    posRef.current.z = resolved.z

    // Smooth vertical eye-level glide when switching floors
    const desiredY = resolved.elevation + WALK_EYE_HEIGHT_FT
    posRef.current.y += (desiredY - posRef.current.y) * Math.min(1, dt * 8)

    state.camera.position.set(posRef.current.x, posRef.current.y, posRef.current.z)
    state.camera.rotation.set(pitchRef.current, yawRef.current, 0, "YXZ")

    // Animate tap-to-walk floor marker ring without React re-renders
    if (ringGroupRef.current) {
      const wt = walkTargetRef.current
      if (wt) {
        ringGroupRef.current.visible = true
        ringGroupRef.current.position.set(wt.x, floorElevationY + 0.06, wt.z)
        const pulse = 1 + Math.sin(state.clock.elapsedTime * 6) * 0.12
        ringGroupRef.current.scale.set(pulse, 1, pulse)
      } else {
        ringGroupRef.current.visible = false
      }
    }

    // Update live True North HUD compass arrow
    const needle = compassNeedleRef.current
    if (needle) {
      state.camera.getWorldDirection(dirVecRef.current)
      const dx = dirVecRef.current.x
      const dz = dirVecRef.current.z
      if (dx * dx + dz * dz > 1e-4) {
        const deg = -(Math.atan2(dx, -dz) * 180) / Math.PI
        needle.setAttribute("transform", `rotate(${deg.toFixed(1)} 22 22)`)
      }
    }

    // Throttled live current-room detection for HUD pill
    const lc = lastRoomCheckRef.current
    if (
      Number.isNaN(lc.x) ||
      Math.hypot(posRef.current.x - lc.x, posRef.current.z - lc.z) > 0.35
    ) {
      lc.x = posRef.current.x
      lc.z = posRef.current.z
      const room = findRoomAtPosition(activeFloorCompiled, posRef.current.x, posRef.current.z)
      const nextId = room?.id ?? null
      if (nextId !== lc.roomId) {
        lc.roomId = nextId
        onCurrentRoomChange(room)
      }
    }
  })

  return (
    <>
      <group ref={ringGroupRef} visible={false}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.55, 0.85, 28]} />
          <meshBasicMaterial color="#4f46e5" transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.22, 18]} />
          <meshBasicMaterial color="#6366f1" transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </>
  )
}

// Fixed photographic daylight per floor. Moving the camera must not move the sun.
function WalkthroughLight({ floor, elevation, size }: {
  floor: CompiledFloor
  elevation: number
  size: number
}) {
  const rig = React.useMemo(() => {
    const room = floor.rooms.find(r => r.type === "living") ??
      floor.rooms.filter(r => !r.is_cutout && r.type !== "parking")
        .sort((a,b) => b.width_ft*b.length_ft - a.width_ft*a.length_ft)[0]
    const cx = room ? room.x + room.width_ft / 2 : floor.footprint.x_ft + floor.footprint.width_ft / 2
    const cz = room ? room.z + room.length_ft / 2 : floor.footprint.z_ft + floor.footprint.length_ft / 2
    const windows = floor.openings.flatMap(op => {
      if (op.kind !== "window" && op.kind !== "french_window") return []
      const wall = floor.walls.find(w => w.id === op.wall_id && w.kind === "exterior")
      if (!wall) return []
      const dx = wall.x2 - wall.x1
      const dz = wall.z2 - wall.z1
      const length = Math.hypot(dx, dz)
      if (length < 0.01) return []
      const x = wall.x1 + dx * op.offset_ft / length
      const z = wall.z1 + dz * op.offset_ft / length
      const area = op.width_ft * op.height_ft
      const distance = Math.hypot(x - cx, z - cz)
      const score = area / (1 + distance) * (room && wall.space_ids.includes(room.id) ? 4 : 1)
      return [{ x, z, area, score, y: elevation + op.sill_height_ft + op.height_ft * 0.56 }]
    })
    const window = windows.sort((a, b) => b.score - a.score)[0]
    const target = new THREE.Object3D()
    target.position.set(cx, elevation + 2, cz)
    const reach = Math.max(floor.footprint.width_ft, floor.footprint.length_ft, 24)
    const angle = window ? Math.atan2(window.z - cz, window.x - cx) + 0.29 : 0.68
    const sun = new THREE.Vector3(Math.cos(angle), .48, Math.sin(angle)).multiplyScalar(reach * 1.6)
    sun.add(target.position)
    const lobby = floor.rooms.find(r => r.type === "passage" && /lobby/i.test(r.name))
    return { target, sun, window, reach, lobby, room }
  }, [floor, elevation])
  const half = rig.reach * .82
  return (
    <>
      <primitive object={rig.target} />
      <directionalLight
        key={`${floor.id}-${size}-${half}`}
        position={rig.sun} target={rig.target} castShadow intensity={3.7} color="#ffe2b5"
        shadow-mapSize-width={size} shadow-mapSize-height={size}
        shadow-camera-left={-half} shadow-camera-right={half}
        shadow-camera-top={half} shadow-camera-bottom={-half}
        shadow-camera-far={rig.reach * 4} shadow-normalBias={0.035}
        shadow-bias={-0.00018} shadow-radius={2.5}
      />
      {rig.window && (
        <pointLight position={[rig.window.x, rig.window.y, rig.window.z]}
          color="#fff1db" intensity={Math.min(110, rig.window.area * 3.4)} decay={1.85} distance={26} />
      )}
      {rig.lobby && <pointLight
        position={[rig.lobby.x+rig.lobby.width_ft/2, elevation+rig.lobby.ceiling_height_ft-.6, rig.lobby.z+rig.lobby.length_ft/2]}
        color="#ffe5c0" intensity={32} decay={2} distance={14}/>}
      {/* The ceiling panels are emissive, but don't illuminate nearby finishes on their own. */}
      {rig.room && rig.room.width_ft >= 9 && rig.room.length_ft >= 9 &&
        <pointLight position={[rig.target.position.x,elevation+rig.room.ceiling_height_ft-.7,rig.target.position.z]}
          color="#fff1da" intensity={38} decay={2} distance={16}/>}
      <hemisphereLight args={["#fffbf1", "#d0a783", .83]} />
      <ambientLight intensity={.23} />
    </>
  )
}

export function FloorPlan3D({
  projectSlug,
  plan,
  levelMode,
  cutaway,
  showLabels,
  showFurniture = true,
  unit,
  selectedRoomId,
  errorSpaceIds,
  cameraRequest,
  focusRoom,
  onSelectRoom,
  viewMode,
  onViewModeChange,
  allowWalkthrough = true,
  className,
}: FloorPlan3DProps) {
  const compassNeedleRef = React.useRef<SVGGElement | null>(null)
  const joystickRef = React.useRef<JoystickVector>({ x: 0, y: 0 })
  const walkTargetRef = React.useRef<WalkTargetState | null>(null)
  const isCompactOrTouch = useIsCompactOrTouch()
  const [quality, setQuality] = React.useState<Quality>(savedQuality)

  const [internalViewMode, setInternalViewMode] = React.useState<View3DMode>("orbit")
  const activeViewMode = viewMode ?? internalViewMode
  const isWalkthrough = FIRST_PERSON_ENABLED && allowWalkthrough && activeViewMode === "walkthrough"

  const [walkFloorOverride, setWalkFloorOverride] = React.useState<number | null>(null)
  const [wallCollision, setWallCollision] = React.useState(true)
  const [ceilingsEnabled, setCeilingsEnabled] = React.useState(true)
  const [manualJoystickOverride, setManualJoystickOverride] = React.useState<boolean | null>(null)
  const [pointerLocked, setPointerLocked] = React.useState(false)
  const [pointerLockSeq, setPointerLockSeq] = React.useState(0)
  const [currentWalkRoom, setCurrentWalkRoom] = React.useState<CompiledRoom | null>(null)
  const [teleportRequest, setTeleportRequest] = React.useState<{
    spawn: WalkthroughSpawn
    seq: number
  } | null>(null)

  const cx = plan.plot.width_ft / 2
  const cz = plan.plot.length_ft / 2
  const span = Math.max(plan.plot.width_ft, plan.plot.length_ft)

  // Always compile all floors once per plan update
  const allCompiledFloors = React.useMemo(
    () =>
      plan.floors.map((floor, idx) => ({
        compiled: compileFloor(floor),
        bakeKey: daylightKey(floor),
        baseElev: getFloorElevationFt(plan.floors, idx),
        levelIndex: idx,
      })),
    [plan.floors]
  )

  const routes = React.useMemo(() => allCompiledFloors.flatMap(({compiled,baseElev,levelIndex},i) =>
    compiled.stairs.filter(st => st.style === "u_turn" && allCompiledFloors[i+1]?.compiled.rooms.some(room =>
      room.is_cutout && st.x >= room.x-.05 && st.z >= room.z-.05 &&
      st.x+st.width_ft <= room.x+room.width_ft+.05 && st.z+st.length_ft <= room.z+room.length_ft+.05
    )).map(st => stairRoute(st,levelIndex,baseElev,allCompiledFloors[i+1].baseElev-baseElev))
  ), [allCompiledFloors])
  // In Walkthrough mode always render the real stacked multi-story building; in Orbit mode honor levelMode
  const visibleFloors = React.useMemo(() => {
    if (isWalkthrough || levelMode === "all") {
      return allCompiledFloors.map((x) => ({ ...x, elevationY: x.baseElev }))
    }
    if (levelMode === "exploded") {
      return allCompiledFloors.map((x) => ({ ...x, elevationY: x.baseElev + x.levelIndex * 12 }))
    }
    const found = allCompiledFloors.find((x) => x.compiled.id === levelMode) ?? allCompiledFloors[0]
    return found ? [{ ...found, elevationY: 0 }] : []
  }, [allCompiledFloors, isWalkthrough, levelMode])

  const isolatedUpper = visibleFloors.length === 1 && visibleFloors[0].levelIndex > 0
    ? visibleFloors[0].levelIndex : 0
  const lower = allCompiledFloors[isolatedUpper-1]
  const drop = lower ? allCompiledFloors[isolatedUpper].baseElev-lower.baseElev : 0

  const preferredFloorIdx =
    levelMode !== "all" && levelMode !== "exploded"
      ? Math.max(0, allCompiledFloors.findIndex((f) => f.compiled.id === levelMode))
      : 0
  const clampedWalkFloorIdx = Math.max(
    0,
    Math.min(allCompiledFloors.length - 1, walkFloorOverride ?? preferredFloorIdx)
  )
  const activeWalkFloorEntry = allCompiledFloors[clampedWalkFloorIdx]
  const activeWalkFloorCompiled = activeWalkFloorEntry?.compiled
  const activeWalkFloorElevation = activeWalkFloorEntry?.baseElev ?? 0
  const lobbyRoute = routes.find(r => r.level === clampedWalkFloorIdx) ??
    routes.find(r => r.level + 1 === clampedWalkFloorIdx)

  const walkColliders = React.useMemo(() => {
    if (!isWalkthrough || !activeWalkFloorCompiled) return []
    return buildFloorWallColliders(activeWalkFloorCompiled, plan, clampedWalkFloorIdx === 0)
  }, [isWalkthrough, activeWalkFloorCompiled, plan, clampedWalkFloorIdx])

  const initialWalkSpawn = React.useMemo(
    () =>
      computeDefaultWalkthroughSpawn(
        plan,
        allCompiledFloors.map((f) => f.compiled),
        preferredFloorIdx,
        selectedRoomId
      ),
    [plan, allCompiledFloors, preferredFloorIdx, selectedRoomId]
  )

  const setViewMode = React.useCallback(
    (next: View3DMode) => {
      setWalkFloorOverride(null)
      walkTargetRef.current = null
      if (viewMode === undefined) setInternalViewMode(next)
      onViewModeChange?.(next)
    },
    [onViewModeChange, viewMode]
  )

  const handleExitWalkthrough = React.useCallback(() => {
    setViewMode("orbit")
  }, [setViewMode])

  const triggerTeleport = React.useCallback((spawn: WalkthroughSpawn) => {
    setWalkFloorOverride(spawn.floorIndex)
    walkTargetRef.current = null
    setTeleportRequest((prev) => ({ spawn, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  // Sync external Room clicks (from sidebar / mobile Rooms drawer) into Walkthrough teleports!
  const lastHandledFocusSeq = React.useRef<number>(0)
  React.useEffect(() => {
    if (!isWalkthrough || !focusRoom || focusRoom.seq === lastHandledFocusSeq.current) return
    lastHandledFocusSeq.current = focusRoom.seq
    const fIdx = allCompiledFloors.findIndex((f) => f.compiled.id === focusRoom.floorId)
    if (fIdx < 0) return
    const compiled = allCompiledFloors[fIdx].compiled
    const room = compiled.rooms.find((r) => r.id === focusRoom.roomId && !r.is_cutout)
    if (!room) return
    const spawn = computeRoomSpawn(room, compiled, fIdx)
    const timer = window.setTimeout(() => {
      triggerTeleport(spawn)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [isWalkthrough, focusRoom, allCompiledFloors, triggerTeleport])

  const handleWalkToPoint = React.useCallback(
    (x: number, z: number) => {
      walkTargetRef.current = { x, z, y: activeWalkFloorElevation }
    },
    [activeWalkFloorElevation]
  )

  const showJoystick = manualJoystickOverride ?? isCompactOrTouch
  const shadowSize = isCompactOrTouch ? 1024 : 2048
  const walkableRooms = React.useMemo(
    () => (activeWalkFloorCompiled?.rooms ?? []).filter((r) => !r.is_cutout),
    [activeWalkFloorCompiled]
  )

  return (
    <div
      className={
        className ??
        "relative h-full w-full touch-none select-none overflow-hidden"
      }
    >
      <Canvas
        aria-label={`Interactive 3D plan, ${plan.floors.length} levels. Use the floor buttons to change level.`}
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={1}
        camera={{
          position: [cx + span * (plan.plot.road.side === "W" ? -1.12 : 1.12), span * 1.02, cz + span * 1.12],
          fov: 38,
          near: 0.5,
          far: 600,
        }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        className="h-full w-full touch-none"
      >
        <color attach="background" args={[isWalkthrough ? "#dbeafe" : "#edf2f7"]} />
        <fog
          attach="fog"
          args={[
            isWalkthrough ? "#dbeafe" : "#edf2f7",
            isWalkthrough ? span * 1.8 : span * 2.4,
            isWalkthrough ? span * 4.8 : span * 5.6,
          ]}
        />
        {/* Baked procedural architectural studio reflections (zero network requests, zero per-frame cost) */}
        <Environment resolution={256} frames={1} environmentIntensity={isWalkthrough ? 0.74 : 0.45}>
          <Lightformer form="ring" intensity={1.8} color="#ffffff" position={[0, 12, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[20, 20, 1]} />
          <Lightformer form="rect" intensity={1.5} color="#fff7ed" position={[14, 8, 10]} rotation={[0, -Math.PI / 4, 0]} scale={[14, 8, 1]} />
          <Lightformer form="rect" intensity={1.0} color="#dbeafe" position={[-14, 6, -10]} rotation={[0, Math.PI / 3, 0]} scale={[14, 8, 1]} />
          <Lightformer form="rect" intensity={0.45} color="#e2e8f0" position={[0, -6, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[24, 24, 1]} />
        </Environment>
        {isWalkthrough && activeWalkFloorCompiled ? (
          <WalkthroughLight floor={activeWalkFloorCompiled} elevation={activeWalkFloorElevation} size={shadowSize} />
        ) : (
        <>
        <ambientLight intensity={0.48} />
        <hemisphereLight args={["#f8fafc", "#cbd5e1", 0.48]} />
        <directionalLight
          position={[cx + 42, 68, cz + 30]}
          intensity={1.38}
          color="#fffaf0"
          castShadow
          shadow-mapSize-width={shadowSize}
          shadow-mapSize-height={shadowSize}
          shadow-camera-left={-span * 1.2}
          shadow-camera-right={span * 1.2}
          shadow-camera-top={span * 1.2}
          shadow-camera-bottom={-span * 1.2}
          shadow-bias={-0.0005}
        />
        <directionalLight position={[cx - 35, 25, cz - 25]} intensity={0.35} color="#dbeafe" />
        <Grid
          position={[cx, -1.04-drop, cz]}
          args={[span * 5, span * 5]}
          cellSize={2}
          cellThickness={0.5}
          cellColor="#cbd5e1"
          sectionSize={10}
          sectionThickness={1}
          sectionColor="#94a3b8"
          fadeDistance={span * 3.2}
          infiniteGrid
        />
        </>
        )}
        {!lower && <PlotSite
          plan={plan}
          walkthrough={isWalkthrough}
          onWalkToPoint={handleWalkToPoint}
        />}
        {lower && <group position={[0,-drop,0]}>
          {lower.compiled.stairs.filter(st => routes.some(r =>
            r.level === lower.levelIndex && r.id === st.id
          )).map(st => <ReturnStair key={st.id} stair={st} height={drop} />)}
        </group>}
        {visibleFloors.map(({compiled,elevationY,levelIndex}) =>
          levelIndex === plan.floors.length-1 && (isWalkthrough ? ceilingsEnabled : !cutaway && levelMode==="all") ?
            <group key={`roof-${compiled.id}`} position={[0,elevationY,0]}><TerraceRoof floor={compiled}/></group> : null)}
        {visibleFloors.map(({ compiled, elevationY, levelIndex, bakeKey }, idx) => (
          <FloorLevelGroup
            key={`${compiled.id}-${isWalkthrough ? "walk" : levelMode}`}
            compiled={compiled}
            bakeKey={isWalkthrough && Math.abs(levelIndex-clampedWalkFloorIdx) <= 1 ? bakeKey : undefined}
            studio10={projectSlug === "thiruvannamalai"}
            elevationY={elevationY}
            cutaway={
              isWalkthrough
                ? false
                : cutaway || (levelMode === "exploded" && levelIndex === 0)
            }
            showLabels={
              !isWalkthrough &&
              showLabels && (cutaway || levelMode !== "all") &&
              (levelMode !== "all" || idx === visibleFloors.length - 1)
            }
            showFurniture={showFurniture && (!isWalkthrough || Math.abs(levelIndex - clampedWalkFloorIdx) <= 1)}
            showCeilings={isWalkthrough && ceilingsEnabled}
            openDoors={isWalkthrough}
            walkthrough={isWalkthrough}
            unit={unit}
            selectedRoomId={selectedRoomId}
            errorSpaceIds={errorSpaceIds}
            onSelectRoom={onSelectRoom}
            onWalkToPoint={handleWalkToPoint}
          />
        ))}

        {isWalkthrough ? (
          <FirstPersonRig
            routes={routes}
            floorIndex={clampedWalkFloorIdx}
            onFloorChange={setWalkFloorOverride}
            plan={plan}
            activeFloorCompiled={activeWalkFloorCompiled}
            floorElevationY={activeWalkFloorElevation}
            colliders={walkColliders}
            wallCollision={wallCollision}
            initialSpawn={initialWalkSpawn}
            teleportRequest={teleportRequest}
            joystickRef={joystickRef}
            walkTargetRef={walkTargetRef}
            pointerLockRequestSeq={pointerLockSeq}
            onPointerLockChange={setPointerLocked}
            onCurrentRoomChange={setCurrentWalkRoom}
            onExitWalkthrough={handleExitWalkthrough}
            compassNeedleRef={compassNeedleRef}
          />
        ) : (
          <CameraRig
            studio10={projectSlug === "thiruvannamalai"}
            plan={plan}
            levelMode={levelMode}
            cameraRequest={cameraRequest}
            focusRoom={focusRoom}
            compassNeedleRef={compassNeedleRef}
          />
        )}
        <AdaptiveResolution quality={quality} compact={isCompactOrTouch} />
      </Canvas>

      <select
        aria-label="3D rendering quality"
        className="absolute top-20 right-2.5 z-10 h-9 rounded-lg border bg-background/95 px-2 text-xs font-medium text-foreground shadow-sm"
        value={quality}
        onChange={event => {
          const next = event.target.value as Quality
          setQuality(next)
          try { localStorage.setItem(qualityKey, next) } catch { /* Session only. */ }
        }}
      >
        {Object.keys(qualityCaps).map(name => <option key={name}>{name}</option>)}
      </select>

      {/* Top-Left: Enter Walkthrough button (Orbit mode) OR Exit + Walkthrough controls */}
      {FIRST_PERSON_ENABLED && allowWalkthrough ? (
        isWalkthrough ? (
          <div className="absolute top-2.5 left-2.5 z-20 flex max-w-[calc(100%-5.5rem)] flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant="default"
              className="h-8 shadow-md"
              onClick={handleExitWalkthrough}
            >
              <LogOutIcon data-icon="inline-start" />
              Exit Walk
            </Button>

            {/* Floor Switcher inside Walkthrough when multiple floors exist */}
            {allCompiledFloors.length > 1 ? (
              <div className="flex items-center rounded-md border bg-background/90 p-0.5 shadow-sm backdrop-blur-sm">
                {allCompiledFloors.map((entry, idx) => {
                  const active = idx === clampedWalkFloorIdx
                  const label =
                    entry.levelIndex === 0
                      ? "Ground"
                      : entry.levelIndex === 1
                        ? "1st"
                        : entry.compiled.name
                  return (
                    <button
                      key={entry.compiled.id}
                      aria-pressed={active}
                      type="button"
                      onClick={() => {
                        const spawn = computeDefaultWalkthroughSpawn(
                          plan,
                          allCompiledFloors.map((f) => f.compiled),
                          idx
                        )
                        triggerTeleport(spawn)
                      }}
                      className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            ) : null}

            {lobbyRoute && (
              <Button size="xs" className="h-8 shadow-sm" onClick={() => {
                const up = lobbyRoute.level === clampedWalkFloorIdx
                triggerTeleport({
                  ...lobbyRoute.world((up ? 1 : -1) * lobbyRoute.width / 4, -2.4),
                  yawRad: lobbyRoute.angle + Math.PI, pitchRad: up ? .08 : -.55,
                  label: "Stair lobby", floorIndex: clampedWalkFloorIdx,
                })
              }}>Stairs</Button>
            )}
            {/* Solid Walls vs Free Walk toggle */}
            <Button
              size="xs"
              variant={wallCollision ? "secondary" : "outline"}
              className="h-8 bg-background/90 shadow-sm backdrop-blur-sm"
              onClick={() => setWallCollision((v) => !v)}
              title={
                wallCollision
                  ? "Solid walls ON (walk through open doors). Click for Free Walk through walls."
                  : "Free Walk ON (pass through any wall). Click for Solid Walls."
              }
            >
              {wallCollision ? (
                <ShieldIcon data-icon="inline-start" />
              ) : (
                <ShieldOffIcon data-icon="inline-start" />
              )}
              <span className="hidden sm:inline">
                {wallCollision ? "Solid Walls" : "Free Walk"}
              </span>
            </Button>

            {/* Ceilings toggle */}
            <Button
              size="xs"
              variant={ceilingsEnabled ? "secondary" : "outline"}
              className="hidden h-8 bg-background/90 shadow-sm backdrop-blur-sm sm:inline-flex"
              onClick={() => setCeilingsEnabled((v) => !v)}
              title="Toggle interior ceilings"
            >
              <LayersIcon data-icon="inline-start" />
              {ceilingsEnabled ? "Ceiling" : "Open Top"}
            </Button>

            {/* Desktop optional FPS Mouse Lock */}
            {!isCompactOrTouch ? (
              <Button
                size="xs"
                variant={pointerLocked ? "default" : "outline"}
                className="h-8 bg-background/90 shadow-sm backdrop-blur-sm"
                onClick={() => setPointerLockSeq((s) => s + 1)}
                title="Lock mouse cursor for FPS free-look (Esc releases)"
              >
                <CrosshairIcon data-icon="inline-start" />
                {pointerLocked ? "Locked (Esc)" : "Mouse Look"}
              </Button>
            ) : null}

            {/* Optional joystick toggle on desktop */}
            {!isCompactOrTouch ? (
              <Button
                size="xs"
                variant={showJoystick ? "secondary" : "outline"}
                className="h-8 bg-background/90 shadow-sm backdrop-blur-sm"
                onClick={() => setManualJoystickOverride((prev) => !(prev ?? false))}
                title="Show/hide on-screen movement joystick"
              >
                Pad
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="absolute top-2.5 left-2.5 z-10">
            <Button
              size="sm"
              variant="default"
              className="h-8 gap-1.5 shadow-md"
              onClick={() => setViewMode("walkthrough")}
              title="Step inside the building in First-Person 3D Walkthrough"
            >
              <FootprintsIcon data-icon="inline-start" />
              <span>Walk Inside</span>
            </Button>
          </div>
        )
      ) : null}

      {/* Walkthrough Live Current-Room Indicator Pill */}
      {isWalkthrough ? (
        <div className="pointer-events-none absolute top-32 left-2.5 z-10 sm:top-24 lg:top-14">
          <div className="flex items-center gap-1.5 rounded-full border bg-background/90 px-3 py-1 text-[11px] font-medium shadow-sm backdrop-blur-md">
            <Building2Icon className="size-3.5 shrink-0 text-primary" />
            {currentWalkRoom ? (
              <span className="truncate tabular-nums">
                <strong className="font-semibold text-foreground">{currentWalkRoom.name}</strong>
                <span className="text-muted-foreground">
                  {" "}
                  · {formatDimensions(currentWalkRoom.width_ft, currentWalkRoom.length_ft)} ·{" "}
                  {formatArea(currentWalkRoom.width_ft * currentWalkRoom.length_ft, unit)}
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">
                Exterior · {activeWalkFloorCompiled?.name ?? "Ground Floor"}
              </span>
            )}
          </div>
        </div>
      ) : null}

      {/* Walkthrough Mobile/Touch Dual-Thumb Virtual Joystick */}
      {isWalkthrough && showJoystick ? (
        <div className="absolute bottom-16 left-4 z-20 sm:bottom-18">
          <WalkthroughJoystick vectorRef={joystickRef} size={108} />
        </div>
      ) : null}

      {/* Walkthrough Subtle Desktop Controls Hint */}
      {isWalkthrough && !isCompactOrTouch ? (
        <div className="pointer-events-none absolute right-3 bottom-16 z-10 hidden items-center gap-1.5 rounded-lg border bg-background/85 px-2.5 py-1.5 text-[11px] text-muted-foreground shadow-sm backdrop-blur-sm md:flex">
          <SparklesIcon className="size-3.5 text-primary" />
          <span>
            <strong className="text-foreground">WASD / Arrows</strong> walk ·{" "}
            <strong className="text-foreground">Drag</strong> look ·{" "}
            <strong className="text-foreground">Click floor</strong> glide
          </span>
        </div>
      ) : null}

      {/* Walkthrough Subtle Touch Look Hint (right side on mobile) */}
      {isWalkthrough && isCompactOrTouch ? (
        <div className="pointer-events-none absolute right-3 bottom-18 z-10 rounded-full border bg-slate-900/55 px-2.5 py-1 text-[10px] font-medium text-white/90 backdrop-blur-sm">
          Drag screen to look · Tap floor to walk
        </div>
      ) : null}

      {/* Walkthrough Bottom Room Quick-Jump Strip (1-tap jump to any room or Front Exterior!) */}
      {isWalkthrough ? (
        <div className="no-scrollbar absolute inset-x-2 bottom-2.5 z-20 flex items-center gap-1.5 overflow-x-auto rounded-xl border bg-background/90 p-1.5 shadow-lg backdrop-blur-md">
          <button
            type="button"
            onClick={() => triggerTeleport(computeExteriorFrontSpawn(plan))}
            className="flex shrink-0 items-center gap-1 rounded-lg border bg-muted/60 px-2.5 py-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-primary hover:text-primary-foreground active:scale-95"
          >
            <HomeIcon className="size-3" />
            Front Exterior
          </button>
          {walkableRooms.map((room) => {
            const active = currentWalkRoom?.id === room.id
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  if (!activeWalkFloorCompiled) return
                  triggerTeleport(
                    computeRoomSpawn(room, activeWalkFloorCompiled, clampedWalkFloorIdx)
                  )
                }}
                className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors active:scale-95 ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card text-foreground hover:bg-muted"
                }`}
              >
                {room.name}
              </button>
            )
          })}
        </div>
      ) : null}

      {/* Live True North Compass HUD (tracks 3D camera in both Orbit & Walkthrough!) */}
      <div
        className="pointer-events-none absolute top-2.5 right-2.5 z-10 flex flex-col items-center gap-0.5 rounded-lg border bg-background/90 px-1.5 py-1 shadow-sm backdrop-blur-sm sm:px-2 sm:py-1.5"
        title={`True North Compass · Plot Facing: ${plan.plot.facing}`}
      >
        <svg
          width="38"
          height="38"
          viewBox="0 0 44 44"
          className="sm:size-11"
          aria-label="True North Compass"
        >
          <circle cx="22" cy="22" r="19" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
          <g ref={compassNeedleRef}>
            <polygon points="22,6 26.5,22 22,19 17.5,22" fill="#dc2626" />
            <polygon points="22,38 26.5,22 22,25 17.5,22" fill="#94a3b8" />
            <text x="22" y="13.5" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#ffffff">N</text>
          </g>
        </svg>
        <span className="text-[9px] font-semibold tracking-wide text-muted-foreground sm:text-[10px]">
          {plan.plot.facing}-Facing
        </span>
      </div>
    </div>
  )
}
