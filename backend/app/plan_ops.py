from __future__ import annotations

import math
import uuid
from typing import Literal

from .schemas import (
    ArchitecturalPlanDocument,
    BuiltUpAreaSpec,
    ColumnSpec,
    CostEstimateTier,
    Facing,
    FloorMaterial,
    FloorSpec,
    PlanAnalysisResponse,
    PlotConfig,
    Position2D,
    RectFootprint,
    RoadConfig,
    RoomType,
    SetbacksFt,
    Side,
    Size2D,
    SpaceFurniture,
    SpaceSpec,
    StairSpec,
    VastuCheckItem,
    VastuScorecard,
    compute_area_summary,
)
from .validator import validate_plan

AnchorKind = Literal["NW", "N", "NE", "W", "CENTER", "E", "SW", "S", "SE"]

ROOM_DEFAULTS: dict[str, tuple[FloorMaterial, bool]] = {
    "living": ("marble", True),
    "dining": ("vitrified", True),
    "bedroom": ("wood", True),
    "kitchen": ("granite", True),
    "pooja": ("marble", True),
    "bathroom": ("ceramic", True),
    "utility": ("ceramic", False),
    "balcony": ("terrazzo", False),
    "terrace": ("terrazzo", False),
    "parking": ("concrete", False),
    "sitout": ("terrazzo", False),
    "staircase": ("granite", False),
    "study": ("wood", True),
    "passage": ("vitrified", True),
    "store": ("wood", True),
    "cutout": ("concrete", False),
    "custom": ("vitrified", True),
}


def short_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:6]}"


def round_half(v: float) -> float:
    return round(v * 2) / 2


def round_quarter(v: float) -> float:
    return round(v * 4) / 4


def road_side_for_facing(facing: Facing) -> Side:
    if facing in {"N", "NE"}:
        return "N"
    if facing in {"S", "SW"}:
        return "S"
    if facing in {"W", "NW"}:
        return "W"
    return "E"


def _rects_overlap(
    ax: float, az: float, aw: float, al: float,
    bx: float, bz: float, bw: float, bl: float,
    tol: float = 0.05,
) -> bool:
    ox = min(ax + aw, bx + bw) - max(ax, bx)
    oz = min(az + al, bz + bl) - max(az, bz)
    return ox > tol and oz > tol


def build_empty_plan(
    *,
    plot_width_ft: float,
    plot_length_ft: float,
    built_up_width_ft: float | None = None,
    built_up_length_ft: float | None = None,
    facing: Facing = "E",
    road_side: Side | None = None,
    road_width_ft: float = 30.0,
    road_length_ft: float | None = None,
    floors: int = 2,
    default_wall_height_ft: float = 10.0,
    default_exterior_wall_thickness_in: float = 9.0,
    default_interior_wall_thickness_in: float = 4.5,
    slab_thickness_ft: float = 0.5,
    boundary_wall_height_ft: float = 4.5,
    notes: str | None = None,
) -> ArchitecturalPlanDocument:
    r_side: Side = road_side or road_side_for_facing(facing)
    r_len = road_length_ft if road_length_ft is not None else (plot_width_ft if r_side in {"N", "S"} else plot_length_ft)

    bw = min(plot_width_ft, built_up_width_ft) if built_up_width_ft else max(12.0, round_half(plot_width_ft - 4.0))
    bl = min(plot_length_ft, built_up_length_ft) if built_up_length_ft else max(14.0, round_half(plot_length_ft - 5.0))

    # Derive realistic setbacks from plot vs built-up footprint
    slack_x = max(0.0, plot_width_ft - bw)
    slack_z = max(0.0, plot_length_ft - bl)

    if r_side == "E":
        sb_left = round_half(slack_x * 0.4)
        sb_front = round_half(slack_x - sb_left)
        sb_back = round_half(slack_z / 2)
        sb_right = sb_left
        fp_x, fp_z = sb_left, sb_back
    elif r_side == "W":
        sb_front = round_half(slack_x * 0.6)
        sb_right = round_half(slack_x - sb_front)
        sb_left = sb_right
        sb_back = round_half(slack_z / 2)
        fp_x, fp_z = sb_front, sb_back
    elif r_side == "N":
        sb_front = round_half(slack_z * 0.6)
        sb_back = round_half(slack_z - sb_front)
        sb_left = round_half(slack_x / 2)
        sb_right = round_half(slack_x - sb_left)
        fp_x, fp_z = sb_left, sb_front
    else:  # S
        sb_back = round_half(slack_z * 0.4)
        sb_front = round_half(slack_z - sb_back)
        sb_left = round_half(slack_x / 2)
        sb_right = round_half(slack_x - sb_left)
        fp_x, fp_z = sb_left, sb_back

    floor_specs: list[FloorSpec] = []
    floor_names = ["Ground Floor", "First Floor", "Second Floor", "Third Floor", "Terrace Floor"]
    floor_ids = ["ground", "first", "second", "third", "terrace"]
    for idx in range(max(1, min(6, floors))):
        floor_specs.append(
            FloorSpec(
                id=floor_ids[idx] if idx < len(floor_ids) else f"floor_{idx}",
                name=floor_names[idx] if idx < len(floor_names) else f"Floor {idx}",
                level_index=idx,
                default_wall_height_ft=default_wall_height_ft,
                slab_thickness_ft=slab_thickness_ft,
                default_exterior_wall_thickness_in=default_exterior_wall_thickness_in,
                default_interior_wall_thickness_in=default_interior_wall_thickness_in,
                built_up_area=BuiltUpAreaSpec(
                    target_sqft=round(bw * bl, 1),
                    footprint=RectFootprint(x_ft=fp_x, z_ft=fp_z, width_ft=bw, length_ft=bl),
                    spaces=[],
                    custom_walls=[],
                    stairs=[],
                    columns=[],
                ),
            )
        )

    return ArchitecturalPlanDocument(
        schema_version=2,
        unit="ft",
        plot=PlotConfig(
            width_ft=plot_width_ft,
            length_ft=plot_length_ft,
            total_area_sqft=round(plot_width_ft * plot_length_ft, 1),
            facing=facing,
            road=RoadConfig(
                side=r_side,
                width_ft=road_width_ft,
                length_ft=r_len,
                label=f"{int(road_width_ft)} ft {r_side} Road",
            ),
            boundary_wall_height_ft=boundary_wall_height_ft,
            setbacks_ft=SetbacksFt(front=sb_front, back=sb_back, left=sb_left, right=sb_right),
        ),
        floors=floor_specs,
        notes=notes,
    )


