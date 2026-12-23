from __future__ import annotations

import uuid

from .schemas import (
    ArchitecturalPlanDocument,
    CompiledColumn,
    CompiledFloor,
    CompiledFurniture,
    CompiledOpening,
    CompiledRoom,
    CompiledStair,
    CompiledWall,
    FloorSpec,
    SpaceSpec,
)

OPEN_AIR_TYPES = {"parking", "sitout", "terrace", "balcony", "cutout"}
PARAPET_TYPES = {"balcony", "terrace"}
NO_WALL_TYPES = {"cutout"}
OPEN_CONNECTION_PAIRS = {
    frozenset({"living", "dining"}),
    frozenset({"living", "passage"}),
    frozenset({"dining", "passage"}),
    frozenset({"living", "staircase"}),
    frozenset({"dining", "staircase"}),
    frozenset({"passage", "staircase"}),
    frozenset({"living", "sitout"}),
    frozenset({"passage", "sitout"}),
    frozenset({"living", "kitchen"}),
    frozenset({"dining", "kitchen"}),
    frozenset({"passage", "parking"}),
}


def _short_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _round_q(val: float) -> float:
    return round(val * 4) / 4


def _effective_space_height(sp: SpaceSpec, floor: FloorSpec) -> float:
    if sp.ceiling_height_ft is not None:
        return sp.ceiling_height_ft
    if sp.type in PARAPET_TYPES:
        return 3.5
    return floor.default_wall_height_ft


def _classify_edge(a: SpaceSpec | None, b: SpaceSpec | None, floor: FloorSpec) -> tuple[str, float, float, list[str]] | None:
    """Return (kind, thickness_ft, height_ft, space_ids) or None."""
    ra = a if (a is not None and a.type not in NO_WALL_TYPES and a.floor_material != "grass") else None
    rb = b if (b is not None and b.type not in NO_WALL_TYPES and b.floor_material != "grass") else None
    if ra is None and rb is None:
        return None
    if ra is not None and rb is not None and ra.id == rb.id:
        return None

    # Outside boundary edge
    ext_default = floor.default_exterior_wall_thickness_in or 9.0
    int_default = floor.default_interior_wall_thickness_in or 4.5
    if ra is None or rb is None:
        sp = ra if ra is not None else rb
        assert sp is not None
        if sp.type in {"parking", "sitout"}:
            return None
        if sp.type in PARAPET_TYPES:
            return ("parapet", (sp.wall_thickness_in or min(6.0, ext_default)) / 12.0, _effective_space_height(sp, floor), [sp.id])
        return ("exterior", (sp.wall_thickness_in or ext_default) / 12.0, _effective_space_height(sp, floor), [sp.id])

    # Shared edge between two spaces
    pair = frozenset({ra.type, rb.type})
    h = max(_effective_space_height(ra, floor), _effective_space_height(rb, floor))
    ids = [ra.id, rb.id]
    if ra.type in {"parking", "sitout"} and rb.type in {"parking", "sitout"}:
        return None
    if ra.type in {"parking", "sitout"} or rb.type in {"parking", "sitout"}:
        other = rb if ra.type in {"parking", "sitout"} else ra
        if other.type in PARAPET_TYPES:
            return ("parapet", 0.5, _effective_space_height(other, floor), ids)
        return ("exterior", (other.wall_thickness_in or ext_default) / 12.0, _effective_space_height(other, floor), ids)
    if ra.type in PARAPET_TYPES and rb.type in PARAPET_TYPES:
        return None
    if ra.type in PARAPET_TYPES or rb.type in PARAPET_TYPES:
        inside = rb if ra.type in PARAPET_TYPES else ra
        return ("exterior", (inside.wall_thickness_in or ext_default) / 12.0, _effective_space_height(inside, floor), ids)
    if pair in OPEN_CONNECTION_PAIRS:
        # Keep open transitions unless user explicitly attached a door or window along that shared edge
        has_explicit_op = any(
            (op.wall in {"E", "W", "N", "S"})
            for op in [*ra.doors, *ra.windows, *rb.doors, *rb.windows]
        )
        _ = has_explicit_op
        return None
    thick_in = min(ra.wall_thickness_in or int_default, rb.wall_thickness_in or int_default)
    return ("interior", thick_in / 12.0, h, ids)


