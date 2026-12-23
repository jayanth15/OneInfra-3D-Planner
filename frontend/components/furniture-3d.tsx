"use client"

import * as React from "react"
import { ArchitecturalAsset, AssetGroup, feetPerMetre } from "./architectural-asset"

import type { CompiledFurniture, CompiledRoom } from "@/lib/plan-types"
import { getArchitecturalTextureSet, getFurnitureContact } from "@/lib/procedural-textures"
import { FURNITURE_MAP } from "@/lib/room-catalog"
import { sectionalLayout } from "@/lib/lounge-layout"

interface ModernFurnitureMeshProps {
  item: CompiledFurniture
  furniture: CompiledFurniture[]
  room?: CompiledRoom
  cutaway: boolean
  floorHeight: number
}

function Contact({ w, d }: { w: number; d: number }) {
  const map = getFurnitureContact()
  return map ? (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.052, 0]}>
      <planeGeometry args={[w * 1.32, d * 1.32]} />
      <meshBasicMaterial transparent opacity={0.65} depthWrite={false} map={map} />
    </mesh>
  ) : null
}

// Reusable sleek modern vehicle builder (SUV, Executive Sedan, Compact EV Crossover)
function ModernVehicleBody({
  w,
  d,
  h,
  variant,
}: {
  w: number
  d: number
  h: number
  variant: "suv" | "sedan" | "ev"
}) {
  const wheelR = variant === "suv" ? Math.min(1.18, h * 0.22) : Math.min(0.98, h * 0.21)
  const wheelT = 0.52
  const clearance = wheelR * 0.52

  const bodyColor =
    variant === "suv" ? "#f1f5f9" : variant === "sedan" ? "#334155" : "#0f766e"
  const roofColor = variant === "ev" ? "#0f172a" : variant === "suv" ? "#1e293b" : "#1e293b"
  const lowerBodyH = h * (variant === "suv" ? 0.38 : 0.36)
  const cabinH = h * (variant === "suv" ? 0.36 : 0.34)
  const lowerY = clearance + lowerBodyH / 2
  const cabinY = clearance + lowerBodyH + cabinH / 2 - 0.08
  const cabinLen = w * (variant === "suv" ? 0.58 : variant === "ev" ? 0.56 : 0.48)
  const cabinOffsetX = variant === "suv" ? -w * 0.08 : -w * 0.04
  const axleX = w * 0.31
  const wheelZ = d * 0.46

  return (
    <group>
      {/* Matte dark lower aero splitter / side skirts */}
      <mesh position={[0, clearance + 0.22, 0]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.96, 0.38, d * 0.94]} />
        <meshStandardMaterial color="#1e293b" roughness={0.65} metalness={0.2} />
      </mesh>

      {/* Main metallic clearcoat sculpted body */}
      <mesh position={[0, lowerY + 0.08, 0]} castShadow receiveShadow>
        <boxGeometry args={[w * 0.98, lowerBodyH, d * 0.96]} />
        <meshStandardMaterial color={bodyColor} roughness={0.18} metalness={0.62} />
      </mesh>

      {/* Sloped front hood contour */}
      <mesh position={[w * 0.3, lowerY + lowerBodyH * 0.45, 0]} rotation={[0, 0, -0.09]} castShadow>
        <boxGeometry args={[w * 0.34, lowerBodyH * 0.28, d * 0.9]} />
        <meshStandardMaterial color={bodyColor} roughness={0.16} metalness={0.64} />
      </mesh>

      {/* Tinted panoramic greenhouse cabin */}
      <mesh position={[cabinOffsetX, cabinY, 0]} castShadow>
        <boxGeometry args={[cabinLen, cabinH, d * 0.82]} />
        <meshStandardMaterial color="#0f172a" roughness={0.08} metalness={0.55} />
      </mesh>

      {/* Sloped front windshield */}
      <mesh
        position={[cabinOffsetX + cabinLen / 2 + w * 0.045, cabinY - 0.04, 0]}
        rotation={[0, 0, -0.58]}
      >
        <boxGeometry args={[cabinH * 1.15, 0.14, d * 0.8]} />
        <meshStandardMaterial color="#1e3a5f" roughness={0.06} metalness={0.65} />
      </mesh>

      {/* Sloped rear windshield */}
      <mesh
        position={[cabinOffsetX - cabinLen / 2 - w * 0.03, cabinY - 0.04, 0]}
        rotation={[0, 0, variant === "suv" ? 0.24 : 0.56]}
      >
        <boxGeometry args={[cabinH * 1.05, 0.14, d * 0.8]} />
        <meshStandardMaterial color="#1e3a5f" roughness={0.06} metalness={0.65} />
      </mesh>

      {/* Floating contrasting panoramic roof cap */}
      <mesh position={[cabinOffsetX, cabinY + cabinH / 2 + 0.03, 0]} castShadow>
        <boxGeometry args={[cabinLen * 0.96, 0.12, d * 0.8]} />
        <meshStandardMaterial color={roofColor} roughness={0.16} metalness={0.5} />
      </mesh>

      {/* SUV sleek silver roof rails */}
      {variant === "suv" ? (
        <>
          <mesh position={[cabinOffsetX, cabinY + cabinH / 2 + 0.16, -d * 0.34]}>
            <boxGeometry args={[cabinLen * 0.86, 0.1, 0.1]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.8} />
          </mesh>
          <mesh position={[cabinOffsetX, cabinY + cabinH / 2 + 0.16, d * 0.34]}>
            <boxGeometry args={[cabinLen * 0.86, 0.1, 0.1]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.8} />
          </mesh>
        </>
      ) : null}

      {/* Aerodynamic wing mirrors */}
      {[-1, 1].map((side) => (
        <mesh
          key={`mirror-${side}`}
          position={[cabinOffsetX + cabinLen * 0.42, lowerY + lowerBodyH * 0.48, side * (d * 0.51)]}
        >
          <boxGeometry args={[0.42, 0.22, 0.32]} />
          <meshStandardMaterial color={roofColor} roughness={0.25} metalness={0.45} />
        </mesh>
      ))}

      {/* Front grille + glowing cool-white LED DRL headlights (+X front) */}
      <mesh position={[w * 0.495, lowerY + 0.02, 0]}>
        <boxGeometry args={[0.08, lowerBodyH * 0.46, d * 0.48]} />
        <meshStandardMaterial
          color={variant === "ev" ? bodyColor : "#111827"}
          roughness={0.3}
          metalness={0.55}
        />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`hl-${side}`}
          position={[w * 0.495, lowerY + lowerBodyH * 0.18, side * d * 0.34]}
        >
          <boxGeometry args={[0.1, 0.24, d * 0.22]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive="#e0f2fe"
            emissiveIntensity={1.25}
            roughness={0.1}
          />
        </mesh>
      ))}
      {variant === "ev" ? (
        <mesh position={[w * 0.498, lowerY + lowerBodyH * 0.26, 0]}>
          <boxGeometry args={[0.07, 0.08, d * 0.84]} />
          <meshStandardMaterial color="#e0f2fe" emissive="#bae6fd" emissiveIntensity={1.1} />
        </mesh>
      ) : null}

      {/* Rear full-width crimson LED lightbar (-X rear) */}
      <mesh position={[-w * 0.495, lowerY + lowerBodyH * 0.2, 0]}>
        <boxGeometry args={[0.08, 0.2, d * 0.84]} />
        <meshStandardMaterial
          color="#ef4444"
          emissive="#dc2626"
          emissiveIntensity={1.1}
          roughness={0.15}
        />
      </mesh>

      {/* 4 Wheels with rubber tires + machined alloy rims */}
      {[-axleX, axleX].map((wx) =>
        [-wheelZ, wheelZ].map((wz) => (
          <group key={`${wx}-${wz}`} position={[wx, wheelR, wz]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[wheelR, wheelR, wheelT, 22]} />
              <meshStandardMaterial color="#171717" roughness={0.86} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[wheelR * 0.64, wheelR * 0.64, wheelT + 0.04, 16]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.85} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[wheelR * 0.22, wheelR * 0.22, wheelT + 0.08, 12]} />
              <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.6} />
            </mesh>
          </group>
        ))
      )}
    </group>
  )
}