def find_free_position(
    floor: FloorSpec,
    width_ft: float,
    length_ft: float,
    exclude_id: str | None = None,
) -> Position2D:
    fp = floor.built_up_area.footprint
    spaces = [s for s in floor.built_up_area.spaces if s.id != exclude_id]
    max_x = fp.x_ft + max(0.0, fp.width_ft - width_ft)
    max_z = fp.z_ft + max(0.0, fp.length_ft - length_ft)

    def fits(x: float, z: float) -> bool:
        return not any(
            _rects_overlap(x, z, width_ft, length_ft, s.position.x_ft, s.position.z_ft, s.size.width_ft, s.size.length_ft)
            for s in spaces
        )

    cand_xs = {fp.x_ft}
    cand_zs = {fp.z_ft}
    for s in spaces:
        for cx in (s.position.x_ft, round_half(s.position.x_ft + s.size.width_ft)):
            if fp.x_ft - 0.01 <= cx <= max_x + 0.01:
                cand_xs.add(cx)
        for cz in (s.position.z_ft, round_half(s.position.z_ft + s.size.length_ft)):
            if fp.z_ft - 0.01 <= cz <= max_z + 0.01:
                cand_zs.add(cz)

    for z in sorted(cand_zs):
        for x in sorted(cand_xs):
            if fits(x, z):
                return Position2D(x_ft=round_half(x), z_ft=round_half(z))

    z = fp.z_ft
    while z <= max_z + 0.01:
        x = fp.x_ft
        while x <= max_x + 0.01:
            if fits(x, z):
                return Position2D(x_ft=round_half(x), z_ft=round_half(z))
            x += 1.0
        z += 1.0

    return Position2D(x_ft=round_half(fp.x_ft), z_ft=round_half(fp.z_ft))


def resolve_anchor_position(floor: FloorSpec, width_ft: float, length_ft: float, anchor: AnchorKind) -> Position2D:
    fp = floor.built_up_area.footprint
    x_left = fp.x_ft
    x_mid = round_half(fp.x_ft + max(0.0, (fp.width_ft - width_ft) / 2))
    x_right = round_half(fp.x_ft + max(0.0, fp.width_ft - width_ft))
    z_top = fp.z_ft
    z_mid = round_half(fp.z_ft + max(0.0, (fp.length_ft - length_ft) / 2))
    z_bot = round_half(fp.z_ft + max(0.0, fp.length_ft - length_ft))

    mapping: dict[AnchorKind, tuple[float, float]] = {
        "NW": (x_left, z_top),
        "N": (x_mid, z_top),
        "NE": (x_right, z_top),
        "W": (x_left, z_mid),
        "CENTER": (x_mid, z_mid),
        "E": (x_right, z_mid),
        "SW": (x_left, z_bot),
        "S": (x_mid, z_bot),
        "SE": (x_right, z_bot),
    }
    rx, rz = mapping[anchor]
    return Position2D(x_ft=rx, z_ft=rz)


def resolve_relative_position(
    ref: SpaceSpec,
    width_ft: float,
    length_ft: float,
    side: Side,
    align: Literal["start", "center", "end"] = "start",
) -> Position2D:
    if side == "E":
        x = ref.position.x_ft + ref.size.width_ft
        if align == "center":
            z = ref.position.z_ft + (ref.size.length_ft - length_ft) / 2
        elif align == "end":
            z = ref.position.z_ft + ref.size.length_ft - length_ft
        else:
            z = ref.position.z_ft
    elif side == "W":
        x = ref.position.x_ft - width_ft
        if align == "center":
            z = ref.position.z_ft + (ref.size.length_ft - length_ft) / 2
        elif align == "end":
            z = ref.position.z_ft + ref.size.length_ft - length_ft
        else:
            z = ref.position.z_ft
    elif side == "S":
        z = ref.position.z_ft + ref.size.length_ft
        if align == "center":
            x = ref.position.x_ft + (ref.size.width_ft - width_ft) / 2
        elif align == "end":
            x = ref.position.x_ft + ref.size.width_ft - width_ft
        else:
            x = ref.position.x_ft
    else:  # N
        z = ref.position.z_ft - length_ft
        if align == "center":
            x = ref.position.x_ft + (ref.size.width_ft - width_ft) / 2
        elif align == "end":
            x = ref.position.x_ft + ref.size.width_ft - width_ft
        else:
            x = ref.position.x_ft
    return Position2D(x_ft=max(0.0, round_half(x)), z_ft=max(0.0, round_half(z)))