def compile_floor(floor: FloorSpec) -> CompiledFloor:
    bu = floor.built_up_area
    spaces = [] if floor.traced else [s for s in bu.spaces if s.type not in NO_WALL_TYPES and s.floor_material != "grass"]

    compiled_rooms = [
        CompiledRoom(
            id=sp.id,
            name=sp.name,
            type=sp.type,
            x=sp.position.x_ft,
            z=sp.position.z_ft,
            width_ft=sp.size.width_ft,
            length_ft=sp.size.length_ft,
            ceiling_height_ft=_effective_space_height(sp, floor),
            floor_material=sp.floor_material,
            color=sp.color,
            include_in_carpet=sp.include_in_carpet,
            show_label=sp.show_label,
            is_cutout=sp.type == "cutout",
            double_height=sp.double_height,
        )
        for sp in bu.spaces
    ]

    xs = sorted({_round_q(s.position.x_ft) for s in spaces} | {_round_q(s.position.x_ft + s.size.width_ft) for s in spaces})
    zs = sorted({_round_q(s.position.z_ft) for s in spaces} | {_round_q(s.position.z_ft + s.size.length_ft) for s in spaces})

    def cover(px: float, pz: float) -> SpaceSpec | None:
        for s in spaces:
            if (
                s.position.x_ft - 1e-4 <= px <= s.position.x_ft + s.size.width_ft + 1e-4
                and s.position.z_ft - 1e-4 <= pz <= s.position.z_ft + s.size.length_ft + 1e-4
            ):
                return s
        return None

    walls: list[CompiledWall] = []
    openings: list[CompiledOpening] = []

    raw_h: list[tuple[float, float, float, str, float, float, list[str]]] = []
    for z in zs:
        for i in range(len(xs) - 1):
            x1, x2 = xs[i], xs[i + 1]
            if x2 - x1 < 0.25:
                continue
            mx = (x1 + x2) / 2
            above = cover(mx, z - 0.1)
            below = cover(mx, z + 0.1)
            spec = _classify_edge(above, below, floor)
            if spec is None:
                continue
            kind, thick, h, sids = spec
            if (
                raw_h
                and abs(raw_h[-1][0] - z) < 1e-4
                and abs(raw_h[-1][2] - x1) < 1e-4
                and raw_h[-1][3] == kind
                and abs(raw_h[-1][4] - thick) < 1e-4
                and abs(raw_h[-1][5] - h) < 1e-4
                and raw_h[-1][6] == sids
            ):
                prev = raw_h[-1]
                raw_h[-1] = (prev[0], prev[1], x2, prev[3], prev[4], prev[5], prev[6])
            else:
                raw_h.append((z, x1, x2, kind, thick, h, sids))

    for z, x1, x2, kind, thick, h, sids in raw_h:
        if x2 - x1 < 0.5:
            continue
        walls.append(
            CompiledWall(
                id=_short_id("wall"),
                x1=x1,
                z1=z,
                x2=x2,
                z2=z,
                thickness_ft=thick,
                height_ft=h,
                kind=kind,  # type: ignore[arg-type]
                space_ids=sids,
            )
        )

    raw_v: list[tuple[float, float, float, str, float, float, list[str]]] = []
    for x in xs:
        for j in range(len(zs) - 1):
            z1, z2 = zs[j], zs[j + 1]
            if z2 - z1 < 0.25:
                continue
            mz = (z1 + z2) / 2
            left = cover(x - 0.1, mz)
            right = cover(x + 0.1, mz)
            spec = _classify_edge(left, right, floor)
            if spec is None:
                continue
            kind, thick, h, sids = spec
            if (
                raw_v
                and abs(raw_v[-1][0] - x) < 1e-4
                and abs(raw_v[-1][2] - z1) < 1e-4
                and raw_v[-1][3] == kind
                and abs(raw_v[-1][4] - thick) < 1e-4
                and abs(raw_v[-1][5] - h) < 1e-4
                and raw_v[-1][6] == sids
            ):
                prev = raw_v[-1]
                raw_v[-1] = (prev[0], prev[1], z2, prev[3], prev[4], prev[5], prev[6])
            else:
                raw_v.append((x, z1, z2, kind, thick, h, sids))

    for x, z1, z2, kind, thick, h, sids in raw_v:
        if z2 - z1 < 0.5:
            continue
        walls.append(
            CompiledWall(
                id=_short_id("wall"),
                x1=x,
                z1=z1,
                x2=x,
                z2=z2,
                thickness_ft=thick,
                height_ft=h,
                kind=kind,  # type: ignore[arg-type]
                space_ids=sids,
            )
        )

    # Map explicit room-attached doors & windows onto matching compiled wall segments
    def attach_opening(sp: SpaceSpec, side: str, op_id: str, kind: str, offset_ft: float, width_ft: float, height_ft: float, sill_ft: float, swing: str = "in") -> None:
        if side == "N":
            px, pz = sp.position.x_ft + offset_ft, sp.position.z_ft
            horiz = True
        elif side == "S":
            px, pz = sp.position.x_ft + offset_ft, sp.position.z_ft + sp.size.length_ft
            horiz = True
        elif side == "W":
            px, pz = sp.position.x_ft, sp.position.z_ft + offset_ft
            horiz = False
        else:
            px, pz = sp.position.x_ft + sp.size.width_ft, sp.position.z_ft + offset_ft
            horiz = False

        for w in walls:
            if horiz and abs(w.z1 - w.z2) < 1e-3 and abs(w.z1 - pz) < 0.15:
                if w.x1 - 0.1 <= px <= w.x2 + 0.1:
                    openings.append(
                        CompiledOpening(
                            id=op_id,
                            wall_id=w.id,
                            kind=kind,  # type: ignore[arg-type]
                            offset_ft=max(0.0, px - w.x1),
                            width_ft=width_ft,
                            height_ft=height_ft,
                            sill_height_ft=sill_ft,
                            swing=swing,  # type: ignore[arg-type]
                        )
                    )
                    return
            if not horiz and abs(w.x1 - w.x2) < 1e-3 and abs(w.x1 - px) < 0.15:
                if w.z1 - 0.1 <= pz <= w.z2 + 0.1:
                    openings.append(
                        CompiledOpening(
                            id=op_id,
                            wall_id=w.id,
                            kind=kind,  # type: ignore[arg-type]
                            offset_ft=max(0.0, pz - w.z1),
                            width_ft=width_ft,
                            height_ft=height_ft,
                            sill_height_ft=sill_ft,
                            swing=swing,  # type: ignore[arg-type]
                        )
                    )
                    return

    for sp in spaces:
        for d in sp.doors:
            attach_opening(sp, d.wall, d.id, d.kind, d.offset_ft, d.width_ft, d.height_ft, 0.0, d.swing)
        for w in sp.windows:
            attach_opening(sp, w.wall, w.id, w.kind, w.offset_ft, w.width_ft, w.height_ft, w.sill_height_ft)

    # Custom explicit walls (with exact user height & thickness)
    for cw in bu.custom_walls:
        walls.append(
            CompiledWall(
                id=cw.id,
                x1=cw.start.x_ft,
                z1=cw.start.z_ft,
                x2=cw.end.x_ft,
                z2=cw.end.z_ft,
                thickness_ft=cw.thickness_in / 12.0,
                height_ft=cw.height_ft,
                kind=cw.kind,
                color=cw.color,
            )
        )
        for d in cw.doors:
            openings.append(
                CompiledOpening(
                    id=d.id,
                    wall_id=cw.id,
                    kind=d.kind,
                    offset_ft=d.offset_ft,
                    width_ft=d.width_ft,
                    height_ft=d.height_ft,
                    sill_height_ft=0.0,
                    swing=d.swing,
                )
            )
        for w in cw.windows:
            openings.append(
                CompiledOpening(
                    id=w.id,
                    wall_id=cw.id,
                    kind=w.kind,
                    offset_ft=w.offset_ft,
                    width_ft=w.width_ft,
                    height_ft=w.height_ft,
                    sill_height_ft=w.sill_height_ft,
                )
            )

    # Furniture converted from room-relative -> global plot coords
    furniture: list[CompiledFurniture] = []
    for sp in bu.spaces:
        for fn in sp.furniture:
            furniture.append(
                CompiledFurniture(
                    id=fn.id,
                    space_id=sp.id,
                    kind=fn.kind,
                    x=sp.position.x_ft + fn.x_ft,
                    z=sp.position.z_ft + fn.z_ft,
                    width_ft=fn.width_ft,
                    depth_ft=fn.depth_ft,
                    height_ft=fn.height_ft,
                    rotation_deg=fn.rotation_deg,
                    label=fn.label,
                )
            )

    columns = [
        CompiledColumn(
            id=c.id,
            x=c.position.x_ft,
            z=c.position.z_ft,
            width_ft=c.width_in / 12.0,
            depth_ft=c.depth_in / 12.0,
        )
        for c in bu.columns
    ]

    stairs = [
        CompiledStair(
            id=st.id,
            x=st.position.x_ft,
            z=st.position.z_ft,
            width_ft=st.size.width_ft,
            length_ft=st.size.length_ft,
            direction=st.direction,
            style=st.style,
            steps=st.steps,
        )
        for st in bu.stairs
    ]

    return CompiledFloor(
        id=floor.id,
        name=floor.name,
        level_index=floor.level_index,
        default_wall_height_ft=floor.default_wall_height_ft,
        slab_thickness_ft=floor.slab_thickness_ft,
        footprint=bu.footprint,
        rooms=compiled_rooms,
        walls=walls,
        openings=openings,
        stairs=stairs,
        furniture=furniture,
        columns=columns,
    )


def compile_plan(plan: ArchitecturalPlanDocument) -> list[CompiledFloor]:
    return [compile_floor(f) for f in plan.floors]