export function ModernFurnitureMesh({
  item,
  furniture,
  room,
  cutaway,
  floorHeight,
}: ModernFurnitureMeshProps) {
  const walnut = React.useMemo(() => getArchitecturalTextureSet("wood_walnut"), [])
  const oak = React.useMemo(() => getArchitecturalTextureSet("wood_oak"), [])
  const fabric = React.useMemo(() => getArchitecturalTextureSet("fabric_boucle"), [])
  const carrara = React.useMemo(() => getArchitecturalTextureSet("marble_carrara"), [])

  const w = item.width_ft
  const d = item.depth_ft
  const h = item.height_ft
  const rotY = -(item.rotation_deg * Math.PI) / 180

  const cat = FURNITURE_MAP[item.kind]
  const rawMountY = item.mount_height_ft ?? cat?.defaultMountHeightFt ?? 0
  const isCeilingFixture = cat?.mountType === "ceiling"

  // Hide ceiling fixtures during cutaway view so they don't float above half-height walls
  if (cutaway && isCeilingFixture) return null

  // In cutaway mode, gently tuck wall-mounted appliances (AC / Chimney / Geyser) onto the visible cutaway wall
  const effectiveMountY =
    cutaway && rawMountY > 0.1
      ? Math.min(rawMountY, Math.max(0.4, 3.5 - h))
      : isCeilingFixture
        ? Math.min(rawMountY, Math.max(4.5, floorHeight - h))
        : rawMountY

  const body = () => {
    switch (item.kind) {
      // ================== WALL & CEILING APPLIANCES ==================

      case "ac_split":
        return (
          <group>
            {/* Slim wall mounting plate against -Z wall */}
            <mesh position={[0, h * 0.5, -d * 0.46]}>
              <boxGeometry args={[w * 0.92, h * 0.72, 0.08]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.45} metalness={0.3} />
            </mesh>
            {/* Main sleek curved matte-white indoor inverter unit */}
            <mesh position={[0, h * 0.55, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.78, d * 0.88]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.22} metalness={0.08} />
            </mesh>
            {/* Lower sculpted bevel belly */}
            <mesh position={[0, h * 0.16, -d * 0.06]} castShadow>
              <boxGeometry args={[w * 0.98, h * 0.24, d * 0.72]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.28} metalness={0.06} />
            </mesh>
            {/* Brushed metallic accent stripe across front face */}
            <mesh position={[0, h * 0.62, d * 0.45]}>
              <boxGeometry args={[w * 0.96, 0.055, 0.03]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.2} metalness={0.85} />
            </mesh>
            {/* Recessed dark airflow vent & angled deflector louver */}
            <mesh position={[0, h * 0.2, d * 0.32]}>
              <boxGeometry args={[w * 0.88, h * 0.22, 0.18]} />
              <meshStandardMaterial color="#1e293b" roughness={0.55} />
            </mesh>
            <mesh position={[0, h * 0.14, d * 0.42]} rotation={[0.42, 0, 0]}>
              <boxGeometry args={[w * 0.86, 0.04, 0.18]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.28} />
            </mesh>
            {/* Glowing cyan digital LED temperature readout (24°C) + power dot */}
            <mesh position={[w * 0.28, h * 0.44, d * 0.455]}>
              <boxGeometry args={[0.38, 0.16, 0.02]} />
              <meshStandardMaterial
                color="#0f172a"
                emissive="#22d3ee"
                emissiveIntensity={0.95}
                roughness={0.15}
              />
            </mesh>
            <mesh position={[w * 0.41, h * 0.44, d * 0.455]}>
              <boxGeometry args={[0.06, 0.06, 0.02]} />
              <meshStandardMaterial color="#22c55e" emissive="#22c55e" emissiveIntensity={1.4} />
            </mesh>
          </group>
        )

      case "ceiling_fan":
        return (
          <group>
            {/* Ceiling canopy + matte-black downrod */}
            <mesh position={[0, h - 0.08, 0]}>
              <cylinderGeometry args={[0.32, 0.26, 0.16, 20]} />
              <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.6} />
            </mesh>
            <mesh position={[0, h * 0.56, 0]}>
              <cylinderGeometry args={[0.055, 0.055, h * 0.72, 12]} />
              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.75} />
            </mesh>
            {/* BLDC motor housing */}
            <mesh position={[0, 0.22, 0]} castShadow>
              <cylinderGeometry args={[0.48, 0.44, 0.22, 24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.28} metalness={0.65} />
            </mesh>
            {/* Warm integrated LED underlight */}
            <mesh position={[0, 0.09, 0]}>
              <cylinderGeometry args={[0.34, 0.34, 0.06, 20]} />
              <meshStandardMaterial color="#fffbeb" emissive="#fef3c7" emissiveIntensity={0.85} />
            </mesh>
            {/* 3 sculptural walnut/matte-black aerodynamic blades */}
            {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, i) => (
              <group key={i} position={[0, 0.22, 0]} rotation={[0, ang, 0]}>
                <mesh position={[w * 0.27, 0, 0]} rotation={[0.14, 0, 0]} castShadow>
                  <boxGeometry args={[w * 0.42, 0.04, 0.42]} />
                  <meshStandardMaterial
                    map={walnut?.map}
                    color="#7a5438"
                    roughness={0.4}
                    metalness={0.1}
                  />
                </mesh>
              </group>
            ))}
          </group>
        )

      case "chandelier":
        return (
          <group>
            {/* Ceiling rose */}
            <mesh position={[0, h - 0.06, 0]}>
              <cylinderGeometry args={[0.42, 0.42, 0.12, 24]} />
              <meshStandardMaterial color="#c8a15a" roughness={0.25} metalness={0.85} />
            </mesh>
            {/* Thin suspension cables */}
            {[-0.55, 0.55].map((cx) => (
              <mesh key={cx} position={[cx, h * 0.52, 0]}>
                <cylinderGeometry args={[0.015, 0.015, h * 0.85, 6]} />
                <meshStandardMaterial color="#d4af37" metalness={0.9} roughness={0.2} />
              </mesh>
            ))}
            {/* Outer warm-gold glowing LED ring */}
            <mesh position={[0, h * 0.36, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[Math.min(w, d) * 0.44, 0.06, 14, 36]} />
              <meshStandardMaterial
                color="#e5c07b"
                emissive="#fde68a"
                emissiveIntensity={0.75}
                roughness={0.2}
                metalness={0.85}
              />
            </mesh>
            {/* Inner offset designer LED ring */}
            <mesh position={[0, h * 0.14, 0]} rotation={[Math.PI / 2 + 0.12, 0.1, 0]}>
              <torusGeometry args={[Math.min(w, d) * 0.28, 0.055, 14, 32]} />
              <meshStandardMaterial
                color="#e5c07b"
                emissive="#fef08a"
                emissiveIntensity={0.85}
                roughness={0.2}
                metalness={0.85}
              />
            </mesh>
          </group>
        )

      case "kitchen_chimney":
        return (
          <group>
            {/* Vertical brushed stainless-steel flue duct */}
            <mesh position={[0, h * 0.68, -d * 0.22]} castShadow>
              <boxGeometry args={[w * 0.34, h * 0.65, d * 0.52]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.26} metalness={0.8} />
            </mesh>
            {/* Sleek curved black tempered glass canopy hood */}
            <mesh position={[0, h * 0.22, 0]} castShadow>
              <boxGeometry args={[w, h * 0.26, d]} />
              <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.45} />
            </mesh>
            <mesh position={[0, h * 0.35, d * 0.05]} rotation={[0.25, 0, 0]}>
              <boxGeometry args={[w * 0.98, 0.06, d * 0.85]} />
              <meshStandardMaterial color="#1e293b" roughness={0.08} metalness={0.5} transparent opacity={0.88} />
            </mesh>
            {/* Touch control LED icons + twin warm task lights underneath */}
            <mesh position={[0, h * 0.24, d * 0.505]}>
              <boxGeometry args={[0.75, 0.1, 0.02]} />
              <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.9} />
            </mesh>
            {[-w * 0.28, w * 0.28].map((lx) => (
              <mesh key={lx} position={[lx, h * 0.08, d * 0.12]}>
                <cylinderGeometry args={[0.14, 0.14, 0.04, 14]} />
                <meshStandardMaterial color="#fffbeb" emissive="#fef3c7" emissiveIntensity={1.1} />
              </mesh>
            ))}
          </group>
        )

      case "geyser":
        return (
          <group>
            {/* Sleek modern vertical white storage water heater */}
            <mesh position={[0, h * 0.5, 0]} castShadow>
              <cylinderGeometry args={[Math.min(w, d) * 0.45, Math.min(w, d) * 0.45, h, 24]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.22} metalness={0.12} />
            </mesh>
            {/* Metallic top & bottom endcaps */}
            <mesh position={[0, h * 0.96, 0]}>
              <cylinderGeometry args={[Math.min(w, d) * 0.46, Math.min(w, d) * 0.46, 0.1, 24]} />
              <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.55} />
            </mesh>
            <mesh position={[0, h * 0.04, 0]}>
              <cylinderGeometry args={[Math.min(w, d) * 0.46, Math.min(w, d) * 0.46, 0.1, 24]} />
              <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.55} />
            </mesh>
            {/* Front temperature dial + glowing indicator LED */}
            <mesh position={[0, h * 0.35, Math.min(w, d) * 0.44]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.16, 0.16, 0.06, 18]} />
              <meshStandardMaterial color="#0f172a" roughness={0.2} metalness={0.5} />
            </mesh>
            <mesh position={[0, h * 0.5, Math.min(w, d) * 0.45]}>
              <boxGeometry args={[0.18, 0.06, 0.03]} />
              <meshStandardMaterial color="#ef4444" emissive="#f97316" emissiveIntensity={1.2} />
            </mesh>
          </group>
        )

      // ================== MODERN WASHING MACHINE (USER HIGHLIGHT!) ==================

      case "washing_machine": {
        const drumR = Math.min(w, h * 0.58) * 0.38
        return (
          <group>
            {/* 4 anti-vibration rubber feet */}
            {[-w * 0.4, w * 0.4].map((fx) =>
              [-d * 0.38, d * 0.38].map((fz) => (
                <mesh key={`foot-${fx}-${fz}`} position={[fx, 0.05, fz]}>
                  <cylinderGeometry args={[0.1, 0.11, 0.1, 10]} />
                  <meshStandardMaterial color="#1f2937" roughness={0.85} />
                </mesh>
              ))
            )}
            {/* Main modern titanium / satin pearl body */}
            <mesh position={[0, h * 0.5 + 0.04, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h - 0.08, d]} />
              <meshStandardMaterial color="#e5e7eb" roughness={0.26} metalness={0.28} />
            </mesh>
            {/* Sleek dark top bevel lid */}
            <mesh position={[0, h + 0.01, 0]}>
              <boxGeometry args={[w + 0.02, 0.06, d + 0.02]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.2} metalness={0.15} />
            </mesh>
            {/* Top-front obsidian smart digital control fascia */}
            <mesh position={[0, h * 0.85, d * 0.505]}>
              <boxGeometry args={[w * 0.96, h * 0.18, 0.04]} />
              <meshStandardMaterial color="#0f172a" roughness={0.14} metalness={0.42} />
            </mesh>
            {/* Detergent dispenser drawer seam (top-left) */}
            <mesh position={[-w * 0.31, h * 0.85, d * 0.525]}>
              <boxGeometry args={[w * 0.28, h * 0.13, 0.03]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.25} metalness={0.35} />
            </mesh>
            {/* Chrome rotary program dial (top-center) */}
            <mesh position={[0, h * 0.85, d * 0.54]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.13, 0.14, 0.07, 20]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.88} />
            </mesh>
            {/* Glowing cyan digital LED display (top-right) */}
            <mesh position={[w * 0.28, h * 0.85, d * 0.528]}>
              <boxGeometry args={[w * 0.28, h * 0.09, 0.02]} />
              <meshStandardMaterial
                color="#020617"
                emissive="#38bdf8"
                emissiveIntensity={1.15}
                roughness={0.1}
              />
            </mesh>
            {/* Inner dark recessed drum cavity */}
            <mesh position={[0, h * 0.44, d * 0.48]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[drumR * 0.86, drumR * 0.86, 0.12, 24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.65} />
            </mesh>
            {/* Inner stainless drum highlight ring */}
            <mesh position={[0, h * 0.44, d * 0.505]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[drumR * 0.6, drumR * 0.6, 0.04, 20]} />
              <meshStandardMaterial color="#64748b" roughness={0.22} metalness={0.85} />
            </mesh>
            {/* Smoked tinted porthole glass door */}
            <mesh position={[0, h * 0.44, d * 0.525]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[drumR * 0.9, drumR * 0.9, 0.05, 28]} />
              <meshStandardMaterial
                color="#0f172a"
                roughness={0.05}
                metalness={0.5}
                transparent
                opacity={0.72}
              />
            </mesh>
            {/* Polished chrome circular door bezel ring */}
            <mesh position={[0, h * 0.44, d * 0.54]}>
              <torusGeometry args={[drumR, 0.07, 14, 32]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.9} />
            </mesh>
            {/* Door handle latch */}
            <mesh position={[drumR * 0.85, h * 0.44, d * 0.56]}>
              <boxGeometry args={[0.08, 0.34, 0.08]} />
              <meshStandardMaterial color="#334155" roughness={0.25} metalness={0.7} />
            </mesh>
            {/* Bottom service kickplate */}
            <mesh position={[0, 0.14, d * 0.502]}>
              <boxGeometry args={[w * 0.94, 0.14, 0.02]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.4} />
            </mesh>
          </group>
        )
      }

      // ================== MODERN VEHICLES (USER HIGHLIGHT!) ==================

      case "car":
        return <ModernVehicleBody w={w} d={d} h={h} variant="suv" />
      case "car_sedan":
        return <ModernVehicleBody w={w} d={d} h={h} variant="sedan" />
      case "car_ev":
        return <ModernVehicleBody w={w} d={d} h={h} variant="ev" />

      case "two_wheeler":
        return (
          <group>
            {/* Front & rear tires */}
            {[-w * 0.34, w * 0.34].map((wx) => (
              <group key={wx} position={[wx, 0.85, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.85, 0.85, 0.36, 18]} />
                  <meshStandardMaterial color="#171717" roughness={0.85} />
                </mesh>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.48, 0.48, 0.4, 14]} />
                  <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.8} />
                </mesh>
              </group>
            ))}
            {/* Sculpted modern electric scooter body */}
            <mesh position={[-w * 0.1, 1.75, 0]} castShadow>
              <boxGeometry args={[w * 0.54, 0.92, d * 0.62]} />
              <meshStandardMaterial color="#0ea5e9" roughness={0.2} metalness={0.55} />
            </mesh>
            {/* Contoured dark leather seat */}
            <mesh position={[-w * 0.12, 2.34, 0]} castShadow>
              <boxGeometry args={[w * 0.44, 0.28, d * 0.56]} />
              <meshStandardMaterial color="#1e293b" roughness={0.78} />
            </mesh>
            {/* Front apron + steering stem + handlebars */}
            <mesh position={[w * 0.25, 2.0, 0]} rotation={[0, 0, 0.22]} castShadow>
              <boxGeometry args={[0.62, 1.85, d * 0.55]} />
              <meshStandardMaterial color="#0284c7" roughness={0.2} metalness={0.55} />
            </mesh>
            <mesh position={[w * 0.22, 3.05, 0]}>
              <boxGeometry args={[0.16, 0.16, d * 0.96]} />
              <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.65} />
            </mesh>
            {/* LED headlamp */}
            <mesh position={[w * 0.41, 2.75, 0]}>
              <boxGeometry args={[0.12, 0.22, 0.42]} />
              <meshStandardMaterial color="#f8fafc" emissive="#e0f2fe" emissiveIntensity={1.2} />
            </mesh>
          </group>
        )

      // ================== MODERN LIVING & DINING ==================

      case "sofa_l":
        return (
          <group>
            {/* Slim tapered walnut wooden base frame & legs */}
            <mesh position={[0, 0.34, d * 0.22]} castShadow>
              <boxGeometry args={[w * 0.96, 0.22, d * 0.52]} />
              <meshStandardMaterial map={walnut?.map} color="#6b482f" roughness={0.45} />
            </mesh>
            <mesh position={[-w * 0.3, 0.34, -d * 0.14]} castShadow>
              <boxGeometry args={[w * 0.38, 0.22, d * 0.68]} />
              <meshStandardMaterial map={walnut?.map} color="#6b482f" roughness={0.45} />
            </mesh>
            {/* Plush bouclé main & chaise seat cushions */}
            <mesh position={[0, 0.92, d * 0.22]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.95, d * 0.55]} />
              <meshStandardMaterial map={fabric?.map} bumpMap={fabric?.bumpMap} bumpScale={0.04} color="#ede8e1" roughness={0.9} />
            </mesh>
            <mesh position={[-w * 0.3, 0.92, -d * 0.14]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.4, 0.95, d * 0.72]} />
              <meshStandardMaterial map={fabric?.map} bumpMap={fabric?.bumpMap} bumpScale={0.04} color="#ede8e1" roughness={0.9} />
            </mesh>
            {/* Modern contoured backrests */}
            <mesh position={[0, 1.92, d * 0.42]} castShadow>
              <boxGeometry args={[w, 1.35, 0.68]} />
              <meshStandardMaterial map={fabric?.map} bumpMap={fabric?.bumpMap} bumpScale={0.04} color="#e2dcd3" roughness={0.92} />
            </mesh>
            <mesh position={[-w * 0.43, 1.92, -d * 0.08]} castShadow>
              <boxGeometry args={[0.68, 1.35, d * 0.84]} />
              <meshStandardMaterial map={fabric?.map} bumpMap={fabric?.bumpMap} bumpScale={0.04} color="#e2dcd3" roughness={0.92} />
            </mesh>
            {/* Terracotta & sage designer throw pillows */}
            <mesh position={[w * 0.26, 1.72, d * 0.18]} rotation={[0.18, -0.25, 0.1]} castShadow>
              <boxGeometry args={[1.15, 0.95, 0.4]} />
              <meshStandardMaterial color="#c26b48" roughness={0.88} />
            </mesh>
            <mesh position={[-w * 0.15, 1.72, d * 0.16]} rotation={[0.15, 0.2, -0.08]} castShadow>
              <boxGeometry args={[1.05, 0.88, 0.38]} />
              <meshStandardMaterial color="#5f7d6e" roughness={0.88} />
            </mesh>
            <mesh position={[-w * 0.24, 1.72, -d * 0.28]} rotation={[0.1, 1.4, 0.12]} castShadow>
              <boxGeometry args={[1.05, 0.85, 0.36]} />
              <meshStandardMaterial color="#d49b4b" roughness={0.88} />
            </mesh>
          </group>
        )

      case "sofa_3":
        return (
          <group>
            <mesh position={[0, 0.32, 0]} castShadow>
              <boxGeometry args={[w * 0.95, 0.2, d * 0.84]} />
              <meshStandardMaterial map={walnut?.map} color="#6b482f" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.92, 0.12]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.88, 0.96, d * 0.78]} />
              <meshStandardMaterial map={fabric?.map} bumpMap={fabric?.bumpMap} bumpScale={0.04} color="#e7e2da" roughness={0.9} />
            </mesh>
            {/* Rounded modern armrests */}
            {[-w * 0.45, w * 0.45].map((ax) => (
              <mesh key={ax} position={[ax, 1.32, 0.05]} castShadow>
                <boxGeometry args={[0.58, 1.4, d * 0.88]} />
                <meshStandardMaterial map={fabric?.map} color="#ded8ce" roughness={0.9} />
              </mesh>
            ))}
            <mesh position={[0, 1.92, -d * 0.33]} castShadow>
              <boxGeometry args={[w, 1.38, 0.62]} />
              <meshStandardMaterial map={fabric?.map} color="#ded8ce" roughness={0.92} />
            </mesh>
            <mesh position={[-w * 0.28, 1.68, -d * 0.08]} rotation={[-0.18, 0.2, 0.1]} castShadow>
              <boxGeometry args={[1.0, 0.88, 0.36]} />
              <meshStandardMaterial color="#c26b48" roughness={0.88} />
            </mesh>
            <mesh position={[w * 0.28, 1.68, -d * 0.08]} rotation={[-0.18, -0.22, -0.1]} castShadow>
              <boxGeometry args={[1.0, 0.88, 0.36]} />
              <meshStandardMaterial color="#475569" roughness={0.88} />
            </mesh>
          </group>
        )

      case "armchair":
        return (
          <group>
            {/* Sculpted walnut wood frame & splayed legs */}
            {[-w * 0.42, w * 0.42].map((ax) => (
              <group key={ax}>
                <mesh position={[ax, 1.15, 0]} castShadow>
                  <boxGeometry args={[0.22, 1.6, d * 0.84]} />
                  <meshStandardMaterial map={walnut?.map} color="#6b482f" roughness={0.42} />
                </mesh>
              </group>
            ))}
            {/* Plush cushioned seat & angled backrest */}
            <mesh position={[0, 0.98, 0.08]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.78, 0.56, d * 0.78]} />
              <meshStandardMaterial map={fabric?.map} color="#d68a5c" roughness={0.88} />
            </mesh>
            <mesh position={[0, 1.95, -d * 0.28]} rotation={[-0.18, 0, 0]} castShadow>
              <boxGeometry args={[w * 0.78, 1.35, 0.45]} />
              <meshStandardMaterial map={fabric?.map} color="#c97b4b" roughness={0.88} />
            </mesh>
          </group>
        )

      case "coffee_table":
        return (
          <group>
            {/* Carrara marble tabletop */}
            <mesh position={[0, h - 0.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.18, d]} />
              <meshStandardMaterial
                map={carrara?.map}
                bumpMap={carrara?.bumpMap}
                bumpScale={0.01}
                color="#ffffff"
                roughness={0.14}
                metalness={0.08}
              />
            </mesh>
            {/* Sleek matte-black & brushed brass architectural frame */}
            <mesh position={[0, 0.16, 0]}>
              <boxGeometry args={[w * 0.84, 0.08, d * 0.78]} />
              <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.7} />
            </mesh>
            {[-w * 0.4, w * 0.4].map((lx) =>
              [-d * 0.36, d * 0.36].map((lz) => (
                <mesh key={`cl-${lx}-${lz}`} position={[lx, h / 2 - 0.05, lz]} castShadow>
                  <cylinderGeometry args={[0.06, 0.06, h - 0.16, 10]} />
                  <meshStandardMaterial color="#c8a15a" roughness={0.25} metalness={0.85} />
                </mesh>
              ))
            )}
            {/* Coffee table books + ceramic tray decor */}
            <mesh position={[-w * 0.16, h + 0.05, 0.08]} rotation={[0, 0.14, 0]} castShadow>
              <boxGeometry args={[0.92, 0.12, 0.68]} />
              <meshStandardMaterial color="#334155" roughness={0.7} />
            </mesh>
            <mesh position={[w * 0.2, h + 0.14, -0.05]} castShadow>
              <cylinderGeometry args={[0.22, 0.16, 0.28, 16]} />
              <meshStandardMaterial color="#d4a373" roughness={0.45} />
            </mesh>
          </group>
        )

      case "tv_unit":
        return (
          <group>
            {/* Architectural fluted walnut accent wall panel */}
            <mesh position={[0, Math.max(4.5, h) * 0.54, -d * 0.36]} receiveShadow>
              <boxGeometry args={[w * 0.98, Math.max(4.5, h) * 0.92, 0.12]} />
              <meshStandardMaterial map={walnut?.map} color="#5c3d28" roughness={0.5} />
            </mesh>
            {/* Soft warm cove LED glow strip behind panel */}
            <mesh position={[0, Math.max(4.5, h) * 0.54, -d * 0.43]}>
              <boxGeometry args={[w * 1.02, Math.max(4.5, h) * 0.88, 0.03]} />
              <meshStandardMaterial color="#fef3c7" emissive="#fde68a" emissiveIntensity={0.6} />
            </mesh>
            {/* Floating minimalist credenza console */}
            <mesh position={[0, 1.15, 0.05]} castShadow receiveShadow>
              <boxGeometry args={[w, 1.1, d * 0.85]} />
              <meshStandardMaterial map={oak?.map} color="#d6c5b3" roughness={0.42} />
            </mesh>
            <mesh position={[0, 1.73, 0.05]} receiveShadow>
              <boxGeometry args={[w + 0.06, 0.08, d * 0.9]} />
              <meshStandardMaterial map={carrara?.map} color="#ffffff" roughness={0.16} />
            </mesh>
            {/* Ultra-slim 65" OLED frameless smart TV */}
            <mesh position={[0, 3.65, -d * 0.18]} castShadow>
              <boxGeometry args={[w * 0.72, 2.55, 0.12]} />
              <meshStandardMaterial color="#090d16" roughness={0.08} metalness={0.55} />
            </mesh>
            {/* Slim soundbar on credenza */}
            <mesh position={[0, 1.9, 0.1]} castShadow>
              <boxGeometry args={[w * 0.48, 0.18, 0.24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.4} />
            </mesh>
          </group>
        )

      case "bookshelf":
        return (
          <group>
            {/* Slim matte-black steel vertical uprights */}
            {[-w * 0.47, 0, w * 0.47].map((sx) => (
              <mesh key={sx} position={[sx, h / 2, 0]} castShadow>
                <boxGeometry args={[0.08, h, d * 0.9]} />
                <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.65} />
              </mesh>
            ))}
            {/* 5 warm walnut shelves + colorful book stacks */}
            {[0.4, 1.8, 3.2, 4.6, 6.0].filter((sy) => sy < h).map((sy, idx) => (
              <group key={sy} position={[0, sy, 0]}>
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[w, 0.1, d]} />
                  <meshStandardMaterial map={walnut?.map} color="#734d32" roughness={0.45} />
                </mesh>
                <mesh position={[-w * 0.24, 0.42, 0]} castShadow>
                  <boxGeometry args={[0.85, 0.72, d * 0.68]} />
                  <meshStandardMaterial color={idx % 2 === 0 ? "#475569" : "#b45309"} roughness={0.8} />
                </mesh>
                <mesh position={[w * 0.24, 0.36, 0]} castShadow>
                  <cylinderGeometry args={[0.2, 0.14, 0.6, 14]} />
                  <meshStandardMaterial color={idx % 2 === 0 ? "#e2e8f0" : "#5f7d6e"} roughness={0.4} />
                </mesh>
              </group>
            ))}
          </group>
        )

      case "shoe_rack":
        return (
          <group>
            {/* Walnut slat entryway console */}
            <mesh position={[0, h * 0.48, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.82, d]} />
              <meshStandardMaterial map={walnut?.map} color="#6b482f" roughness={0.46} />
            </mesh>
            {/* Soft cushioned top bench */}
            <mesh position={[0, h * 0.94, 0]} castShadow>
              <boxGeometry args={[w * 0.98, 0.22, d * 0.96]} />
              <meshStandardMaterial map={fabric?.map} color="#e7e2da" roughness={0.88} />
            </mesh>
            {/* Sleek round decorative wall mirror above */}
            <mesh position={[0, h + 1.5, -d * 0.42]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[1.05, 1.05, 0.08, 28]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.05} metalness={0.92} />
            </mesh>
          </group>
        )

      case "dining_6":
      case "dining_4": {
        const chairXs = item.kind === "dining_6" ? [-w * 0.32, 0, w * 0.32] : [-w * 0.24, w * 0.24]
        return (
          <group>
            {/* White Carrara marble dining tabletop */}
            <mesh position={[0, 2.42, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.18, d]} />
              <meshStandardMaterial map={carrara?.map} color="#ffffff" roughness={0.14} metalness={0.08} />
            </mesh>
            {/* Sculptural fluted walnut twin pedestals */}
            {[-w * 0.28, w * 0.28].map((px) => (
              <mesh key={px} position={[px, 1.2, 0]} castShadow>
                <cylinderGeometry args={[0.42, 0.52, 2.34, 18]} />
                <meshStandardMaterial map={walnut?.map} color="#5a3b26" roughness={0.48} />
              </mesh>
            ))}
            {/* Table centerpiece bowl */}
            <mesh position={[0, 2.66, 0]} castShadow>
              <cylinderGeometry args={[0.42, 0.25, 0.3, 18]} />
              <meshStandardMaterial color="#c8a15a" roughness={0.3} metalness={0.75} />
            </mesh>
            {/* Designer upholstered dining chairs */}
            {chairXs.map((cx) =>
              [-1, 1].map((side) => (
                <group key={`${cx}-${side}`} position={[cx, 0, side * (d * 0.62)]}>
                  <mesh position={[0, 1.48, 0]} castShadow>
                    <boxGeometry args={[1.3, 0.22, 1.25]} />
                    <meshStandardMaterial map={fabric?.map} color="#e5ded4" roughness={0.86} />
                  </mesh>
                  <mesh position={[0, 2.25, side * 0.54]} castShadow>
                    <boxGeometry args={[1.3, 1.38, 0.2]} />
                    <meshStandardMaterial map={fabric?.map} color="#d8d0c5" roughness={0.88} />
                  </mesh>
                  {[-0.5, 0.5].map((lx) =>
                    [-0.45, 0.45].map((lz) => (
                      <mesh key={`${lx}-${lz}`} position={[lx, 0.72, lz]}>
                        <cylinderGeometry args={[0.045, 0.035, 1.44, 8]} />
                        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.7} />
                      </mesh>
                    ))
                  )}
                </group>
              ))
            )}
          </group>
        )
      }

      // ================== MODERN BEDROOM & STUDY ==================

      case "bed_king":
      case "bed_queen":
      case "bed_single": {
        const pillows = item.kind === "bed_single" ? [0] : [-w * 0.22, w * 0.22]
        return (
          <group>
            {/* Floating walnut platform bed base */}
            <mesh position={[0, 0.58, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.82, d]} />
              <meshStandardMaterial map={walnut?.map} color="#5e3e28" roughness={0.48} />
            </mesh>
            {/* Plush crisp hotel-white mattress */}
            <mesh position={[0, 1.28, 0.08]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.94, 0.68, d * 0.9]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.9} />
            </mesh>
            {/* Layered textured duvet + accent throw runner */}
            <mesh position={[0, 1.42, d * 0.14]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.96, 0.48, d * 0.62]} />
              <meshStandardMaterial map={fabric?.map} color="#d8dee9" roughness={0.9} />
            </mesh>
            <mesh position={[0, 1.68, d * 0.34]} castShadow>
              <boxGeometry args={[w * 0.97, 0.08, d * 0.2]} />
              <meshStandardMaterial color="#64748b" roughness={0.88} />
            </mesh>
            {/* Upholstered luxury winged headboard */}
            <mesh position={[0, 2.05, -d * 0.46]} castShadow>
              <boxGeometry args={[w + 0.5, 3.1, 0.34]} />
              <meshStandardMaterial map={fabric?.map} color="#d6cfc6" roughness={0.9} />
            </mesh>
            <mesh position={[0, 2.05, -d * 0.48]}>
              <boxGeometry args={[w + 0.7, 3.2, 0.14]} />
              <meshStandardMaterial map={walnut?.map} color="#553621" roughness={0.45} />
            </mesh>
            {/* Plump hotel pillows */}
            {pillows.map((px) => (
              <mesh key={px} position={[px, 1.78, -d * 0.26]} rotation={[0.25, 0, 0]} castShadow>
                <boxGeometry args={[w * 0.36, 0.38, 0.95]} />
                <meshStandardMaterial color="#ffffff" roughness={0.92} />
              </mesh>
            ))}
            {/* Floating bedside nightstands + warm glowing table lamps (King / Queen) */}
            {item.kind !== "bed_single" ? (
              [-w * 0.62, w * 0.62].map((nx) => (
                <group key={nx} position={[nx, 0, -d * 0.34]}>
                  <mesh position={[0, 1.1, 0]} castShadow>
                    <boxGeometry args={[1.15, 0.68, 1.15]} />
                    <meshStandardMaterial map={walnut?.map} color="#5e3e28" roughness={0.46} />
                  </mesh>
                  <mesh position={[0, 1.65, 0]}>
                    <cylinderGeometry args={[0.08, 0.14, 0.45, 12]} />
                    <meshStandardMaterial color="#c8a15a" roughness={0.25} metalness={0.8} />
                  </mesh>
                  <mesh position={[0, 2.05, 0]}>
                    <cylinderGeometry args={[0.22, 0.34, 0.48, 16]} />
                    <meshStandardMaterial color="#fffbeb" emissive="#fde68a" emissiveIntensity={0.65} roughness={0.6} />
                  </mesh>
                </group>
              ))
            ) : null}
          </group>
        )
      }

      case "wardrobe":
        return (
          <group>
            {/* Main walnut carcass */}
            <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h, d]} />
              <meshStandardMaterial map={walnut?.map} color="#5d3f2a" roughness={0.45} />
            </mesh>
            {/* Modern fluted & smoked-glass sliding shutter panels */}
            {[-w * 0.25, w * 0.25].map((px, i) => (
              <mesh key={px} position={[px, h * 0.51, d * 0.505]} castShadow>
                <boxGeometry args={[w * 0.48, h * 0.94, 0.06]} />
                <meshStandardMaterial
                  color={i === 0 ? "#e8e2d9" : "#2d3748"}
                  roughness={i === 0 ? 0.35 : 0.12}
                  metalness={i === 0 ? 0.08 : 0.45}
                />
              </mesh>
            ))}
            {/* Full-height brushed bronze vertical profile handles */}
            {[-0.12, 0.12].map((hx) => (
              <mesh key={hx} position={[hx, h * 0.51, d * 0.545]}>
                <boxGeometry args={[0.06, h * 0.72, 0.05]} />
                <meshStandardMaterial color="#c8a15a" roughness={0.25} metalness={0.88} />
              </mesh>
            ))}
          </group>
        )

      case "study_desk":
        return (
          <group>
            {/* Oak tabletop */}
            <mesh position={[0, h - 0.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.14, d]} />
              <meshStandardMaterial map={oak?.map} color="#c9a882" roughness={0.42} />
            </mesh>
            {/* Matte-black minimalist A-frame steel legs */}
            {[-w * 0.44, w * 0.44].map((lx) => (
              <mesh key={lx} position={[lx, (h - 0.14) / 2, 0]} castShadow>
                <boxGeometry args={[0.12, h - 0.14, d * 0.88]} />
                <meshStandardMaterial color="#1e293b" roughness={0.38} metalness={0.68} />
              </mesh>
            ))}
            {/* Slim ultrawide desktop monitor */}
            <mesh position={[0, h + 0.82, -d * 0.24]} castShadow>
              <boxGeometry args={[w * 0.52, 1.15, 0.08]} />
              <meshStandardMaterial color="#0f172a" roughness={0.12} metalness={0.5} />
            </mesh>
            <mesh position={[0, h + 0.18, -d * 0.26]}>
              <boxGeometry args={[0.18, 0.42, 0.18]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.8} />
            </mesh>
            {/* Compact wireless keyboard */}
            <mesh position={[0, h + 0.02, d * 0.14]}>
              <boxGeometry args={[1.25, 0.05, 0.44]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.4} />
            </mesh>
          </group>
        )

      case "office_chair":
        return (
          <group>
            {/* 5-star caster base + pneumatic gas lift */}
            <mesh position={[0, 0.18, 0]}>
              <cylinderGeometry args={[0.85, 0.85, 0.12, 5]} />
              <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.65} />
            </mesh>
            <mesh position={[0, 0.78, 0]}>
              <cylinderGeometry args={[0.1, 0.1, 1.1, 12]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.22} metalness={0.85} />
            </mesh>
            {/* Cushioned seat & curved ergonomic mesh backrest */}
            <mesh position={[0, 1.48, 0.05]} castShadow>
              <boxGeometry args={[w * 0.82, 0.26, d * 0.8]} />
              <meshStandardMaterial color="#334155" roughness={0.82} />
            </mesh>
            <mesh position={[0, 2.45, -d * 0.34]} rotation={[-0.12, 0, 0]} castShadow>
              <boxGeometry args={[w * 0.78, 1.65, 0.16]} />
              <meshStandardMaterial color="#1e293b" roughness={0.75} />
            </mesh>
          </group>
        )

      // ================== MODERN KITCHEN & BATH ==================

      case "kitchen_counter":
        return (
          <group>
            {/* Matte sage/graphite handleless modular base cabinets */}
            <mesh position={[0, h * 0.46, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h - 0.24, d * 0.94]} />
              <meshStandardMaterial color="#d8d4cc" roughness={0.5} />
            </mesh>
            {/* Dark recessed toe-kick plinth */}
            <mesh position={[0, 0.16, 0.04]}>
              <boxGeometry args={[w * 0.98, 0.32, d * 0.84]} />
              <meshStandardMaterial color="#1e293b" roughness={0.7} />
            </mesh>
            {/* Polished dark quartz countertop slab */}
            <mesh position={[0, h - 0.08, 0]} castShadow receiveShadow>
              <boxGeometry args={[w + 0.12, 0.18, d + 0.12]} />
              <meshStandardMaterial color="#1f2937" roughness={0.16} metalness={0.2} />
            </mesh>
            {/* Sleek dado backsplash upstand */}
            <mesh position={[0, h + 0.85, -d * 0.46]} receiveShadow>
              <boxGeometry args={[w, 1.7, 0.08]} />
              <meshStandardMaterial map={carrara?.map} color="#f8fafc" roughness={0.2} />
            </mesh>
          </group>
        )

      case "kitchen_island":
        return (
          <group>
            {/* Fluted warm walnut island base */}
            <mesh position={[0, h * 0.46, -d * 0.1]} castShadow receiveShadow>
              <boxGeometry args={[w * 0.92, h - 0.24, d * 0.68]} />
              <meshStandardMaterial map={walnut?.map} color="#63422b" roughness={0.45} />
            </mesh>
            {/* Waterfall Carrara marble top & side cheeks */}
            <mesh position={[0, h - 0.08, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.18, d]} />
              <meshStandardMaterial map={carrara?.map} color="#ffffff" roughness={0.14} metalness={0.08} />
            </mesh>
            {[-w * 0.49, w * 0.49].map((sx) => (
              <mesh key={sx} position={[sx, h * 0.48, 0]} castShadow>
                <boxGeometry args={[0.14, h - 0.06, d]} />
                <meshStandardMaterial map={carrara?.map} color="#ffffff" roughness={0.14} />
              </mesh>
            ))}
            {/* 2 modern upholstered bar stools tucked under overhang */}
            {[-w * 0.24, w * 0.24].map((bx) => (
              <group key={bx} position={[bx, 0, d * 0.42]}>
                <mesh position={[0, 1.05, 0]}>
                  <cylinderGeometry args={[0.06, 0.06, 2.0, 10]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.75} />
                </mesh>
                <mesh position={[0, 0.08, 0]}>
                  <cylinderGeometry args={[0.52, 0.52, 0.08, 16]} />
                  <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.75} />
                </mesh>
                <mesh position={[0, 2.1, 0]} castShadow>
                  <cylinderGeometry args={[0.56, 0.54, 0.22, 18]} />
                  <meshStandardMaterial map={fabric?.map} color="#d6c5b3" roughness={0.88} />
                </mesh>
              </group>
            ))}
          </group>
        )

      case "stove":
        return (
          <group>
            {/* Black toughened-glass built-in 4-burner hob */}
            <mesh position={[0, 2.94, 0]} castShadow>
              <boxGeometry args={[w, 0.12, d]} />
              <meshStandardMaterial color="#090d16" roughness={0.08} metalness={0.55} />
            </mesh>
            {/* 4 Brass & cast-iron gas burners */}
            {[-w * 0.26, w * 0.26].map((bx) =>
              [-d * 0.22, d * 0.22].map((bz) => (
                <mesh key={`b-${bx}-${bz}`} position={[bx, 3.04, bz]}>
                  <cylinderGeometry args={[0.26, 0.28, 0.08, 16]} />
                  <meshStandardMaterial color="#b4833e" roughness={0.3} metalness={0.85} />
                </mesh>
              ))
            )}
          </group>
        )

      case "sink":
        return (
          <group>
            {/* Brushed stainless undermount sink basin */}
            <mesh position={[0, 2.9, 0]}>
              <boxGeometry args={[w, 0.12, d]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.22} metalness={0.85} />
            </mesh>
            <mesh position={[0, 2.93, 0]}>
              <boxGeometry args={[w * 0.84, 0.1, d * 0.78]} />
              <meshStandardMaterial color="#64748b" roughness={0.28} metalness={0.85} />
            </mesh>
            {/* Modern matte-black / chrome gooseneck mixer tap */}
            <mesh position={[0, 3.35, -d * 0.36]}>
              <cylinderGeometry args={[0.05, 0.06, 0.85, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
            </mesh>
            <mesh position={[0, 3.72, -d * 0.18]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 0.42, 10]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
            </mesh>
          </group>
        )

      case "fridge":
        return (
          <group>
            {/* Modern brushed black-stainless French Double-Door Refrigerator */}
            <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h, d * 0.92]} />
              <meshStandardMaterial color="#334155" roughness={0.24} metalness={0.78} />
            </mesh>
            {/* Twin upper French doors */}
            {[-w * 0.245, w * 0.245].map((dx) => (
              <mesh key={dx} position={[dx, h * 0.66, d * 0.48]} castShadow>
                <boxGeometry args={[w * 0.47, h * 0.62, 0.08]} />
                <meshStandardMaterial color="#475569" roughness={0.22} metalness={0.82} />
              </mesh>
            ))}
            {/* Bottom freezer drawer */}
            <mesh position={[0, h * 0.18, d * 0.48]} castShadow>
              <boxGeometry args={[w * 0.96, h * 0.31, 0.08]} />
              <meshStandardMaterial color="#3f4c5e" roughness={0.24} metalness={0.8} />
            </mesh>
            {/* Recessed ice & chilled water dispenser with glowing LED */}
            <mesh position={[-w * 0.24, h * 0.66, d * 0.515]}>
              <boxGeometry args={[w * 0.24, h * 0.18, 0.04]} />
              <meshStandardMaterial color="#0f172a" roughness={0.2} metalness={0.4} />
            </mesh>
            <mesh position={[-w * 0.24, h * 0.72, d * 0.535]}>
              <boxGeometry args={[w * 0.18, 0.12, 0.02]} />
              <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.95} />
            </mesh>
            {/* Vertical brushed chrome handles */}
            {[-0.08, 0.08].map((hx) => (
              <mesh key={hx} position={[hx, h * 0.66, d * 0.55]}>
                <boxGeometry args={[0.05, h * 0.42, 0.06]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.92} />
              </mesh>
            ))}
          </group>
        )

      case "toilet":
        return (
          <group>
            {/* Concealed flush cistern box & dual-flush chrome plate */}
            <mesh position={[0, 1.55, -d * 0.36]} castShadow>
              <boxGeometry args={[w * 0.96, 2.3, 0.48]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.25} />
            </mesh>
            <mesh position={[0, 2.28, -d * 0.11]}>
              <boxGeometry args={[0.52, 0.32, 0.04]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.88} />
            </mesh>
            {/* Sleek modern white ceramic wall-hung bowl */}
            <mesh position={[0, 1.05, 0.14]} castShadow>
              <cylinderGeometry args={[w * 0.44, w * 0.34, 1.15, 20]} />
              <meshStandardMaterial color="#ffffff" roughness={0.12} metalness={0.05} />
            </mesh>
            <mesh position={[0, 1.66, 0.14]}>
              <cylinderGeometry args={[w * 0.45, w * 0.45, 0.08, 20]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.16} />
            </mesh>
          </group>
        )

      case "washbasin":
        return (
          <group>
            {/* Floating walnut vanity cabinet */}
            <mesh position={[0, 1.95, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 1.2, d]} />
              <meshStandardMaterial map={walnut?.map} color="#63422b" roughness={0.45} />
            </mesh>
            {/* White stone vanity top */}
            <mesh position={[0, 2.6, 0]} receiveShadow>
              <boxGeometry args={[w + 0.06, 0.12, d + 0.06]} />
              <meshStandardMaterial map={carrara?.map} color="#ffffff" roughness={0.14} />
            </mesh>
            {/* Modern countertop ceramic vessel basin */}
            <mesh position={[0, 2.88, 0.06]} castShadow>
              <cylinderGeometry args={[Math.min(w, d) * 0.38, Math.min(w, d) * 0.3, 0.44, 22]} />
              <meshStandardMaterial color="#ffffff" roughness={0.12} />
            </mesh>
            {/* Chrome tall basin mixer tap */}
            <mesh position={[0, 3.02, -d * 0.32]}>
              <cylinderGeometry args={[0.045, 0.05, 0.68, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.92} />
            </mesh>
            {/* Backlit LED circular designer mirror above vanity */}
            {!cutaway ? (
              <group position={[0, 4.7, -d * 0.46]}>
                <mesh rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[Math.min(w * 0.42, 1.05), Math.min(w * 0.42, 1.05), 0.06, 28]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.05} metalness={0.94} />
                </mesh>
                <mesh position={[0, 0, -0.04]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[Math.min(w * 0.44, 1.1), Math.min(w * 0.44, 1.1), 0.03, 28]} />
                  <meshStandardMaterial color="#fffbeb" emissive="#fef3c7" emissiveIntensity={0.85} />
                </mesh>
              </group>
            ) : null}
          </group>
        )

      case "shower": {
        const shH = cutaway ? Math.min(h, 3.5) : h
        return (
          <group>
            {/* Anti-slip stone shower tray */}
            <mesh position={[0, 0.1, 0]} receiveShadow>
              <boxGeometry args={[w, 0.18, d]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.55} />
            </mesh>
            {/* Frameless toughened-glass enclosure walls + matte-black slim frames */}
            <mesh position={[0, shH / 2, d / 2 - 0.04]}>
              <boxGeometry args={[w, shH, 0.06]} />
              <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} roughness={0.06} metalness={0.3} />
            </mesh>
            <mesh position={[w / 2 - 0.04, shH / 2, 0]}>
              <boxGeometry args={[0.06, shH, d]} />
              <meshStandardMaterial color="#bae6fd" transparent opacity={0.34} roughness={0.06} metalness={0.3} />
            </mesh>
            <mesh position={[w / 2 - 0.04, shH / 2, d / 2 - 0.04]}>
              <boxGeometry args={[0.1, shH, 0.1]} />
              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.7} />
            </mesh>
            {/* Overhead chrome rain-shower pipe & square rain head */}
            <mesh position={[0, shH * 0.65, -d / 2 + 0.16]}>
              <cylinderGeometry args={[0.04, 0.04, shH * 0.65, 10]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
            </mesh>
            <mesh position={[0, shH * 0.92, -d * 0.12]}>
              <boxGeometry args={[0.75, 0.06, 0.75]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.92} />
            </mesh>
          </group>
        )
      }

      case "bathtub":
        return (
          <group>
            {/* Sculpted modern freestanding matte-white spa soaking tub */}
            <mesh position={[0, h * 0.48, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.92, d]} />
              <meshStandardMaterial color="#ffffff" roughness={0.16} metalness={0.05} />
            </mesh>
            {/* Recessed interior water basin */}
            <mesh position={[0, h * 0.88, 0]}>
              <boxGeometry args={[w * 0.86, 0.14, d * 0.78]} />
              <meshStandardMaterial color="#bae6fd" roughness={0.08} metalness={0.2} />
            </mesh>
            {/* Floor-mounted brushed chrome waterfall faucet */}
            <mesh position={[-w * 0.42, h * 0.75, -d * 0.48]}>
              <cylinderGeometry args={[0.06, 0.08, h * 1.4, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
            </mesh>
          </group>
        )

      case "indian_wc":
        return (
          <group>
            {/* Glazed white ceramic Orissa squatting pan platform */}
            <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.32, d]} />
              <meshStandardMaterial color="#ffffff" roughness={0.14} metalness={0.05} />
            </mesh>
            {/* Recessed ceramic basin chute */}
            <mesh position={[0, 0.33, 0.06]}>
              <boxGeometry args={[w * 0.46, 0.04, d * 0.72]} />
              <meshStandardMaterial color="#dbeafe" roughness={0.12} />
            </mesh>
            {/* Anti-slip textured twin footrest pads */}
            {[-w * 0.33, w * 0.33].map((fx) => (
              <mesh key={fx} position={[fx, 0.35, 0.05]}>
                <boxGeometry args={[w * 0.24, 0.05, d * 0.54]} />
                <meshStandardMaterial color="#f1f5f9" roughness={0.45} />
              </mesh>
            ))}
            {/* Chrome flush valve pipe & health faucet on back wall */}
            <mesh position={[0, 1.3, -d * 0.46]}>
              <cylinderGeometry args={[0.05, 0.05, 2.2, 10]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.18} metalness={0.9} />
            </mesh>
            <mesh position={[w * 0.38, 1.5, -d * 0.44]}>
              <boxGeometry args={[0.24, 0.38, 0.12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.88} />
            </mesh>
          </group>
        )

      case "bidet":
        return (
          <group>
            {/* Sleek glazed white one-piece ceramic bidet */}
            <mesh position={[0, 0.72, 0.04]} castShadow>
              <cylinderGeometry args={[w * 0.46, w * 0.34, 1.38, 20]} />
              <meshStandardMaterial color="#ffffff" roughness={0.12} metalness={0.06} />
            </mesh>
            <mesh position={[0, 1.4, -d * 0.32]} castShadow>
              <boxGeometry args={[w * 0.88, 0.16, d * 0.36]} />
              <meshStandardMaterial color="#ffffff" roughness={0.12} />
            </mesh>
            {/* Chrome hot/cold mixer spout */}
            <mesh position={[0, 1.68, -d * 0.34]}>
              <cylinderGeometry args={[0.05, 0.06, 0.42, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.92} />
            </mesh>
          </group>
        )

      case "urinal":
        return (
          <group>
            {/* Wall-mounted sleek white ceramic urinal body */}
            <mesh position={[0, h * 0.48, -d * 0.12]} castShadow>
              <boxGeometry args={[w * 0.92, h * 0.84, d * 0.72]} />
              <meshStandardMaterial color="#ffffff" roughness={0.12} metalness={0.05} />
            </mesh>
            {/* Inner curved ceramic bowl recess */}
            <mesh position={[0, h * 0.44, d * 0.16]}>
              <cylinderGeometry args={[w * 0.36, w * 0.28, h * 0.62, 16]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.14} />
            </mesh>
            {/* Brushed-chrome infrared sensor auto-flush plate */}
            <mesh position={[0, h * 0.96, -d * 0.42]}>
              <boxGeometry args={[0.42, 0.42, 0.06]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.16} metalness={0.9} />
            </mesh>
            <mesh position={[0, h * 0.96, -d * 0.38]}>
              <boxGeometry args={[0.14, 0.08, 0.02]} />
              <meshStandardMaterial color="#0f172a" emissive="#ef4444" emissiveIntensity={0.6} />
            </mesh>
          </group>
        )

      case "double_vanity":
        return (
          <group>
            {/* Wide floating fluted-walnut double bathroom vanity console */}
            <mesh position={[0, 1.92, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 1.25, d]} />
              <meshStandardMaterial map={walnut?.map} color="#5e3e28" roughness={0.44} />
            </mesh>
            {/* White Carrara marble double countertop */}
            <mesh position={[0, 2.6, 0]} receiveShadow>
              <boxGeometry args={[w + 0.08, 0.14, d + 0.08]} />
              <meshStandardMaterial map={carrara?.map} color="#ffffff" roughness={0.14} metalness={0.08} />
            </mesh>
            {/* Twin modern ceramic vessel basins + chrome mixers */}
            {[-w * 0.26, w * 0.26].map((vx) => (
              <group key={vx} position={[vx, 0, 0]}>
                <mesh position={[0, 2.9, 0.06]} castShadow>
                  <cylinderGeometry args={[0.66, 0.54, 0.44, 22]} />
                  <meshStandardMaterial color="#ffffff" roughness={0.12} />
                </mesh>
                <mesh position={[0, 3.04, -d * 0.34]}>
                  <cylinderGeometry args={[0.045, 0.055, 0.72, 12]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.92} />
                </mesh>
              </group>
            ))}
            {/* Wide architectural backlit LED rectangular vanity mirror */}
            {!cutaway ? (
              <group position={[0, 4.75, -d * 0.46]}>
                <mesh>
                  <boxGeometry args={[w * 0.92, 2.2, 0.06]} />
                  <meshStandardMaterial color="#e2e8f0" roughness={0.05} metalness={0.94} />
                </mesh>
                <mesh position={[0, 0, -0.04]}>
                  <boxGeometry args={[w * 0.96, 2.28, 0.03]} />
                  <meshStandardMaterial color="#fffbeb" emissive="#fef3c7" emissiveIntensity={0.85} />
                </mesh>
              </group>
            ) : null}
          </group>
        )

      case "pedestal_basin":
        return (
          <group>
            {/* Floor-standing sculpted white ceramic pedestal column */}
            <mesh position={[0, 1.25, -0.06]} castShadow receiveShadow>
              <cylinderGeometry args={[0.32, 0.4, 2.45, 18]} />
              <meshStandardMaterial color="#ffffff" roughness={0.14} metalness={0.04} />
            </mesh>
            {/* Flared ceramic wash basin bowl */}
            <mesh position={[0, 2.58, 0.06]} castShadow>
              <cylinderGeometry args={[w * 0.48, w * 0.3, 0.58, 22]} />
              <meshStandardMaterial color="#ffffff" roughness={0.12} metalness={0.05} />
            </mesh>
            {/* Chrome pillar tap */}
            <mesh position={[0, 3.04, -d * 0.3]}>
              <cylinderGeometry args={[0.045, 0.055, 0.56, 12]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.92} />
            </mesh>
          </group>
        )

      case "shower_panel":
        return (
          <group>
            {/* Brushed matte-black / stainless vertical spa shower tower */}
            <mesh position={[0, h * 0.48, -d * 0.32]} castShadow>
              <boxGeometry args={[w * 0.68, h * 0.92, 0.24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.24} metalness={0.78} />
            </mesh>
            {/* Overhead cantilevered rainfall head */}
            <mesh position={[0, h * 0.92, d * 0.08]} castShadow>
              <boxGeometry args={[w * 0.72, 0.12, d * 0.88]} />
              <meshStandardMaterial color="#334155" roughness={0.22} metalness={0.82} />
            </mesh>
            {/* 4 Chrome hydro-massage body jet nozzles */}
            {[0.36, 0.48, 0.6, 0.72].map((frac) => (
              <mesh key={frac} position={[0, h * frac, -d * 0.18]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.1, 0.1, 0.06, 14]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.15} metalness={0.92} />
              </mesh>
            ))}
            {/* Thermostatic mixer chrome knobs */}
            {[-0.14, 0.14].map((kx) => (
              <mesh key={kx} position={[kx, h * 0.2, -d * 0.16]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.08, 0.08, 0.12, 14]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.16} metalness={0.92} />
              </mesh>
            ))}
          </group>
        )

      case "jacuzzi":
        return (
          <group>
            {/* Luxury corner spa whirlpool acrylic deck */}
            <mesh position={[0, h * 0.48, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.94, d]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.14} metalness={0.08} />
            </mesh>
            {/* Recessed shimmering aqua whirlpool water basin */}
            <mesh position={[0.12, h * 0.88, 0.12]}>
              <cylinderGeometry args={[Math.min(w, d) * 0.4, Math.min(w, d) * 0.36, 0.24, 28]} />
              <meshStandardMaterial color="#7dd3fc" roughness={0.06} metalness={0.25} />
            </mesh>
            {/* Soft charcoal spa headrests */}
            <mesh position={[-w * 0.28, h * 0.98, -d * 0.22]} rotation={[0, Math.PI / 4, 0]}>
              <boxGeometry args={[1.25, 0.22, 0.45]} />
              <meshStandardMaterial color="#334155" roughness={0.75} />
            </mesh>
            <mesh position={[w * 0.24, h * 0.98, -d * 0.28]} rotation={[0, -Math.PI / 6, 0]}>
              <boxGeometry args={[1.25, 0.22, 0.45]} />
              <meshStandardMaterial color="#334155" roughness={0.75} />
            </mesh>
            {/* Chrome cascade waterfall filler */}
            <mesh position={[-w * 0.36, h * 1.12, d * 0.34]}>
              <boxGeometry args={[0.45, 0.36, 0.24]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
            </mesh>
          </group>
        )

      case "mirror_cabinet":
        return (
          <group>
            {/* Floating walnut/white recessed medicine cabinet box */}
            <mesh position={[0, h * 0.5, -d * 0.08]} castShadow>
              <boxGeometry args={[w, h, d * 0.78]} />
              <meshStandardMaterial color="#f1f5f9" roughness={0.35} />
            </mesh>
            {/* Glossy front mirror glass */}
            <mesh position={[0, h * 0.5, d * 0.34]}>
              <boxGeometry args={[w * 0.96, h * 0.94, 0.05]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.04} metalness={0.95} />
            </mesh>
            {/* Warm perimeter LED halo strip */}
            <mesh position={[0, h * 0.5, -d * 0.46]}>
              <boxGeometry args={[w * 1.04, h * 1.04, 0.03]} />
              <meshStandardMaterial color="#fffbeb" emissive="#fef3c7" emissiveIntensity={0.85} />
            </mesh>
          </group>
        )

      case "towel_warmer":
        return (
          <group>
            {/* Twin vertical brushed-chrome heated uprights */}
            {[-w * 0.44, w * 0.44].map((rx) => (
              <mesh key={rx} position={[rx, h * 0.5, 0]} castShadow>
                <cylinderGeometry args={[0.045, 0.045, h, 12]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
              </mesh>
            ))}
            {/* Horizontal chrome heating rungs */}
            {[0.14, 0.28, 0.42, 0.56, 0.7, 0.84].map((frac) => (
              <mesh key={frac} position={[0, h * frac, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.032, 0.032, w * 0.88, 10]} />
                <meshStandardMaterial color="#e2e8f0" roughness={0.16} metalness={0.92} />
              </mesh>
            ))}
            {/* Soft neatly draped spa bath towel */}
            <mesh position={[0, h * 0.58, 0.06]} castShadow>
              <boxGeometry args={[w * 0.68, h * 0.34, 0.12]} />
              <meshStandardMaterial map={fabric?.map} color="#e7e2da" roughness={0.92} />
            </mesh>
          </group>
        )

      case "exhaust_fan":
        return (
          <group>
            {/* Sleek matte-white bathroom wall exhaust fan housing */}
            <mesh position={[0, h * 0.5, -d * 0.15]} castShadow>
              <boxGeometry args={[w, h, d * 0.62]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.28} />
            </mesh>
            {/* Circular dark vent aperture + fan hub */}
            <mesh position={[0, h * 0.5, d * 0.18]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[Math.min(w, h) * 0.36, Math.min(w, h) * 0.36, 0.05, 20]} />
              <meshStandardMaterial color="#334155" roughness={0.45} />
            </mesh>
            <mesh position={[0, h * 0.5, d * 0.21]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.14, 0.14, 0.06, 14]} />
              <meshStandardMaterial color="#cbd5e1" roughness={0.25} metalness={0.5} />
            </mesh>
          </group>
        )

      case "linen_cabinet":
        return (
          <group>
            {/* Tall slim bathroom walnut & matte-white storage tower */}
            <mesh position={[0, h * 0.25, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.48, d]} />
              <meshStandardMaterial map={walnut?.map} color="#63422b" roughness={0.46} />
            </mesh>
            <mesh position={[0, h * 0.74, -d * 0.04]} castShadow receiveShadow>
              <boxGeometry args={[w, h * 0.48, d * 0.92]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
            {/* Open rolled spa towel stacks */}
            {[0.58, 0.74, 0.88].map((frac, idx) => (
              <mesh key={frac} position={[0, h * frac, 0.12]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.2, 0.2, w * 0.72, 12]} />
                <meshStandardMaterial color={idx === 1 ? "#cbd5e1" : "#f1ede5"} roughness={0.9} />
              </mesh>
            ))}
          </group>
        )

      // ================== INDIAN & EXTERIOR ==================

      case "pooja_mandir":
        return (
          <group>
            {/* Base teak storage cabinet */}
            <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 2.3, d]} />
              <meshStandardMaterial map={walnut?.map} color="#7c4722" roughness={0.44} />
            </mesh>
            {/* Warm backlit inner sanctum panel */}
            <mesh position={[0, 3.45, -d * 0.36]}>
              <boxGeometry args={[w * 0.86, 2.25, 0.08]} />
              <meshStandardMaterial color="#fffbeb" emissive="#fbbf24" emissiveIntensity={0.65} />
            </mesh>
            {/* Carved teak pillars */}
            {[-w * 0.42, w * 0.42].map((px) => (
              <mesh key={px} position={[px, 3.45, d * 0.34]} castShadow>
                <cylinderGeometry args={[0.08, 0.1, 2.25, 12]} />
                <meshStandardMaterial map={walnut?.map} color="#8c4e24" roughness={0.4} />
              </mesh>
            ))}
            {/* Canopy & golden brass kalash finial */}
            <mesh position={[0, 4.72, 0]} castShadow>
              <boxGeometry args={[w * 1.04, 0.28, d * 1.04]} />
              <meshStandardMaterial map={walnut?.map} color="#6e3c1b" roughness={0.42} />
            </mesh>
            <mesh position={[0, 5.2, 0]} castShadow>
              <coneGeometry args={[w * 0.34, 0.78, 4]} />
              <meshStandardMaterial color="#d4af37" roughness={0.25} metalness={0.82} />
            </mesh>
          </group>
        )

      case "swing_jhula":
        return (
          <group>
            {/* Modern teak pergola A-frame */}
            {[-w * 0.45, w * 0.45].map((px) => (
              <mesh key={px} position={[px, h / 2, 0]} castShadow>
                <boxGeometry args={[0.24, h, d * 0.88]} />
                <meshStandardMaterial map={walnut?.map} color="#5c3a22" roughness={0.46} />
              </mesh>
            ))}
            <mesh position={[0, h - 0.15, 0]} castShadow>
              <boxGeometry args={[w, 0.28, 0.32]} />
              <meshStandardMaterial map={walnut?.map} color="#5c3a22" roughness={0.46} />
            </mesh>
            {/* Brass suspension chains */}
            {[-w * 0.32, w * 0.32].map((cx) => (
              <mesh key={cx} position={[cx, h * 0.62, 0]}>
                <cylinderGeometry args={[0.035, 0.035, h * 0.66, 8]} />
                <meshStandardMaterial color="#d4af37" roughness={0.25} metalness={0.88} />
              </mesh>
            ))}
            {/* Teak swing seat + plush bouclé cushion & bolsters */}
            <mesh position={[0, 1.85, 0]} castShadow>
              <boxGeometry args={[w * 0.74, 0.24, d * 0.72]} />
              <meshStandardMaterial map={oak?.map} color="#b88a5d" roughness={0.46} />
            </mesh>
            <mesh position={[0, 2.08, 0]} castShadow>
              <boxGeometry args={[w * 0.72, 0.24, d * 0.68]} />
              <meshStandardMaterial map={fabric?.map} color="#efeae2" roughness={0.9} />
            </mesh>
            <mesh position={[0, 2.72, -d * 0.28]} castShadow>
              <boxGeometry args={[w * 0.72, 1.15, 0.22]} />
              <meshStandardMaterial color="#c26b48" roughness={0.86} />
            </mesh>
          </group>
        )

      case "plant":
        return (
          <group>
            {/* Modern fluted matte-ceramic planter pot */}
            <mesh position={[0, 0.75, 0]} castShadow>
              <cylinderGeometry args={[0.62, 0.44, 1.5, 18]} />
              <meshStandardMaterial color="#e7e3dc" roughness={0.72} />
            </mesh>
            <mesh position={[0, 1.48, 0]}>
              <cylinderGeometry args={[0.56, 0.56, 0.08, 16]} />
              <meshStandardMaterial color="#4a3728" roughness={0.95} />
            </mesh>
            {/* Architectural fiddle-leaf / tropical foliage clusters */}
            <mesh position={[0, 2.25, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.09, 1.5, 8]} />
              <meshStandardMaterial color="#5c4033" roughness={0.9} />
            </mesh>
            <mesh position={[0, 3.05, 0]} castShadow>
              <sphereGeometry args={[0.92, 16, 14]} />
              <meshStandardMaterial color="#2f6f44" roughness={0.82} />
            </mesh>
            <mesh position={[0.45, 2.65, 0.35]} castShadow>
              <sphereGeometry args={[0.62, 14, 12]} />
              <meshStandardMaterial color="#3c8452" roughness={0.82} />
            </mesh>
            <mesh position={[-0.4, 2.75, -0.3]} castShadow>
              <sphereGeometry args={[0.58, 14, 12]} />
              <meshStandardMaterial color="#275c38" roughness={0.84} />
            </mesh>
          </group>
        )

      case "water_tank":
        return (
          <group>
            {/* Concrete support pad */}
            <mesh position={[0, 0.25, 0]} receiveShadow>
              <boxGeometry args={[w * 0.96, 0.5, d * 0.96]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.88} />
            </mesh>
            {/* Triple-layer insulated ribbed overhead water tank */}
            <mesh position={[0, 0.5 + (h - 0.5) * 0.48, 0]} castShadow>
              <cylinderGeometry args={[Math.min(w, d) * 0.44, Math.min(w, d) * 0.45, (h - 0.5) * 0.92, 24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.18} />
            </mesh>
            {/* Structural horizontal reinforcement ribs */}
            {[0.32, 0.56, 0.8].map((frac) => (
              <mesh key={frac} position={[0, 0.5 + (h - 0.5) * frac, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[Math.min(w, d) * 0.45, 0.08, 10, 28]} />
                <meshStandardMaterial color="#0f172a" roughness={0.5} />
              </mesh>
            ))}
            {/* Top manhole lid */}
            <mesh position={[0, h + 0.06, 0]}>
              <cylinderGeometry args={[0.65, 0.72, 0.22, 16]} />
              <meshStandardMaterial color="#334155" roughness={0.45} />
            </mesh>
          </group>
        )

      default:
        return (
          <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            <meshStandardMaterial color="#94a3b8" roughness={0.6} />
          </mesh>
        )
    }
  }

  const detailed = () => {
    switch (item.kind) {
      case "sofa_3":
        return <ArchitecturalAsset name="marina-sofa" scale={[w / 2.136, h / 0.948, d / 1.01]} />
      case "sofa_l": {
        const { back, side, seat, chaise } = sectionalLayout(item, furniture)
        const extension = d - seat
        return (
          <>
            <group rotation={[0, back > 0 ? Math.PI : 0, 0]} position={[0, 0, back * extension / 2]}>
              <Contact w={w} d={seat} />
              <ArchitecturalAsset name="marina-sofa" scale={[w / 2.136, h / 0.948, seat / 1.01]} />
            </group>
            <group position={[side * (w - chaise) / 2, 0, -back * seat / 2]}>
              <Contact w={chaise} d={extension} />
              <ArchitecturalAsset name="marina-chaise" scale={[chaise / 0.89, h / 0.948, extension / 0.892]} />
            </group>
          </>
        )
      }
      case "armchair":
        return <ArchitecturalAsset name="madras-chair" scale={[w / 0.914, h / 0.825, d / 0.918]} />
      case "coffee_table": {
        // Fit the decorative rug within the room even for rotated tables.
        const rw = w * 1.95
        const rd = d * 2.45
        const c = Math.abs(Math.cos(rotY))
        const s = Math.abs(Math.sin(rotY))
        const fit = room ? Math.min(
          1,
          (room.width_ft - 0.9 - 2 * Math.abs(item.x - room.x - room.width_ft / 2)) / (rw * c + rd * s),
          (room.length_ft - 0.9 - 2 * Math.abs(item.z - room.z - room.length_ft / 2)) / (rd * c + rw * s)
        ) : 0
        return (
          <>
            <ArchitecturalAsset name="adyar-coffee" scale={[w / 1.154, h / 0.42, d / 0.652]} />
            {fit > 0.65 && effectiveMountY === 0 && (
              <AssetGroup>
                <ArchitecturalAsset name="korai-rug" scale={[rw * fit / 2.44, feetPerMetre, rd * fit / 1.7]} />
              </AssetGroup>
            )}
          </>
        )
      }
      case "tv_unit": {
        // Seed plans also encode vertical consoles by swapping width and depth.
        const vertical = d > w
        const face = room && item.x < room.x + room.width_ft / 2 ? 1 : -1
        return (
          <group rotation={[0, vertical ? face * Math.PI / 2 : 0, 0]}>
            <ArchitecturalAsset name="teak-console"
              scale={[Math.max(w, d) / 1.82, Math.max(4.5, h) / 1.6, Math.min(w, d) / 0.43]} />
          </group>
        )
      }
      case "bookshelf":
        return <ArchitecturalAsset name="teak-shelf" scale={[w / 1.21, h / 2.07, d / 0.33]} />
      case "shoe_rack":
        return <ArchitecturalAsset name="entry-bench" scale={[w / 1.15, h / 0.528, d / 0.462]} />
      case "plant":
        return <ArchitecturalAsset name="ficus" scale={[w / 0.628, h / 1.45, d / 0.608]} />
      case "dining_4":
      case "dining_6": {
        const count = item.kind === "dining_6" ? 3 : 2
        const size = Math.min(feetPerMetre, w / count / 0.51)
        return (
          <>
            <ArchitecturalAsset name="cove-dining" scale={[w / 1.8, h / 0.762, d]} />
            {[-1, 1].flatMap((side) => Array.from({ length: count }, (_, i) => (
              <group key={`${side}-${i}`} rotation={[0, side === 1 ? Math.PI : 0, 0]}
                position={[w * ((i + 0.5) / count - 0.5), 0, side * (d / 2 + 0.45)]}>
                <ArchitecturalAsset name="cove-chair" scale={[size, h / 0.762, size]} />
              </group>
            )))}
          </>
        )
      }
      case "bed_king":
        return (
          <>
            <ArchitecturalAsset name="malabar-king" scale={[w / 2, h / 1.2, d / 2.085]} />
            {[-1, 1].map((side) => (
              <group key={side} position={[side * (w / 2 + 0.81), 0, -d * 0.34]} scale={feetPerMetre}>
                <ArchitecturalAsset name="malabar-nightstand" />
                <ArchitecturalAsset name="opal-lamp" position={[0, 0.526, 0]} />
              </group>
            ))}
          </>
        )
      case "wardrobe":
        if (d > w) {
          return (
            <group rotation={[0, -Math.PI / 2, 0]}>
              <ArchitecturalAsset name="malabar-wardrobe" scale={[d / 1.8, h / 2.3, w / 0.62]} />
            </group>
          )
        }
        return <ArchitecturalAsset name="malabar-wardrobe" scale={[w / 1.8, h / 2.3, d / 0.62]} />
      case "ceiling_fan":
        return <ArchitecturalAsset name="breeze-fan" scale={[w / 1.28, h / 0.38, d / 1.28]} />
      case "kitchen_counter":
        // Built-ins keep real metric heights so hobs, sinks and hoods align.
        return <ArchitecturalAsset name="sage-counter" scale={[w / 2.6, feetPerMetre, d / 0.65]} />
      case "kitchen_island":
        return <ArchitecturalAsset name="quartz-island" scale={[w / 1.88, feetPerMetre, d / 0.86]} />
      case "fridge":
        return <ArchitecturalAsset name="steel-fridge" scale={[w / 0.91, feetPerMetre, d / 0.72]} />
      case "washing_machine":
        return <ArchitecturalAsset name="linen-washer" scale={[w / 0.595, feetPerMetre, d / 0.62]} />
      case "kitchen_chimney":
        return <ArchitecturalAsset name="graphite-chimney" scale={[w / 0.8, feetPerMetre, d / 0.5]} />
      case "stove":
        return (
          <group position={[0, 2.9, 0]}>
            <ArchitecturalAsset name="brass-hob" scale={[w / 0.76, feetPerMetre, d / 0.46]} />
          </group>
        )
      case "sink":
        return (
          <group position={[0, 2.9, 0]}>
            <ArchitecturalAsset name="stone-basin" scale={[w / 0.72, feetPerMetre, d / 0.42]} />
          </group>
        )
      case "pooja_mandir":
        return <ArchitecturalAsset name="backlit-mandir" scale={[w / 1.2, h / 2.11, d / 0.84]} />
      case "toilet":
        return <ArchitecturalAsset name="floating-wc" scale={[w / 0.43, feetPerMetre, d / 0.70]} />
      case "washbasin":
        return <ArchitecturalAsset name="petal-vanity" scale={[w / 0.88, feetPerMetre, d / 0.53]} />
      case "shower":
        return <ArchitecturalAsset name="rain-shower" scale={[w / 0.96, feetPerMetre, d / 0.96]} />
      case "mirror_cabinet":
        return <ArchitecturalAsset name="halo-mirror" scale={[w / 0.76, feetPerMetre, d / 0.20]} />
      case "pedestal_basin":
        return <ArchitecturalAsset name="fluted-pedestal" scale={[w / 0.59, feetPerMetre, d / 0.50]} />
      case "bathtub":
        return <ArchitecturalAsset name="still-water-tub" scale={[w / 1.88, feetPerMetre, d / 1.0]} />
      default:
        return null
    }
  }
  const asset = detailed()
  return (
    <group position={[item.x, effectiveMountY, item.z]} rotation={[0, rotY, 0]}>
      {asset && effectiveMountY === 0 && !["sofa_l", "sink", "stove", "kitchen_chimney", "toilet", "mirror_cabinet"].includes(item.kind) && <Contact w={w} d={d} />}
      {asset ? <AssetGroup key={item.kind} fallback={body()}>{asset}</AssetGroup> : body()}
    </group>
  )
}