def render_floor_ascii_map(plan: ArchitecturalPlanDocument, floor: FloorSpec, cell_ft: float = 2.0) -> str:
    """Compact ASCII spatial map of a floor so MCP LLM clients can visually reason about layout."""
    fp = floor.built_up_area.footprint
    cols = max(4, min(40, int(math.ceil(fp.width_ft / cell_ft))))
    rows = max(4, min(40, int(math.ceil(fp.length_ft / cell_ft))))
    legend: list[str] = []
    symbols = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    grid = [["." for _ in range(cols)] for _ in range(rows)]

    for idx, sp in enumerate(floor.built_up_area.spaces):
        sym = symbols[idx % len(symbols)]
        legend.append(
            f"{sym}={sp.id}({sp.name}: {sp.size.width_ft:g}'x{sp.size.length_ft:g}' @ {sp.position.x_ft:g},{sp.position.z_ft:g})"
        )
        for r in range(rows):
            cz = fp.z_ft + (r + 0.5) * cell_ft
            for c in range(cols):
                cx = fp.x_ft + (c + 0.5) * cell_ft
                if (
                    sp.position.x_ft <= cx <= sp.position.x_ft + sp.size.width_ft
                    and sp.position.z_ft <= cz <= sp.position.z_ft + sp.size.length_ft
                ):
                    grid[r][c] = "#" if grid[r][c] != "." else sym

    header = (
        f"Floor '{floor.id}' ({floor.name}) | Footprint: x={fp.x_ft:g}..{fp.x_ft + fp.width_ft:g}, "
        f"z={fp.z_ft:g}..{fp.z_ft + fp.length_ft:g} ({fp.width_ft:g}'W x {fp.length_ft:g}'L) | "
        f"Cell={cell_ft:g}'x{cell_ft:g}' | .=empty #=overlap"
    )
    body = "\n".join("".join(row) for row in grid)
    leg = "\n".join(legend) if legend else "(no spaces yet)"
    return f"{header}\n{body}\nLegend:\n{leg}"


def generate_column_grid(floor: FloorSpec, max_span_ft: float = 14.0, width_in: float = 9.0, depth_in: float = 12.0) -> list[ColumnSpec]:
    """Generate practical residential RCC column positions along footprint corners and structural grid lines."""
    fp = floor.built_up_area.footprint
    x0, z0 = fp.x_ft, fp.z_ft
    x1, z1 = fp.x_ft + fp.width_ft, fp.z_ft + fp.length_ft

    # Collect major wall grid lines inside footprint
    raw_xs = {round_half(x0), round_half(x1)}
    raw_zs = {round_half(z0), round_half(z1)}
    for sp in floor.built_up_area.spaces:
        if sp.type == "cutout":
            continue
        raw_xs.add(round_half(sp.position.x_ft))
        raw_xs.add(round_half(sp.position.x_ft + sp.size.width_ft))
        raw_zs.add(round_half(sp.position.z_ft))
        raw_zs.add(round_half(sp.position.z_ft + sp.size.length_ft))

    def reduce_axis(coords: set[float], start: float, end: float) -> list[float]:
        ordered = sorted(c for c in coords if start - 0.1 <= c <= end + 0.1)
        if not ordered:
            return [start, end]
        # Keep lines spaced reasonably (>= 6 ft apart, subdividing spans > max_span_ft)
        kept = [ordered[0]]
        for c in ordered[1:-1]:
            if c - kept[-1] >= 7.0 and ordered[-1] - c >= 6.0:
                kept.append(c)
        if ordered[-1] - kept[-1] > 0.5:
            kept.append(ordered[-1])

        # Subdivide any excessive span
        final_axis = [kept[0]]
        for nxt in kept[1:]:
            span = nxt - final_axis[-1]
            if span > max_span_ft:
                divs = math.ceil(span / max_span_ft)
                for k in range(1, divs):
                    final_axis.append(round_half(final_axis[-1] + (nxt - final_axis[-1]) / (divs - k + 1)))
            final_axis.append(nxt)
        return final_axis

    gx = reduce_axis(raw_xs, x0, x1)
    gz = reduce_axis(raw_zs, z0, z1)

    columns: list[ColumnSpec] = []
    idx = 1
    for z in gz:
        for x in gx:
            columns.append(
                ColumnSpec(
                    id=f"col_{floor.id}_{idx}",
                    position=Position2D(x_ft=x, z_ft=z),
                    width_in=width_in,
                    depth_in=depth_in,
                )
            )
            idx += 1
    return columns


