import { makeId } from "./measurements"
import { computePlanAreasClient } from "./plan-compiler"
import { getWallLength, roundHalf, roundQuarter, roundTenth } from "./plan-mutations"
import type { ArchitecturalPlanDocument, ValidationIssue } from "./plan-types"

export interface QuickFixAction {
  label: string
  apply: (plan: ArchitecturalPlanDocument) => ArchitecturalPlanDocument
}

function parseIndices(jsonPath: string) {
  const floorMatch = jsonPath.match(/^floors\[(\d+)\]/)
  const spaceMatch = jsonPath.match(/\.spaces\[(\d+)\]/)
  const doorMatch = jsonPath.match(/\.doors\[(\d+)\]/)
  const windowMatch = jsonPath.match(/\.windows\[(\d+)\]/)
  const furnMatch = jsonPath.match(/\.furniture\[(\d+)\]/)
  const wallMatch = jsonPath.match(/\.custom_walls\[(\d+)\]/)
  return {
    floorIdx: floorMatch ? Number(floorMatch[1]) : -1,
    spaceIdx: spaceMatch ? Number(spaceMatch[1]) : -1,
    doorIdx: doorMatch ? Number(doorMatch[1]) : -1,
    windowIdx: windowMatch ? Number(windowMatch[1]) : -1,
    furnIdx: furnMatch ? Number(furnMatch[1]) : -1,
    wallIdx: wallMatch ? Number(wallMatch[1]) : -1,
  }
}

