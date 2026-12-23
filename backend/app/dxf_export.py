from __future__ import annotations

import math

from .schemas import ArchitecturalPlanDocument, compute_area_summary
from .wall_gen import compile_plan


def _dxf_pair(code: int, value: object) -> str:
    return f"{code}\n{value}\n"


def _dxf_line(layer: str, x1: float, y1: float, x2: float, y2: float) -> str:
    return (
        _dxf_pair(0, "LINE")
        + _dxf_pair(8, layer)
        + _dxf_pair(10, f"{x1:.4f}")
        + _dxf_pair(20, f"{y1:.4f}")
        + _dxf_pair(30, "0.0")
        + _dxf_pair(11, f"{x2:.4f}")
        + _dxf_pair(21, f"{y2:.4f}")
        + _dxf_pair(31, "0.0")
    )


def _dxf_rect(layer: str, x: float, y: float, w: float, h: float) -> str:
    return (
        _dxf_line(layer, x, y, x + w, y)
        + _dxf_line(layer, x + w, y, x + w, y + h)
        + _dxf_line(layer, x + w, y + h, x, y + h)
        + _dxf_line(layer, x, y + h, x, y)
    )


def _dxf_text(layer: str, x: float, y: float, text: str, height: float = 0.75) -> str:
    safe = text.replace("\n", " ").strip()
    return (
        _dxf_pair(0, "TEXT")
        + _dxf_pair(8, layer)
        + _dxf_pair(10, f"{x:.4f}")
        + _dxf_pair(20, f"{y:.4f}")
        + _dxf_pair(30, "0.0")
        + _dxf_pair(40, f"{height:.3f}")
        + _dxf_pair(1, safe)
        + _dxf_pair(72, 1)  # Horizontal center
        + _dxf_pair(11, f"{x:.4f}")
        + _dxf_pair(21, f"{y:.4f}")
        + _dxf_pair(31, "0.0")
    )


def _dxf_arc(layer: str, cx: float, cy: float, radius: float, start_deg: float, end_deg: float) -> str:
    return (
        _dxf_pair(0, "ARC")
        + _dxf_pair(8, layer)
        + _dxf_pair(10, f"{cx:.4f}")
        + _dxf_pair(20, f"{cy:.4f}")
        + _dxf_pair(30, "0.0")
        + _dxf_pair(40, f"{radius:.4f}")
        + _dxf_pair(50, f"{start_deg:.2f}")
        + _dxf_pair(51, f"{end_deg:.2f}")
    )


def _dxf_layer_def(name: str, color_aci: int) -> str:
    return (
        _dxf_pair(0, "LAYER")
        + _dxf_pair(2, name)
        + _dxf_pair(70, 0)
        + _dxf_pair(62, color_aci)
        + _dxf_pair(6, "CONTINUOUS")
    )