def auto_furnish_space(sp: SpaceSpec) -> list[SpaceFurniture]:
    """Generate clean room-sized default furniture for Indian residential room types."""
    w, l = sp.size.width_ft, sp.size.length_ft
    out: list[SpaceFurniture] = []
    if sp.type == "living" and w >= 8 and l >= 8:
        out.append(SpaceFurniture(id=short_id("fn"), kind="sofa_l", x_ft=round_quarter(w * 0.55), z_ft=round_quarter(l * 0.6), width_ft=min(7.5, round_quarter(w - 2.5)), depth_ft=min(5.5, round_quarter(l - 3.5)), height_ft=2.8, rotation_deg=180))
        out.append(SpaceFurniture(id=short_id("fn"), kind="coffee_table", x_ft=round_quarter(w * 0.45), z_ft=round_quarter(l * 0.48), width_ft=min(3.5, round_quarter(w * 0.3)), depth_ft=2.0, height_ft=1.4))
        out.append(SpaceFurniture(id=short_id("fn"), kind="tv_unit", x_ft=1.1, z_ft=round_quarter(l * 0.5), width_ft=1.3, depth_ft=min(5.5, round_quarter(l - 3)), height_ft=2.2))
        out.append(SpaceFurniture(id=short_id("fn"), kind="ac_split", x_ft=round_quarter(w * 0.5), z_ft=0.55, width_ft=3.2, depth_ft=0.85, height_ft=1.0, mount_height_ft=7.5, rotation_deg=0))
    elif sp.type == "dining" and w >= 7 and l >= 6:
        kind = "dining_6" if w >= 10 else "dining_4"
        out.append(SpaceFurniture(id=short_id("fn"), kind=kind, x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(5.5 if kind == "dining_6" else 4.0, round_quarter(w - 2.5)), depth_ft=min(3.2, round_quarter(l - 2.5)), height_ft=2.5))
    elif sp.type == "bedroom" and w >= 8 and l >= 8:
        bed_kind = "bed_king" if w >= 11 else "bed_queen" if w >= 9 else "bed_single"
        bw = 6.0 if bed_kind == "bed_king" else 5.2 if bed_kind == "bed_queen" else 3.2
        out.append(SpaceFurniture(id=short_id("fn"), kind=bed_kind, x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(bw, round_quarter(w - 2)), depth_ft=min(6.5, round_quarter(l - 2)), height_ft=2.2))
        if w >= 10:
            out.append(SpaceFurniture(id=short_id("fn"), kind="wardrobe", x_ft=1.1, z_ft=round_quarter(l / 2), width_ft=1.8, depth_ft=min(5.5, round_quarter(l - 2.5)), height_ft=7.0))
        out.append(SpaceFurniture(id=short_id("fn"), kind="ac_split", x_ft=round_quarter(w / 2), z_ft=0.55, width_ft=3.0, depth_ft=0.85, height_ft=1.0, mount_height_ft=7.5, rotation_deg=0))
    elif sp.type == "kitchen" and w >= 6 and l >= 6:
        out.append(SpaceFurniture(id=short_id("fn"), kind="kitchen_counter", x_ft=round_quarter(w / 2), z_ft=round_quarter(l - 1.2), width_ft=min(round_quarter(w - 1.2), 10.0), depth_ft=2.0, height_ft=2.8))
        out.append(SpaceFurniture(id=short_id("fn"), kind="stove", x_ft=round_quarter(w / 2), z_ft=round_quarter(l - 1.2), width_ft=2.5, depth_ft=1.8, height_ft=0.3))
        out.append(SpaceFurniture(id=short_id("fn"), kind="kitchen_chimney", x_ft=round_quarter(w / 2), z_ft=round_quarter(l - 0.9), width_ft=2.8, depth_ft=1.5, height_ft=2.2, mount_height_ft=5.2, rotation_deg=180))
        if l >= 8:
            out.append(SpaceFurniture(id=short_id("fn"), kind="fridge", x_ft=1.4, z_ft=round_quarter(l * 0.35), width_ft=2.2, depth_ft=2.2, height_ft=5.8))
    elif sp.type == "bathroom" and w >= 4 and l >= 4:
        out.append(SpaceFurniture(id=short_id("fn"), kind="toilet", x_ft=1.4, z_ft=1.6, width_ft=1.5, depth_ft=2.2, height_ft=2.4))
        out.append(SpaceFurniture(id=short_id("fn"), kind="washbasin", x_ft=round_quarter(w - 1.4), z_ft=1.2, width_ft=1.8, depth_ft=1.4, height_ft=2.8))
    elif sp.type == "pooja" and w >= 3 and l >= 3:
        out.append(SpaceFurniture(id=short_id("fn"), kind="pooja_mandir", x_ft=round_quarter(w / 2), z_ft=min(1.4, round_quarter(l / 2)), width_ft=min(2.6, round_quarter(w - 0.8)), depth_ft=min(1.4, round_quarter(l - 0.8)), height_ft=5.0))
    elif sp.type == "parking" and w >= 9 and l >= 10:
        if w >= l:
            out.append(SpaceFurniture(id=short_id("fn"), kind="car", x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(11.0, round_quarter(w - 1.5)), depth_ft=min(5.5, round_quarter(l - 2)), height_ft=4.8))
        else:
            out.append(SpaceFurniture(id=short_id("fn"), kind="car", x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(11.0, round_quarter(l - 1.5)), depth_ft=min(5.5, round_quarter(w - 2)), height_ft=4.8, rotation_deg=90))
    elif sp.type == "utility" and w >= 2.5 and l >= 4:
        out.append(SpaceFurniture(id=short_id("fn"), kind="washing_machine", x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(2.0, round_quarter(w - 0.4)), depth_ft=2.0, height_ft=2.9))
    elif sp.type == "study" and w >= 6 and l >= 5:
        out.append(SpaceFurniture(id=short_id("fn"), kind="study_desk", x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(4.0, round_quarter(w - 1.5)), depth_ft=2.0, height_ft=2.5))
    elif sp.type in {"balcony", "terrace"} and w >= 8 and l >= 5:
        out.append(SpaceFurniture(id=short_id("fn"), kind="swing_jhula", x_ft=round_quarter(w / 2), z_ft=round_quarter(l / 2), width_ft=min(5.5, round_quarter(w - 2)), depth_ft=2.4, height_ft=6.0))
    return out


