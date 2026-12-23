export interface JsonLineRange {
  startLine: number
  endLine: number
}

export interface JsonSpaceRange {
  floorIndex: number
  floorId?: string
  spaceIndex: number
  spaceId?: string
  spaceName?: string
  startLine: number
  endLine: number
}

export interface JsonOutlineItem {
  label: string
  sublabel?: string
  path: string
  line: number
  indent: number
  floorId?: string
  spaceId?: string
}

export interface JsonSourceMap {
  paths: Map<string, JsonLineRange>
  spaces: JsonSpaceRange[]
  outline: JsonOutlineItem[]
}

/**
 * Lightweight recursive-descent JSON parser that maps every JSON path (including array indices
 * like `floors[1].built_up_area.spaces[4].ceiling_height_ft`) to its exact 1-based line range.
 */
export function buildJsonSourceMap(text: string): JsonSourceMap {
  const paths = new Map<string, JsonLineRange>()
  const spaces: JsonSpaceRange[] = []
  const outline: JsonOutlineItem[] = []

  const len = text.length
  let pos = 0
  let line = 1

  const skipWs = () => {
    while (pos < len) {
      const ch = text.charCodeAt(pos)
      if (ch === 10) {
        line++
        pos++
      } else if (ch === 32 || ch === 9 || ch === 13) {
        pos++
      } else {
        break
      }
    }
  }

  const readString = (): string | null => {
    if (text[pos] !== '"') return null
    pos++ // opening quote
    let result = ""
    while (pos < len) {
      const ch = text[pos]
      if (ch === "\\") {
        pos++
        if (pos < len) {
          const esc = text[pos]
          if (esc === "n") result += "\n"
          else if (esc === "t") result += "\t"
          else if (esc === "r") result += "\r"
          else result += esc
          pos++
        }
      } else if (ch === '"') {
        pos++
        return result
      } else {
        if (ch === "\n") line++
        result += ch
        pos++
      }
    }
    return null
  }

  const readPrimitive = (): unknown => {
    const start = pos
    while (pos < len) {
      const ch = text[pos]
      if (ch === "," || ch === "}" || ch === "]" || ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
        break
      }
      pos++
    }
    const raw = text.slice(start, pos)
    if (raw === "true") return true
    if (raw === "false") return false
    if (raw === "null") return null
    const num = Number(raw)
    return Number.isNaN(num) ? raw : num
  }

  const parseValue = (path: string): unknown => {
    skipWs()
    if (pos >= len) return undefined
    const startLine = line
    const ch = text[pos]

    if (ch === "{") {
      pos++
      const obj: Record<string, unknown> = {}
      skipWs()
      if (pos < len && text[pos] === "}") {
        pos++
        paths.set(path, { startLine, endLine: line })
        return obj
      }
      while (pos < len) {
        skipWs()
        const keyLine = line
        const key = readString()
        if (key === null) break
        skipWs()
        if (text[pos] !== ":") break
        pos++
        const childPath = path ? `${path}.${key}` : key
        const val = parseValue(childPath)
        obj[key] = val
        // Ensure key line is recorded as the start of the property path
        const existing = paths.get(childPath)
        paths.set(childPath, {
          startLine: keyLine,
          endLine: existing?.endLine ?? line,
        })
        skipWs()
        if (text[pos] === ",") {
          pos++
        } else if (text[pos] === "}") {
          pos++
          break
        } else {
          break
        }
      }
      const endLine = line
      if (path) paths.set(path, { startLine, endLine })
      return obj
    }

    if (ch === "[") {
      pos++
      const arr: unknown[] = []
      skipWs()
      if (pos < len && text[pos] === "]") {
        pos++
        paths.set(path, { startLine, endLine: line })
        return arr
      }
      let idx = 0
      while (pos < len) {
        const itemPath = `${path}[${idx}]`
        const itemStart = line
        const val = parseValue(itemPath)
        arr.push(val)
        const existing = paths.get(itemPath)
        paths.set(itemPath, {
          startLine: existing?.startLine ?? itemStart,
          endLine: existing?.endLine ?? line,
        })
        idx++
        skipWs()
        if (text[pos] === ",") {
          pos++
        } else if (text[pos] === "]") {
          pos++
          break
        } else {
          break
        }
      }
      const endLine = line
      if (path) paths.set(path, { startLine, endLine })
      return arr
    }

    if (ch === '"') {
      const str = readString()
      if (path) paths.set(path, { startLine, endLine: line })
      return str
    }

    const prim = readPrimitive()
    if (path) paths.set(path, { startLine, endLine: line })
    return prim
  }

  try {
    const root = parseValue("") as {
      plot?: { width_ft?: number; length_ft?: number }
      floors?: Array<{
        id?: string
        name?: string
        built_up_area?: {
          spaces?: Array<{ id?: string; name?: string; type?: string }>
        }
      }>
    }

    const plotRange = paths.get("plot")
    if (plotRange) {
      outline.push({
        label: "Plot & Road",
        sublabel:
          root?.plot?.width_ft && root?.plot?.length_ft
            ? `${root.plot.width_ft}' × ${root.plot.length_ft}'`
            : undefined,
        path: "plot",
        line: plotRange.startLine,
        indent: 0,
      })
    }

    if (Array.isArray(root?.floors)) {
      root.floors.forEach((floor, fIdx) => {
        const fPath = `floors[${fIdx}]`
        const fRange = paths.get(fPath)
        if (fRange) {
          outline.push({
            label: floor?.name || `Floor ${fIdx}`,
            sublabel: `${floor?.built_up_area?.spaces?.length ?? 0} spaces`,
            path: fPath,
            line: fRange.startLine,
            indent: 0,
            floorId: floor?.id,
          })
        }
        const floorSpaces = floor?.built_up_area?.spaces
        if (Array.isArray(floorSpaces)) {
          floorSpaces.forEach((sp, sIdx) => {
            const sPath = `floors[${fIdx}].built_up_area.spaces[${sIdx}]`
            const sRange = paths.get(sPath)
            if (sRange) {
              spaces.push({
                floorIndex: fIdx,
                floorId: floor?.id,
                spaceIndex: sIdx,
                spaceId: sp?.id,
                spaceName: sp?.name,
                startLine: sRange.startLine,
                endLine: sRange.endLine,
              })
              outline.push({
                label: sp?.name || sp?.id || `Space ${sIdx + 1}`,
                sublabel: sp?.type,
                path: sPath,
                line: sRange.startLine,
                indent: 1,
                floorId: floor?.id,
                spaceId: sp?.id,
              })
            }
          })
        }
      })
    }
  } catch {
    // Gracefully return partial map if JSON is mid-edit
  }

  return { paths, spaces, outline }
}

/**
 * Resolves a JSON path to its exact start line, gracefully walking up parent segments
 * if the leaf property is missing (e.g., omitted optional field).
 */
export function resolveLineForPath(map: JsonSourceMap, jsonPath: string): number {
  if (!jsonPath) return 1
  const exact = map.paths.get(jsonPath)
  if (exact) return exact.startLine

  // Walk up parent path until a match is found
  let curr = jsonPath
  while (curr.length > 0) {
    const trimmed = curr.replace(/(\.[^.\[]+|\[\d+\])$/, "")
    if (trimmed === curr) break
    curr = trimmed
    const hit = map.paths.get(curr)
    if (hit) return hit.startLine
  }
  return 1
}

export function findSpaceRangeById(map: JsonSourceMap, spaceId: string): JsonSpaceRange | null {
  return map.spaces.find((s) => s.spaceId === spaceId) ?? null
}

export function findSpaceAtLine(map: JsonSourceMap, lineNumber: number): JsonSpaceRange | null {
  return (
    map.spaces.find((s) => lineNumber >= s.startLine && lineNumber <= s.endLine) ?? null
  )
}