def export_plan_to_dxf(plan: ArchitecturalPlanDocument, title: str = "OneInfra Floor Plan") -> str:
    """
    Exports all floors side-by-side in AutoCAD R12 DXF format (units = feet).
    Flip Z -> Y so North points +Y in AutoCAD / LibreCAD / QCAD.
    """
    compiled_floors = compile_plan(plan)
    areas = compute_area_summary(plan)
    pw = plan.plot.width_ft
    pl = plan.plot.length_ft
    spacing_x = pw + max(18.0, plan.plot.road.width_ft * 0.4 + 12.0)

    def to_cad_y(z_ft: float) -> float:
        return pl - z_ft

    layers = [
        ("PLOT", 8),
        ("SETBACK", 9),
        ("ROAD", 252),
        ("WALLS_EXT", 7),
        ("WALLS_INT", 3),
        ("WALLS_PARAPET", 6),
        ("DOORS", 30),
        ("WINDOWS", 4),
        ("STAIRS", 5),
        ("COLUMNS", 1),
        ("ROOMS", 253),
        ("LABELS", 7),
    ]

    entities: list[str] = []

    for f_idx, cf in enumerate(compiled_floors):
        ox = f_idx * spacing_x

        # Floor Header
        fs = areas.floors[f_idx] if f_idx < len(areas.floors) else None
        floor_banner = f"{title} - {cf.name} ({pw:g}' x {pl:g}' | Built-up {fs.built_up_sqft if fs else 0:g} sq.ft)"
        entities.append(_dxf_text("LABELS", ox + pw / 2, pl + 4.5, floor_banner, height=1.15))

        # Plot outline
        entities.append(_dxf_rect("PLOT", ox, 0.0, pw, pl))
        entities.append(_dxf_text("LABELS", ox + pw / 2, -2.2, f"PLOT WIDTH: {pw:g}'-0\"", height=0.85))

        # Built-up footprint outline
        fp = cf.footprint
        entities.append(
            _dxf_rect("SETBACK", ox + fp.x_ft, to_cad_y(fp.z_ft + fp.length_ft), fp.width_ft, fp.length_ft)
        )

        # Road strip
        road = plan.plot.road
        r_vis_w = min(12.0, max(6.0, road.width_ft * 0.25))
        r_len = max(2.0, road.length_ft)
        if road.side == "E":
            entities.append(_dxf_rect("ROAD", ox + pw + 0.5, (pl - r_len) / 2, r_vis_w, r_len))
            entities.append(_dxf_text("ROAD", ox + pw + 0.5 + r_vis_w / 2, pl / 2, f"{road.width_ft:g}' ROAD", height=0.75))
        elif road.side == "W":
            entities.append(_dxf_rect("ROAD", ox - r_vis_w - 0.5, (pl - r_len) / 2, r_vis_w, r_len))
            entities.append(_dxf_text("ROAD", ox - r_vis_w / 2 - 0.5, pl / 2, f"{road.width_ft:g}' ROAD", height=0.75))
        elif road.side == "N":
            entities.append(_dxf_rect("ROAD", ox + (pw - r_len) / 2, pl + 0.5, r_len, r_vis_w))
            entities.append(_dxf_text("ROAD", ox + pw / 2, pl + 0.5 + r_vis_w / 2, f"{road.width_ft:g}' ROAD", height=0.75))
        else:
            entities.append(_dxf_rect("ROAD", ox + (pw - r_len) / 2, -r_vis_w - 0.5, r_len, r_vis_w))
            entities.append(_dxf_text("ROAD", ox + pw / 2, -r_vis_w / 2 - 0.5, f"{road.width_ft:g}' ROAD", height=0.75))

        # Rooms & labels
        for room in cf.rooms:
            rx = ox + room.x
            ry = to_cad_y(room.z + room.length_ft)
            entities.append(_dxf_rect("ROOMS", rx, ry, room.width_ft, room.length_ft))
            if room.show_label:
                cx = rx + room.width_ft / 2
                cy = ry + room.length_ft / 2
                sqft = room.width_ft * room.length_ft
                entities.append(_dxf_text("LABELS", cx, cy + 0.75, room.name, height=0.65))
                entities.append(_dxf_text("LABELS", cx, cy - 0.1, f"{room.width_ft:g}' x {room.length_ft:g}'", height=0.52))
                entities.append(_dxf_text("LABELS", cx, cy - 0.9, f"{sqft:.0f} sq.ft", height=0.48))

        # Walls (double-line thickness for true CAD drafting)
        wall_by_id = {w.id: w for w in cf.walls}
        for w in cf.walls:
            layer = "WALLS_PARAPET" if w.kind == "parapet" else ("WALLS_INT" if w.kind == "interior" else "WALLS_EXT")
            x1, y1 = ox + w.x1, to_cad_y(w.z1)
            x2, y2 = ox + w.x2, to_cad_y(w.z2)
            dx, dy = x2 - x1, y2 - y1
            length = math.hypot(dx, dy)
            if length < 0.05:
                continue
            nx, ny = (-dy / length) * (w.thickness_ft / 2), (dx / length) * (w.thickness_ft / 2)
            entities.append(_dxf_line(layer, x1 + nx, y1 + ny, x2 + nx, y2 + ny))
            entities.append(_dxf_line(layer, x1 - nx, y1 - ny, x2 - nx, y2 - ny))
            entities.append(_dxf_line(layer, x1 + nx, y1 + ny, x1 - nx, y1 - ny))
            entities.append(_dxf_line(layer, x2 + nx, y2 + ny, x2 - nx, y2 - ny))

        # Openings (doors + swing arcs, windows)
        for op in cf.openings:
            w = wall_by_id.get(op.wall_id)
            if not w:
                continue
            x1, y1 = ox + w.x1, to_cad_y(w.z1)
            x2, y2 = ox + w.x2, to_cad_y(w.z2)
            dx, dy = x2 - x1, y2 - y1
            length = math.hypot(dx, dy)
            if length < 0.05:
                continue
            ux, uy = dx / length, dy / length
            cx = x1 + ux * op.offset_ft
            cy = y1 + uy * op.offset_ft
            half = op.width_ft / 2
            ax, ay = cx - ux * half, cy - uy * half
            bx, by = cx + ux * half, cy + uy * half
            is_door = op.kind in {
                "door",
                "open_door",
                "double_door",
                "open_double_door",
                "sliding_door",
                "bifold_door",
                "pocket_door",
                "french_door",
                "pivot_door",
                "arch",
            }
            if is_door:
                entities.append(_dxf_line("DOORS", ax, ay, bx, by))
                angle_deg = math.degrees(math.atan2(uy, ux))
                entities.append(_dxf_arc("DOORS", ax, ay, op.width_ft * 0.85, angle_deg, angle_deg + 90.0))
            else:
                nx, ny = -uy * 0.18, ux * 0.18
                entities.append(_dxf_line("WINDOWS", ax + nx, ay + ny, bx + nx, by + ny))
                entities.append(_dxf_line("WINDOWS", ax - nx, ay - ny, bx - nx, by - ny))
                entities.append(_dxf_line("WINDOWS", ax, ay, bx, by))

        # Stairs
        for st in cf.stairs:
            sx = ox + st.x
            sy = to_cad_y(st.z + st.length_ft)
            entities.append(_dxf_rect("STAIRS", sx, sy, st.width_ft, st.length_ft))
            treads = min(14, max(6, st.steps // 2))
            for i in range(1, treads):
                ty = sy + (st.length_ft * i) / treads
                entities.append(_dxf_line("STAIRS", sx, ty, sx + st.width_ft, ty))

        # Columns (with diagonal cross)
        for col in cf.columns:
            cx0 = ox + col.x - col.width_ft / 2
            cy0 = to_cad_y(col.z + col.depth_ft / 2)
            entities.append(_dxf_rect("COLUMNS", cx0, cy0, col.width_ft, col.depth_ft))
            entities.append(_dxf_line("COLUMNS", cx0, cy0, cx0 + col.width_ft, cy0 + col.depth_ft))
            entities.append(_dxf_line("COLUMNS", cx0, cy0 + col.depth_ft, cx0 + col.width_ft, cy0))

    header_sec = (
        _dxf_pair(0, "SECTION")
        + _dxf_pair(2, "HEADER")
        + _dxf_pair(9, "$INSUNITS")
        + _dxf_pair(70, 2)  # Feet
        + _dxf_pair(0, "ENDSEC")
    )
    tables_sec = (
        _dxf_pair(0, "SECTION")
        + _dxf_pair(2, "TABLES")
        + _dxf_pair(0, "TABLE")
        + _dxf_pair(2, "LAYER")
        + _dxf_pair(70, len(layers))
        + "".join(_dxf_layer_def(name, color) for name, color in layers)
        + _dxf_pair(0, "ENDTAB")
        + _dxf_pair(0, "ENDSEC")
    )
    entities_sec = (
        _dxf_pair(0, "SECTION")
        + _dxf_pair(2, "ENTITIES")
        + "".join(entities)
        + _dxf_pair(0, "ENDSEC")
    )
    return header_sec + tables_sec + entities_sec + _dxf_pair(0, "EOF")