def clone_floor_spec(source: FloorSpec, new_level_index: int, new_id: str | None = None, new_name: str | None = None) -> FloorSpec:
    names = ["Ground Floor", "First Floor", "Second Floor", "Third Floor", "Terrace Floor"]
    ids = ["ground", "first", "second", "third", "terrace"]
    fid = new_id or (ids[new_level_index] if new_level_index < len(ids) else short_id("floor"))
    fname = new_name or (names[new_level_index] if new_level_index < len(names) else f"Floor {new_level_index}")
    cloned = source.model_copy(deep=True)
    cloned.id = fid
    cloned.name = fname
    cloned.level_index = new_level_index
    for sp in cloned.built_up_area.spaces:
        sp.id = short_id("sp")
        for d in sp.doors:
            d.id = short_id("d")
        for w in sp.windows:
            w.id = short_id("w")
        for fn in sp.furniture:
            fn.id = short_id("fn")
    for cw in cloned.built_up_area.custom_walls:
        cw.id = short_id("cw")
        for d in cw.doors:
            d.id = short_id("cwd")
        for w in cw.windows:
            w.id = short_id("cww")
    for st in cloned.built_up_area.stairs:
        st.id = short_id("st")
    for col in cloned.built_up_area.columns:
        col.id = short_id("col")
    return cloned


def auto_fix_plan(plan: ArchitecturalPlanDocument) -> tuple[ArchitecturalPlanDocument, int]:
    """Deterministically repairs common geometry/validation issues on a plan copy."""
    doc = plan.model_copy(deep=True)
    if any(f.traced for f in doc.floors):
        return doc, 0
    fixed = 0
    p = doc.plot

    # Plot area & road frontage
    calc_plot = round(p.width_ft * p.length_ft, 1)
    if p.total_area_sqft is not None and abs(p.total_area_sqft - calc_plot) > 1.0:
        p.total_area_sqft = calc_plot
        fixed += 1
    frontage = p.width_ft if p.road.side in {"N", "S"} else p.length_ft
    if p.road.length_ft <= 0 or p.road.length_ft + 0.05 < frontage:
        p.road.length_ft = frontage
        fixed += 1

    for f_idx, floor in enumerate(doc.floors):
        if floor.default_wall_height_ft < 7.0:
            floor.default_wall_height_ft = 10.0
            fixed += 1
        bu = floor.built_up_area
        fp = bu.footprint
        has_upper = f_idx + 1 < len(doc.floors)

        for sp in bu.spaces:
            calc_area = round(sp.size.width_ft * sp.size.length_ft, 1)
            if sp.area_sqft is not None and abs(sp.area_sqft - calc_area) > 1.0:
                sp.area_sqft = calc_area
                fixed += 1
            # Expand footprint if space goes slightly outside footprint but inside plot
            if (
                sp.position.x_ft >= -0.05
                and sp.position.z_ft >= -0.05
                and sp.position.x_ft + sp.size.width_ft <= p.width_ft + 0.05
                and sp.position.z_ft + sp.size.length_ft <= p.length_ft + 0.05
            ):
                if (
                    sp.position.x_ft < fp.x_ft - 0.05
                    or sp.position.z_ft < fp.z_ft - 0.05
                    or sp.position.x_ft + sp.size.width_ft > fp.x_ft + fp.width_ft + 0.05
                    or sp.position.z_ft + sp.size.length_ft > fp.z_ft + fp.length_ft + 0.05
                ):
                    nx0 = min(fp.x_ft, sp.position.x_ft)
                    nz0 = min(fp.z_ft, sp.position.z_ft)
                    nx1 = max(fp.x_ft + fp.width_ft, sp.position.x_ft + sp.size.width_ft)
                    nz1 = max(fp.z_ft + fp.length_ft, sp.position.z_ft + sp.size.length_ft)
                    fp.x_ft, fp.z_ft = round_half(nx0), round_half(nz0)
                    fp.width_ft, fp.length_ft = round_half(nx1 - nx0), round_half(nz1 - nz0)
                    fixed += 1
            # Clamp slab height collisions unless double_height is valid
            if has_upper and sp.ceiling_height_ft is not None and sp.ceiling_height_ft > floor.default_wall_height_ft + 0.05 and not sp.double_height:
                sp.ceiling_height_ft = floor.default_wall_height_ft
                fixed += 1
            # Clamp openings
            wall_h = sp.ceiling_height_ft if sp.ceiling_height_ft is not None else (3.5 if sp.type in {"balcony", "terrace"} else floor.default_wall_height_ft)
            for d in sp.doors:
                wlen = sp.size.width_ft if d.wall in {"N", "S"} else sp.size.length_ft
                if d.offset_ft - d.width_ft / 2 < -0.05 or d.offset_ft + d.width_ft / 2 > wlen + 0.05:
                    d.width_ft = min(d.width_ft, max(1.0, round_quarter(wlen - 0.5)))
                    d.offset_ft = round_quarter(wlen / 2)
                    fixed += 1
                if d.height_ft > wall_h + 0.05:
                    d.height_ft = max(2.0, round_quarter(wall_h - 0.25))
                    fixed += 1
            for w in sp.windows:
                wlen = sp.size.width_ft if w.wall in {"N", "S"} else sp.size.length_ft
                if w.offset_ft - w.width_ft / 2 < -0.05 or w.offset_ft + w.width_ft / 2 > wlen + 0.05:
                    w.width_ft = min(w.width_ft, max(0.75, round_quarter(wlen - 0.5)))
                    w.offset_ft = round_quarter(wlen / 2)
                    fixed += 1
                if w.sill_height_ft + w.height_ft > wall_h + 0.05:
                    w.sill_height_ft = min(w.sill_height_ft, max(0.0, round_quarter(wall_h - 1.5)))
                    w.height_ft = max(0.75, round_quarter(min(w.height_ft, wall_h - w.sill_height_ft - 0.25)))
                    fixed += 1
            for fn in sp.furniture:
                if fn.x_ft < 0.25 or fn.x_ft > sp.size.width_ft - 0.25 or fn.z_ft < 0.25 or fn.z_ft > sp.size.length_ft - 0.25:
                    fn.x_ft = round_quarter(sp.size.width_ft / 2)
                    fn.z_ft = round_quarter(sp.size.length_ft / 2)
                    fixed += 1

        # Align stairs with lower floor if missing
        if f_idx > 0:
            lower = doc.floors[f_idx - 1]
            if lower.built_up_area.stairs and not bu.stairs:
                bu.stairs = [
                    StairSpec(
                        id=short_id("st"),
                        position=Position2D(x_ft=s.position.x_ft, z_ft=s.position.z_ft),
                        size=Size2D(width_ft=s.size.width_ft, length_ft=s.size.length_ft),
                        direction=s.direction,
                        style=s.style,
                        steps=s.steps,
                    )
                    for s in lower.built_up_area.stairs
                ]
                fixed += 1

    return doc, fixed


