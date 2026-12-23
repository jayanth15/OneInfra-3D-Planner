import type { ArchitecturalPlanDocument, Facing, Side } from "./plan-types"

export type PlanTemplateKey = "duplex_starter" | "minimal_plot"

function roadSideForFacing(facing: Facing): Side {
  if (facing === "N" || facing === "NE") return "N"
  if (facing === "S" || facing === "SW") return "S"
  if (facing === "W" || facing === "NW") return "W"
  return "E"
}

export function buildPlanFromTemplate(
  template: PlanTemplateKey,
  plotWidthFt: number,
  plotLengthFt: number,
  facing: Facing,
  roadWidthFt = 30
): ArchitecturalPlanDocument {
  const roadSide = roadSideForFacing(facing)
  const roadLengthFt = roadSide === "N" || roadSide === "S" ? plotWidthFt : plotLengthFt
  const sf = plotLengthFt >= 45 ? 4 : 3
  const sb = 2
  const ss = 2
  const bx = roadSide === "W" ? sf : ss
  const bz = roadSide === "N" ? sf : sb
  const bw = Math.max(12, plotWidthFt - (roadSide === "E" || roadSide === "W" ? sf + ss : ss * 2))
  const bl = Math.max(16, plotLengthFt - (roadSide === "N" || roadSide === "S" ? sf + sb : ss * 2))

  if (template === "minimal_plot") {
    return {
      schema_version: 2,
      unit: "ft",
      plot: {
        width_ft: plotWidthFt,
        length_ft: plotLengthFt,
        total_area_sqft: plotWidthFt * plotLengthFt,
        facing,
        road: { side: roadSide, width_ft: roadWidthFt, length_ft: roadLengthFt, label: `${roadWidthFt} ft ${roadSide} Road` },
        boundary_wall_height_ft: 4.5,
        setbacks_ft: { front: sf, back: sb, left: ss, right: ss },
      },
      floors: [
        {
          id: "ground",
          name: "Ground Floor",
          level_index: 0,
          default_wall_height_ft: 10,
          slab_thickness_ft: 0.5,
          built_up_area: {
            target_sqft: bw * bl,
            footprint: { x_ft: bx, z_ft: bz, width_ft: bw, length_ft: bl },
            spaces: [
              {
                id: "g_living",
                name: "Living Hall",
                type: "living",
                position: { x_ft: bx, z_ft: bz },
                size: { width_ft: bw, length_ft: bl },
                area_sqft: bw * bl,
                ceiling_height_ft: 10,
                floor_material: "marble",
                include_in_carpet: true,
                show_label: true,
                doors: [{ id: "dg_main", wall: roadSide, offset_ft: (roadSide === "N" || roadSide === "S" ? bw : bl) / 2, width_ft: 4, height_ft: 7, kind: "double_door", swing: "in" }],
                windows: [],
                furniture: [],
              },
            ],
            custom_walls: [],
            stairs: [],
            columns: [],
          },
        },
        {
          id: "first",
          name: "First Floor",
          level_index: 1,
          default_wall_height_ft: 10,
          slab_thickness_ft: 0.5,
          built_up_area: {
            target_sqft: bw * bl,
            footprint: { x_ft: bx, z_ft: bz, width_ft: bw, length_ft: bl },
            spaces: [],
            custom_walls: [],
            stairs: [],
            columns: [],
          },
        },
      ],
      notes: "Starter blank v2 JSON plot. Edit built_up_area.spaces in the JSON Studio.",
    }
  }

  const lw = Math.round(bw * 0.48 * 2) / 2
  const rw = bw - lw
  const r1 = Math.round(bl * 0.34 * 2) / 2
  const r2 = Math.round(bl * 0.34 * 2) / 2
  const r3 = bl - r1 - r2
  const stairW = Math.min(8, Math.max(5.5, Math.round(lw * 0.65 * 2) / 2))

  return {
    schema_version: 2,
    unit: "ft",
    plot: {
      width_ft: plotWidthFt,
      length_ft: plotLengthFt,
      total_area_sqft: plotWidthFt * plotLengthFt,
      facing,
      road: { side: roadSide, width_ft: roadWidthFt, length_ft: roadLengthFt, label: `${roadWidthFt} ft ${roadSide} Road` },
      boundary_wall_height_ft: 4.5,
      setbacks_ft: { front: sf, back: sb, left: ss, right: ss },
    },
    floors: [
      {
        id: "ground",
        name: "Ground Floor",
        level_index: 0,
        default_wall_height_ft: 10,
        slab_thickness_ft: 0.5,
        built_up_area: {
          footprint: { x_ft: bx, z_ft: bz, width_ft: bw, length_ft: bl },
          spaces: [
            { id: "g_stair", name: "Staircase", type: "staircase", position: { x_ft: bx, z_ft: bz }, size: { width_ft: stairW, length_ft: r1 }, area_sqft: stairW * r1, ceiling_height_ft: 10, floor_material: "granite", include_in_carpet: false, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "g_pooja", name: "Pooja Room", type: "pooja", position: { x_ft: bx + stairW, z_ft: bz }, size: { width_ft: lw - stairW, length_ft: r1 }, area_sqft: (lw - stairW) * r1, ceiling_height_ft: 10, floor_material: "marble", include_in_carpet: true, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "g_park", name: "Car Parking", type: "parking", position: { x_ft: bx + lw, z_ft: bz }, size: { width_ft: rw, length_ft: r1 }, area_sqft: rw * r1, ceiling_height_ft: 10, floor_material: "concrete", include_in_carpet: false, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "g_dining", name: "Dining Hall", type: "dining", position: { x_ft: bx, z_ft: bz + r1 }, size: { width_ft: lw, length_ft: r2 }, area_sqft: lw * r2, ceiling_height_ft: 10, floor_material: "vitrified", include_in_carpet: true, show_label: true, doors: [], windows: [{ id: "wg_d", wall: "W", offset_ft: r2 / 2, width_ft: 4, height_ft: 4.5, sill_height_ft: 3, kind: "window" }], furniture: [] },
            { id: "g_living", name: "Living Hall", type: "living", position: { x_ft: bx + lw, z_ft: bz + r1 }, size: { width_ft: rw, length_ft: r2 }, area_sqft: rw * r2, ceiling_height_ft: 10, floor_material: "marble", include_in_carpet: true, show_label: true, doors: [{ id: "dg_main", wall: "N", offset_ft: rw / 2, width_ft: 4, height_ft: 7, kind: "double_door", swing: "in" }], windows: [{ id: "wg_l", wall: "E", offset_ft: r2 / 2, width_ft: 5, height_ft: 4.5, sill_height_ft: 3, kind: "window" }], furniture: [] },
            { id: "g_bed1", name: "Parents Bedroom", type: "bedroom", position: { x_ft: bx, z_ft: bz + r1 + r2 }, size: { width_ft: lw, length_ft: r3 }, area_sqft: lw * r3, ceiling_height_ft: 10, floor_material: "wood", include_in_carpet: true, show_label: true, doors: [{ id: "dg_b1", wall: "N", offset_ft: lw / 2, width_ft: 3, height_ft: 7, kind: "door", swing: "in" }], windows: [{ id: "wg_b1", wall: "S", offset_ft: lw / 2, width_ft: 4, height_ft: 4.5, sill_height_ft: 3, kind: "window" }], furniture: [] },
            { id: "g_kitchen", name: "Modular Kitchen", type: "kitchen", position: { x_ft: bx + lw, z_ft: bz + r1 + r2 }, size: { width_ft: rw, length_ft: r3 }, area_sqft: rw * r3, ceiling_height_ft: 10, floor_material: "granite", include_in_carpet: true, show_label: true, doors: [], windows: [{ id: "wg_k", wall: "S", offset_ft: rw / 2, width_ft: 4, height_ft: 3.5, sill_height_ft: 3.5, kind: "window" }], furniture: [] },
          ],
          custom_walls: [],
          stairs: [{ id: "st_g", position: { x_ft: bx + 0.5, z_ft: bz + 0.5 }, size: { width_ft: Math.max(3.5, stairW - 1), length_ft: Math.max(5, r1 - 1) }, direction: "S", style: "u_turn", steps: 17 }],
          columns: [],
        },
      },
      {
        id: "first",
        name: "First Floor",
        level_index: 1,
        default_wall_height_ft: 10,
        slab_thickness_ft: 0.5,
        built_up_area: {
          footprint: { x_ft: bx, z_ft: bz, width_ft: bw, length_ft: bl },
          spaces: [
            { id: "f_stair", name: "Stair Landing", type: "staircase", position: { x_ft: bx, z_ft: bz }, size: { width_ft: stairW, length_ft: r1 }, area_sqft: stairW * r1, ceiling_height_ft: 10, floor_material: "granite", include_in_carpet: false, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "f_pass", name: "Passage", type: "passage", position: { x_ft: bx + stairW, z_ft: bz }, size: { width_ft: lw - stairW, length_ft: r1 }, area_sqft: (lw - stairW) * r1, ceiling_height_ft: 10, floor_material: "vitrified", include_in_carpet: true, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "f_balc", name: "Front Balcony", type: "balcony", position: { x_ft: bx + lw, z_ft: bz }, size: { width_ft: rw, length_ft: r1 }, area_sqft: rw * r1, ceiling_height_ft: 3.5, floor_material: "terrazzo", include_in_carpet: false, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "f_lounge", name: "Family Lounge", type: "living", position: { x_ft: bx, z_ft: bz + r1 }, size: { width_ft: lw, length_ft: r2 }, area_sqft: lw * r2, ceiling_height_ft: 10, floor_material: "marble", include_in_carpet: true, show_label: true, doors: [], windows: [], furniture: [] },
            { id: "f_kids", name: "Kids Bedroom", type: "bedroom", position: { x_ft: bx + lw, z_ft: bz + r1 }, size: { width_ft: rw, length_ft: r2 }, area_sqft: rw * r2, ceiling_height_ft: 10, floor_material: "wood", include_in_carpet: true, show_label: true, doors: [{ id: "df_k", wall: "N", offset_ft: rw / 2, width_ft: 4.5, height_ft: 7, kind: "sliding_door", swing: "in" }], windows: [], furniture: [] },
            { id: "f_master", name: "Master Bedroom", type: "bedroom", position: { x_ft: bx, z_ft: bz + r1 + r2 }, size: { width_ft: lw, length_ft: r3 }, area_sqft: lw * r3, ceiling_height_ft: 10, floor_material: "wood", include_in_carpet: true, show_label: true, doors: [{ id: "df_m", wall: "N", offset_ft: lw / 2, width_ft: 3, height_ft: 7, kind: "door", swing: "in" }], windows: [], furniture: [] },
            { id: "f_mbath", name: "Master Bath", type: "bathroom", position: { x_ft: bx + lw, z_ft: bz + r1 + r2 }, size: { width_ft: rw, length_ft: r3 }, area_sqft: rw * r3, ceiling_height_ft: 10, floor_material: "ceramic", include_in_carpet: true, show_label: true, doors: [{ id: "df_mb", wall: "W", offset_ft: r3 / 2, width_ft: 2.5, height_ft: 7, kind: "door", swing: "in" }], windows: [{ id: "wf_mb", wall: "S", offset_ft: rw / 2, width_ft: 2.5, height_ft: 1.5, sill_height_ft: 6, kind: "ventilator" }], furniture: [] },
          ],
          custom_walls: [],
          stairs: [{ id: "st_f", position: { x_ft: bx + 0.5, z_ft: bz + 0.5 }, size: { width_ft: Math.max(3.5, stairW - 1), length_ft: Math.max(5, r1 - 1) }, direction: "S", style: "u_turn", steps: 17 }],
          columns: [],
        },
      },
    ],
    notes: `${plotWidthFt}' × ${plotLengthFt}' ${facing}-facing starter 2-floor v2 JSON layout.`,
  }
}
