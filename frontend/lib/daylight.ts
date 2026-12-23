import type { FloorSpec } from "./plan-types"
import maps from "./daylight-index.json"

const ignored = new Set(["name", "id", "furniture", "label", "color", "show_label"])

// Same normalized geometric key as assets/architecture/daylight.py.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === "object") {
    const fields = value as Record<string, unknown>
    return Object.fromEntries(Object.keys(fields).sort()
      .filter(k => !ignored.has(k) && fields[k] != null && fields[k] !== false)
      .map(k => [k, canonical(fields[k])]))
  }
  return typeof value === "number" ? Math.round(value * 10000) : value
}

export function daylightKey(floor: FloorSpec) {
  let a = 17
  let b = 23
  for (const char of JSON.stringify(canonical(floor))) {
    a = (Math.imul(a, 31) + char.charCodeAt(0)) >>> 0
    b = (Math.imul(b, 131) + char.charCodeAt(0)) >>> 0
  }
  return [a, b].map(n => n.toString(16).padStart(8, "0")).join("")
}

export function daylightUrl(key: string, room: number) {
  const filename = `${key}-${room}`
  return maps.includes(filename) ? `/daylight/${filename}.png` : undefined
}