def _quadrant_of(sp: SpaceSpec, plot: PlotConfig) -> str:
    cx = sp.position.x_ft + sp.size.width_ft / 2
    cz = sp.position.z_ft + sp.size.length_ft / 2
    ew = "W" if cx < plot.width_ft / 3 else ("E" if cx > plot.width_ft * 2 / 3 else "C")
    ns = "N" if cz < plot.length_ft / 3 else ("S" if cz > plot.length_ft * 2 / 3 else "C")
    if ns == "C" and ew == "C":
        return "Center"
    if ns == "C":
        return ew
    if ew == "C":
        return ns
    return f"{ns}{ew}"


def compute_plan_analysis(plan: ArchitecturalPlanDocument) -> PlanAnalysisResponse:
    """Computes an Indian Vastu compliance scorecard and rough construction cost tiers."""
    areas = compute_area_summary(plan)
    all_spaces = [(f, s) for f in plan.floors for s in f.built_up_area.spaces]
    ground_spaces = plan.floors[0].built_up_area.spaces if plan.floors else []

    checks: list[VastuCheckItem] = []

    # 1. Facing / Road orientation
    auspicious_facing = plan.plot.facing in {"E", "N", "NE"}
    checks.append(
        VastuCheckItem(
            id="facing",
            title="Plot Facing & Entrance",
            status="pass" if auspicious_facing else "advisory",
            zone=plan.plot.facing,
            detail=(
                f"{plan.plot.facing}-facing plot along {plan.plot.road.width_ft:g}' road (highly preferred in Vastu)."
                if auspicious_facing
                else f"{plan.plot.facing}-facing plot — consider placing main door in an auspicious pada."
            ),
        )
    )

    # 2. Pooja room -> NE (Ishanya)
    poojas = [s for _, s in all_spaces if s.type == "pooja"]
    if poojas:
        q = _quadrant_of(poojas[0], plan.plot)
        ok = q in {"NE", "N", "E"}
        checks.append(
            VastuCheckItem(
                id="pooja",
                title="Pooja Room (Ishanya)",
                status="pass" if ok else "advisory",
                zone=q,
                detail=f"'{poojas[0].name}' is in {q} zone ({'ideal NE/N/E placement' if ok else 'traditionally recommended in NE'}). ",
            )
        )
    else:
        checks.append(VastuCheckItem(id="pooja", title="Pooja Room (Ishanya)", status="na", zone="—", detail="No dedicated Pooja room defined."))

    # 3. Kitchen -> SE (Agni) or NW
    kitchens = [s for s in ground_spaces if s.type == "kitchen"] or [s for _, s in all_spaces if s.type == "kitchen"]
    if kitchens:
        q = _quadrant_of(kitchens[0], plan.plot)
        ok = q in {"SE", "NW", "E", "S"}
        checks.append(
            VastuCheckItem(
                id="kitchen",
                title="Kitchen (Agni Corner)",
                status="pass" if ok else "advisory",
                zone=q,
                detail=f"'{kitchens[0].name}' is in {q} zone ({'Vastu-aligned SE/NW' if ok else 'ideal in SE Agni corner'}). ",
            )
        )
    else:
        checks.append(VastuCheckItem(id="kitchen", title="Kitchen (Agni Corner)", status="na", zone="—", detail="No kitchen defined yet."))

    # 4. Master Bedroom -> SW (Nairutya)
    bedrooms = [s for _, s in all_spaces if s.type == "bedroom"]
    master = next((b for b in bedrooms if "master" in b.name.lower()), bedrooms[-1] if bedrooms else None)
    if master:
        q = _quadrant_of(master, plan.plot)
        ok = q in {"SW", "S", "W"}
        checks.append(
            VastuCheckItem(
                id="master_bed",
                title="Master Bedroom (Nairutya)",
                status="pass" if ok else "advisory",
                zone=q,
                detail=f"'{master.name}' is in {q} zone ({'strong SW stability zone' if ok else 'traditionally placed in SW'}). ",
            )
        )
    else:
        checks.append(VastuCheckItem(id="master_bed", title="Master Bedroom (Nairutya)", status="na", zone="—", detail="No bedroom defined yet."))

    # 5. Staircase -> NW / W / S (avoid NE)
    stairs_sp = [s for s in ground_spaces if s.type == "staircase"]
    if stairs_sp:
        q = _quadrant_of(stairs_sp[0], plan.plot)
        ok = q != "NE" and q != "Center"
        checks.append(
            VastuCheckItem(
                id="staircase",
                title="Staircase Placement",
                status="pass" if ok else "advisory",
                zone=q,
                detail=f"Staircase sits in {q} zone ({'avoids NE/Brahmasthan' if ok else 'avoid placing heavy stairs in NE/Center'}). ",
            )
        )

    # 6. No wet area above Pooja / Kitchen
    rep = validate_plan(plan)
    wet_alerts = [i for i in rep.issues if i.code == "WET_AREA_VASTU_ALERT"]
    checks.append(
        VastuCheckItem(
            id="plumbing_vastu",
            title="Wet-Area Stack Separation",
            status="pass" if not wet_alerts else "advisory",
            zone="Vertical",
            detail="No bathrooms placed above Pooja or Kitchen." if not wet_alerts else wet_alerts[0].message,
        )
    )

    applicable = [c for c in checks if c.status != "na"]
    passed = sum(1 for c in applicable if c.status == "pass")
    max_score = max(1, len(applicable))
    pct = passed / max_score
    grade = "A+" if pct >= 0.95 else "A" if pct >= 0.8 else "B" if pct >= 0.6 else "C"

    built_up = areas.total_built_up_sqft
    cost_tiers = [
        CostEstimateTier(
            tier="standard",
            label="Standard Turnkey",
            rate_per_sqft_inr=1850,
            estimated_total_inr=int(round(built_up * 1850)),
            estimated_lakhs=round((built_up * 1850) / 100_000, 1),
        ),
        CostEstimateTier(
            tier="premium",
            label="Premium Finish",
            rate_per_sqft_inr=2350,
            estimated_total_inr=int(round(built_up * 2350)),
            estimated_lakhs=round((built_up * 2350) / 100_000, 1),
        ),
        CostEstimateTier(
            tier="luxury",
            label="Luxury Villa Spec",
            rate_per_sqft_inr=3100,
            estimated_total_inr=int(round(built_up * 3100)),
            estimated_lakhs=round((built_up * 3100) / 100_000, 1),
        ),
    ]

    return PlanAnalysisResponse(
        vastu=VastuScorecard(score=passed, max_score=max_score, grade=grade, checks=checks),
        cost_tiers=cost_tiers,
        total_built_up_sqft=built_up,
        column_count=sum(len(f.built_up_area.columns) for f in plan.floors),
        room_count=sum(len(f.built_up_area.spaces) for f in plan.floors),
    )