export function getQuickFixesForIssue(
  plan: ArchitecturalPlanDocument,
  issue: ValidationIssue
): QuickFixAction[] {
  const { floorIdx, spaceIdx, doorIdx, windowIdx, furnIdx, wallIdx } = parseIndices(issue.json_path)
  const resolvedFloorIdx =
    floorIdx >= 0
      ? floorIdx
      : issue.floor_id
        ? plan.floors.findIndex((f) => f.id === issue.floor_id)
        : -1
  const floor = resolvedFloorIdx >= 0 ? plan.floors[resolvedFloorIdx] : undefined
  const resolvedSpaceIdx =
    spaceIdx >= 0
      ? spaceIdx
      : floor && issue.space_id
        ? floor.built_up_area.spaces.findIndex((s) => s.id === issue.space_id)
        : -1
  const space = floor && resolvedSpaceIdx >= 0 ? floor.built_up_area.spaces[resolvedSpaceIdx] : undefined

  const mapFloor = (
    doc: ArchitecturalPlanDocument,
    idx: number,
    fn: (f: ArchitecturalPlanDocument["floors"][number]) => ArchitecturalPlanDocument["floors"][number]
  ): ArchitecturalPlanDocument => ({
    ...doc,
    floors: doc.floors.map((f, i) => (i === idx ? fn(f) : f)),
  })

  const mapSpace = (
    doc: ArchitecturalPlanDocument,
    fIdx: number,
    sIdx: number,
    fn: (
      s: ArchitecturalPlanDocument["floors"][number]["built_up_area"]["spaces"][number]
    ) => ArchitecturalPlanDocument["floors"][number]["built_up_area"]["spaces"][number]
  ): ArchitecturalPlanDocument =>
    mapFloor(doc, fIdx, (f) => ({
      ...f,
      built_up_area: {
        ...f.built_up_area,
        spaces: f.built_up_area.spaces.map((s, i) => (i === sIdx ? fn(s) : s)),
      },
    }))

  switch (issue.code) {
    case "PLOT_AREA_MISMATCH": {
      const computed = roundTenth(plan.plot.width_ft * plan.plot.length_ft)
      return [
        {
          label: `Sync to ${computed.toLocaleString("en-IN")} sq.ft`,
          apply: (doc) => ({
            ...doc,
            plot: { ...doc.plot, total_area_sqft: roundTenth(doc.plot.width_ft * doc.plot.length_ft) },
          }),
        },
      ]
    }

    case "ROAD_LENGTH_INVALID":
    case "ROAD_PARTIAL_FRONTAGE": {
      const frontage =
        plan.plot.road.side === "N" || plan.plot.road.side === "S"
          ? plan.plot.width_ft
          : plan.plot.length_ft
      return [
        {
          label: `Match frontage (${frontage}')`,
          apply: (doc) => {
            const f =
              doc.plot.road.side === "N" || doc.plot.road.side === "S"
                ? doc.plot.width_ft
                : doc.plot.length_ft
            return { ...doc, plot: { ...doc.plot, road: { ...doc.plot.road, length_ft: f } } }
          },
        },
      ]
    }

    case "FLOOR_HEIGHT_TOO_LOW": {
      if (!floor) return []
      return [
        {
          label: "Set height to 10'",
          apply: (doc) =>
            mapFloor(doc, resolvedFloorIdx, (f) => ({ ...f, default_wall_height_ft: 10 })),
        },
      ]
    }

    case "BUILTUP_TARGET_DRIFT": {
      if (!floor) return []
      const areas = computePlanAreasClient(plan)
      const computed = Math.round(areas.floors[resolvedFloorIdx]?.built_up_sqft ?? 0)
      return [
        {
          label: `Sync target to ${computed} sq.ft`,
          apply: (doc) => {
            const a = computePlanAreasClient(doc)
            const val = Math.round(a.floors[resolvedFloorIdx]?.built_up_sqft ?? 0)
            return mapFloor(doc, resolvedFloorIdx, (f) => ({
              ...f,
              built_up_area: { ...f.built_up_area, target_sqft: val },
            }))
          },
        },
      ]
    }

    case "SPACE_AREA_MISMATCH": {
      if (!floor || !space) return []
      const calc = roundTenth(space.size.width_ft * space.size.length_ft)
      return [
        {
          label: `Sync to ${calc} sq.ft`,
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
              ...s,
              area_sqft: roundTenth(s.size.width_ft * s.size.length_ft),
            })),
        },
      ]
    }

    case "SPACE_OUT_OF_FOOTPRINT": {
      if (!floor || !space) return []
      return [
        {
          label: "Expand footprint",
          apply: (doc) =>
            mapFloor(doc, resolvedFloorIdx, (f) => {
              const s = f.built_up_area.spaces[resolvedSpaceIdx]
              if (!s) return f
              const fp = f.built_up_area.footprint
              const minX = Math.max(0, Math.min(fp.x_ft, s.position.x_ft))
              const minZ = Math.max(0, Math.min(fp.z_ft, s.position.z_ft))
              const maxX = Math.min(doc.plot.width_ft, Math.max(fp.x_ft + fp.width_ft, s.position.x_ft + s.size.width_ft))
              const maxZ = Math.min(doc.plot.length_ft, Math.max(fp.z_ft + fp.length_ft, s.position.z_ft + s.size.length_ft))
              return {
                ...f,
                built_up_area: {
                  ...f.built_up_area,
                  footprint: {
                    x_ft: roundHalf(minX),
                    z_ft: roundHalf(minZ),
                    width_ft: Math.max(1, roundHalf(maxX - minX)),
                    length_ft: Math.max(1, roundHalf(maxZ - minZ)),
                  },
                },
              }
            }),
        },
        {
          label: "Move inside footprint",
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => {
              const fp = doc.floors[resolvedFloorIdx].built_up_area.footprint
              const w = Math.min(s.size.width_ft, fp.width_ft)
              const l = Math.min(s.size.length_ft, fp.length_ft)
              const x = Math.max(fp.x_ft, Math.min(fp.x_ft + fp.width_ft - w, s.position.x_ft))
              const z = Math.max(fp.z_ft, Math.min(fp.z_ft + fp.length_ft - l, s.position.z_ft))
              return {
                ...s,
                position: { x_ft: roundHalf(x), z_ft: roundHalf(z) },
                size: { width_ft: roundHalf(w), length_ft: roundHalf(l) },
                area_sqft: s.area_sqft != null ? roundTenth(roundHalf(w) * roundHalf(l)) : s.area_sqft,
              }
            }),
        },
      ]
    }

    case "SPACE_OUT_OF_PLOT": {
      if (!floor || !space) return []
      return [
        {
          label: "Clamp inside plot",
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => {
              const w = Math.min(s.size.width_ft, doc.plot.width_ft)
              const l = Math.min(s.size.length_ft, doc.plot.length_ft)
              const x = Math.max(0, Math.min(doc.plot.width_ft - w, s.position.x_ft))
              const z = Math.max(0, Math.min(doc.plot.length_ft - l, s.position.z_ft))
              return {
                ...s,
                position: { x_ft: roundHalf(x), z_ft: roundHalf(z) },
                size: { width_ft: roundHalf(w), length_ft: roundHalf(l) },
                area_sqft: s.area_sqft != null ? roundTenth(roundHalf(w) * roundHalf(l)) : s.area_sqft,
              }
            }),
        },
      ]
    }

    case "HEIGHT_SLAB_COLLISION": {
      if (floor && wallIdx >= 0) {
        return [
          {
            label: `Match floor height (${floor.default_wall_height_ft}')`,
            apply: (doc) =>
              mapFloor(doc, resolvedFloorIdx, (f) => ({
                ...f,
                built_up_area: {
                  ...f.built_up_area,
                  custom_walls: f.built_up_area.custom_walls.map((cw, i) =>
                    i === wallIdx ? { ...cw, height_ft: f.default_wall_height_ft } : cw
                  ),
                },
              })),
          },
        ]
      }
      if (!floor || !space) return []
      const fixes: QuickFixAction[] = [
        {
          label: `Match floor height (${floor.default_wall_height_ft}')`,
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
              ...s,
              ceiling_height_ft: doc.floors[resolvedFloorIdx].default_wall_height_ft,
              double_height: false,
            })),
        },
      ]
      if (resolvedFloorIdx + 1 < plan.floors.length) {
        fixes.push({
          label: "Make double-height + cutout above",
          apply: (doc) => {
            const nextDoc = mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
              ...s,
              double_height: true,
            }))
            const targetSp = nextDoc.floors[resolvedFloorIdx]?.built_up_area.spaces[resolvedSpaceIdx]
            if (!targetSp) return nextDoc
            return mapFloor(nextDoc, resolvedFloorIdx + 1, (upper) => {
              // Remove any non-cutout rooms overlapping the void and insert a matching cutout
              const remaining = upper.built_up_area.spaces.filter((u) => {
                const ox =
                  Math.min(u.position.x_ft + u.size.width_ft, targetSp.position.x_ft + targetSp.size.width_ft) -
                  Math.max(u.position.x_ft, targetSp.position.x_ft)
                const oz =
                  Math.min(u.position.z_ft + u.size.length_ft, targetSp.position.z_ft + targetSp.size.length_ft) -
                  Math.max(u.position.z_ft, targetSp.position.z_ft)
                return !(ox > 0.05 && oz > 0.05)
              })
              return {
                ...upper,
                built_up_area: {
                  ...upper.built_up_area,
                  spaces: [
                    ...remaining,
                    {
                      id: makeId("cutout"),
                      name: `${targetSp.name} Void`,
                      type: "cutout",
                      position: { ...targetSp.position },
                      size: { ...targetSp.size },
                      area_sqft: roundTenth(targetSp.size.width_ft * targetSp.size.length_ft),
                      ceiling_height_ft: upper.default_wall_height_ft,
                      floor_material: "concrete",
                      include_in_carpet: false,
                      show_label: true,
                      doors: [],
                      windows: [],
                      furniture: [],
                    },
                  ],
                },
              }
            })
          },
        })
      }
      return fixes
    }

    case "ROOM_HEIGHT_TOO_LOW": {
      if (!floor || !space) return []
      return [
        {
          label: `Reset to ${floor.default_wall_height_ft}'`,
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
              ...s,
              ceiling_height_ft: doc.floors[resolvedFloorIdx].default_wall_height_ft,
            })),
        },
      ]
    }

    case "OPENING_OUT_OF_WALL": {
      if (!floor || !space) return []
      if (doorIdx >= 0) {
        return [
          {
            label: "Center door on wall",
            apply: (doc) =>
              mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
                ...s,
                doors: s.doors.map((d, i) => {
                  if (i !== doorIdx) return d
                  const wallLen = getWallLength(s.size, d.wall)
                  const width = Math.min(d.width_ft, Math.max(1, wallLen - 0.5))
                  return { ...d, width_ft: roundQuarter(width), offset_ft: roundQuarter(wallLen / 2) }
                }),
              })),
          },
        ]
      }
      if (windowIdx >= 0) {
        return [
          {
            label: "Center window on wall",
            apply: (doc) =>
              mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
                ...s,
                windows: s.windows.map((w, i) => {
                  if (i !== windowIdx) return w
                  const wallLen = getWallLength(s.size, w.wall)
                  const width = Math.min(w.width_ft, Math.max(1, wallLen - 0.5))
                  return { ...w, width_ft: roundQuarter(width), offset_ft: roundQuarter(wallLen / 2) }
                }),
              })),
          },
        ]
      }
      return []
    }

    case "OPENING_EXCEEDS_WALL_HEIGHT": {
      if (!floor || !space) return []
      const wallH =
        space.ceiling_height_ft ??
        (space.type === "balcony" || space.type === "terrace" ? 3.5 : floor.default_wall_height_ft)
      if (doorIdx >= 0) {
        return [
          {
            label: `Fit height <= ${wallH}'`,
            apply: (doc) =>
              mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
                ...s,
                doors: s.doors.map((d, i) =>
                  i === doorIdx ? { ...d, height_ft: Math.max(2, roundQuarter(Math.min(d.height_ft, wallH - 0.25))) } : d
                ),
              })),
          },
        ]
      }
      if (windowIdx >= 0) {
        return [
          {
            label: `Fit within ${wallH}' wall`,
            apply: (doc) =>
              mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
                ...s,
                windows: s.windows.map((w, i) => {
                  if (i !== windowIdx) return w
                  const sill = Math.min(w.sill_height_ft, Math.max(0, wallH - 1.5))
                  const h = Math.max(0.75, Math.min(w.height_ft, wallH - sill - 0.25))
                  return { ...w, sill_height_ft: roundQuarter(sill), height_ft: roundQuarter(h) }
                }),
              })),
          },
        ]
      }
      return []
    }

    case "DOOR_ON_PARAPET": {
      if (!floor || !space || doorIdx < 0) return []
      return [
        {
          label: "Remove door",
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
              ...s,
              doors: s.doors.filter((_, i) => i !== doorIdx),
            })),
        },
      ]
    }

    case "STAIR_MISALIGNED": {
      if (!floor || resolvedFloorIdx <= 0) return []
      const lower = plan.floors[resolvedFloorIdx - 1]
      if (!lower || lower.built_up_area.stairs.length === 0) return []
      return [
        {
          label: `Align with ${lower.name}`,
          apply: (doc) => {
            const lowerStairs = doc.floors[resolvedFloorIdx - 1]?.built_up_area.stairs ?? []
            return mapFloor(doc, resolvedFloorIdx, (f) => ({
              ...f,
              built_up_area: {
                ...f.built_up_area,
                stairs: lowerStairs.map((st) => ({
                  ...st,
                  id: makeId("st"),
                  position: { ...st.position },
                  size: { ...st.size },
                })),
              },
            }))
          },
        },
      ]
    }

    case "FURNITURE_OUT_OF_SPACE": {
      if (!floor || !space || furnIdx < 0) return []
      return [
        {
          label: "Center inside room",
          apply: (doc) =>
            mapSpace(doc, resolvedFloorIdx, resolvedSpaceIdx, (s) => ({
              ...s,
              furniture: s.furniture.map((fn, i) =>
                i === furnIdx
                  ? {
                      ...fn,
                      x_ft: roundQuarter(s.size.width_ft / 2),
                      z_ft: roundQuarter(s.size.length_ft / 2),
                    }
                  : fn
              ),
            })),
        },
      ]
    }

    default:
      return []
  }
}

export function autoFixAllIssues(
  plan: ArchitecturalPlanDocument,
  issues: ValidationIssue[]
): { plan: ArchitecturalPlanDocument; fixedCount: number } {
  let current = plan
  let fixedCount = 0
  // Apply errors first, then warnings; skip destructive fixes like DOOR_ON_PARAPET removal unless explicitly clicked
  const ordered = [...issues].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1
  )
  for (const issue of ordered) {
    if (issue.code === "DOOR_ON_PARAPET") continue
    const fixes = getQuickFixesForIssue(current, issue)
    if (fixes.length > 0) {
      current = fixes[0].apply(current)
      fixedCount += 1
    }
  }
  return { plan: current, fixedCount }
}
