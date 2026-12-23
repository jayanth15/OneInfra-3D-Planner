import type { AreaUnit, Facing, FloorSpec } from "./plan-types"

const SQFT_PER_SQYD = 9
const SQFT_PER_SQM = 10.7639

export const FACING_LABELS: Record<Facing, string> = {
  N: "North",
  NE: "North-East",
  E: "East",
  SE: "South-East",
  S: "South",
  SW: "South-West",
  W: "West",
  NW: "North-West",
}

export function formatFeetInches(feet: number, compact = false): string {
  const negative = feet < 0
  const abs = Math.abs(feet)
  const totalInches = Math.round(abs * 12)
  const ft = Math.floor(totalInches / 12)
  const inches = totalInches % 12
  const prefix = negative ? "-" : ""
  if (ft === 0) return `${prefix}${inches}"`
  if (inches === 0) return compact ? `${prefix}${ft}'` : `${prefix}${ft}' 0"`
  return `${prefix}${ft}' ${inches}"`
}

export function formatDimensions(widthFt: number, lengthFt: number): string {
  return `${formatFeetInches(widthFt, true)} × ${formatFeetInches(lengthFt, true)}`
}

export function convertArea(sqft: number, unit: AreaUnit): number {
  if (unit === "sqyd") return sqft / SQFT_PER_SQYD
  if (unit === "sqm") return sqft / SQFT_PER_SQM
  return sqft
}

export function areaUnitLabel(unit: AreaUnit): string {
  if (unit === "sqyd") return "sq.yd"
  if (unit === "sqm") return "sq.m"
  return "sq.ft"
}

export function formatArea(sqft: number, unit: AreaUnit = "sqft", decimals?: number): string {
  const value = convertArea(sqft, unit)
  const frac = decimals ?? (unit === "sqft" ? 0 : 1)
  return `${value.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: frac,
  })} ${areaUnitLabel(unit)}`
}

export function getFloorElevationFt(floors: FloorSpec[], targetIndex: number): number {
  let elev = 0
  for (let i = 0; i < targetIndex; i++) {
    const f = floors[i]
    if (!f) continue
    elev += f.default_wall_height_ft + f.slab_thickness_ft
  }
  return elev
}

export function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`
}