_SIDE_CW: dict[Side, Side] = {"N": "E", "E": "S", "S": "W", "W": "N"}
_FACING_CW: dict[Facing, Facing] = {
    "N": "E",
    "NE": "SE",
    "E": "S",
    "SE": "SW",
    "S": "W",
    "SW": "NW",
    "W": "N",
    "NW": "NE",
}


def rotate_plan_cw(plan: ArchitecturalPlanDocument) -> ArchitecturalPlanDocument:
    """
    Rotates the entire building & plot 90° clockwise around the plot while keeping
    True North fixed at Top (-Z). Updates plot W/L, facing, road side/length,
    setbacks, every floor's footprint, rooms, doors, windows, furniture,
    custom walls, stairs, and columns so 4×90° CW is an exact identity transform.
    """
    doc = plan.model_copy(deep=True)
    pw = doc.plot.width_ft
    pl = doc.plot.length_ft
    old_road_side = doc.plot.road.side
    new_road_side = _SIDE_CW[old_road_side]

    # Compute current world-side setbacks before rotation
    sb = doc.plot.setbacks_ft
    m_w = sb.front if old_road_side == "W" else sb.left
    m_e = sb.front if old_road_side == "E" else sb.right
    m_n = sb.front if old_road_side == "N" else sb.back
    m_s = sb.front if old_road_side == "S" else sb.back

    # Rotate world margins 90° CW: W->N, N->E, E->S, S->W
    nm_n, nm_e, nm_s, nm_w = m_w, m_n, m_e, m_s
    if new_road_side == "N":
        new_sb = SetbacksFt(front=nm_n, back=nm_s, left=nm_w, right=nm_e)
    elif new_road_side == "S":
        new_sb = SetbacksFt(front=nm_s, back=nm_n, left=nm_w, right=nm_e)
    elif new_road_side == "E":
        new_sb = SetbacksFt(front=nm_e, back=min(nm_n, nm_s), left=nm_w, right=nm_e)
    else:
        new_sb = SetbacksFt(front=nm_w, back=min(nm_n, nm_s), left=nm_w, right=nm_e)

    # Swap plot width & length
    doc.plot.width_ft = pl
    doc.plot.length_ft = pw
    doc.plot.facing = _FACING_CW[doc.plot.facing]
    doc.plot.road.side = new_road_side
    doc.plot.setbacks_ft = new_sb

    # Keep road length aligned if it matched old frontage
    old_frontage = pw if old_road_side in ("N", "S") else pl
    new_frontage = doc.plot.width_ft if new_road_side in ("N", "S") else doc.plot.length_ft
    if abs(doc.plot.road.length_ft - old_frontage) <= 0.5:
        doc.plot.road.length_ft = new_frontage
    else:
        doc.plot.road.length_ft = min(doc.plot.road.length_ft, new_frontage)

    def rot_pt(x: float, z: float) -> tuple[float, float]:
        return round_quarter(pl - z), round_quarter(x)

    def rot_rect(x: float, z: float, w: float, l: float) -> tuple[float, float, float, float]:
        return round_quarter(pl - (z + l)), round_quarter(x), l, w

    for floor in doc.floors:
        bu = floor.built_up_area
        fx, fz, fw, fl = rot_rect(
            bu.footprint.x_ft, bu.footprint.z_ft, bu.footprint.width_ft, bu.footprint.length_ft
        )
        bu.footprint.x_ft = fx
        bu.footprint.z_ft = fz
        bu.footprint.width_ft = fw
        bu.footprint.length_ft = fl

        for sp in bu.spaces:
            old_w, old_l = sp.size.width_ft, sp.size.length_ft
            nx, nz, nw, nl = rot_rect(sp.position.x_ft, sp.position.z_ft, old_w, old_l)
            sp.position.x_ft = nx
            sp.position.z_ft = nz
            sp.size.width_ft = nw
            sp.size.length_ft = nl

            for d in sp.doors:
                old_wall = d.wall
                d.wall = _SIDE_CW[old_wall]
                if old_wall in ("E", "W"):
                    d.offset_ft = round_quarter(max(0.0, old_l - d.offset_ft))
            for w_op in sp.windows:
                old_wall = w_op.wall
                w_op.wall = _SIDE_CW[old_wall]
                if old_wall in ("E", "W"):
                    w_op.offset_ft = round_quarter(max(0.0, old_l - w_op.offset_ft))
            for fn in sp.furniture:
                nfx = round_quarter(old_l - fn.z_ft)
                nfz = round_quarter(fn.x_ft)
                fn.x_ft = max(0.0, min(nw, nfx))
                fn.z_ft = max(0.0, min(nl, nfz))
                fn.rotation_deg = (fn.rotation_deg + 90.0) % 360.0

        for cw in bu.custom_walls:
            sx, sz = rot_pt(cw.start.x_ft, cw.start.z_ft)
            ex, ez = rot_pt(cw.end.x_ft, cw.end.z_ft)
            cw.start.x_ft, cw.start.z_ft = sx, sz
            cw.end.x_ft, cw.end.z_ft = ex, ez

        for st in bu.stairs:
            sx, sz, sw, sl = rot_rect(st.position.x_ft, st.position.z_ft, st.size.width_ft, st.size.length_ft)
            st.position.x_ft, st.position.z_ft = sx, sz
            st.size.width_ft, st.size.length_ft = sw, sl
            st.direction = _SIDE_CW[st.direction]

        for col in bu.columns:
            cx, cz = rot_pt(col.position.x_ft, col.position.z_ft)
            col.position.x_ft, col.position.z_ft = cx, cz
            col.width_in, col.depth_in = col.depth_in, col.width_in

    return doc


def rotate_plan(
    plan: ArchitecturalPlanDocument,
    direction: Literal["cw", "ccw", "180"] = "cw",
) -> ArchitecturalPlanDocument:
    steps = 1 if direction == "cw" else 2 if direction == "180" else 3
    cur = plan
    for _ in range(steps):
        cur = rotate_plan_cw(cur)
    return cur


def reset_plan_floors(
    plan: ArchitecturalPlanDocument,
    floor_id: str | None = None,
) -> ArchitecturalPlanDocument:
    """
    Clears rooms, custom walls, stairs, and columns on a specific floor (or all floors
    if floor_id is None) while keeping plot dimensions, setbacks, road, and footprint.
    """
    doc = plan.model_copy(deep=True)
    for floor in doc.floors:
        if floor_id is None or floor.id == floor_id or floor.name.lower() == floor_id.lower():
            floor.built_up_area.spaces = []
            floor.built_up_area.custom_walls = []
            floor.built_up_area.stairs = []
            floor.built_up_area.columns = []
    return doc

