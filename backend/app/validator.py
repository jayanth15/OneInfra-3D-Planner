from __future__ import annotations

import math

from .schemas import (
    ArchitecturalPlanDocument,
    FloorSpec,
    SpaceSpec,
    ValidationIssue,
    ValidationReport,
    compute_area_summary,
)

TOL = 0.05

INDIAN_MIN_AREAS: dict[str, tuple[float, str]] = {
    "bedroom": (80.0, "Indian residential bedrooms are typically at least 80 sq.ft (e.g. 9' × 10')."),
    "kitchen": (45.0, "Modular kitchens generally need at least 45 sq.ft."),
    "bathroom": (18.0, "Bathrooms/toilets typically need at least 18 sq.ft (e.g. 4' × 4.5')."),
    "living": (100.0, "Living halls usually need at least 100 sq.ft."),
}

PARAPET_TYPES = {"balcony", "terrace"}
OPEN_AIR_TYPES = {"parking", "sitout", "terrace", "balcony", "cutout"}


def _fmt_ft(val: float) -> str:
    total_in = round(abs(val) * 12)
    ft, inch = divmod(total_in, 12)
    sign = "-" if val < 0 else ""
    if inch == 0:
        return f"{sign}{ft}' 0\""
    return f"{sign}{ft}' {inch}\""


def _rect_overlap(
    ax: float, az: float, aw: float, al: float,
    bx: float, bz: float, bw: float, bl: float,
) -> tuple[float, float]:
    ox = min(ax + aw, bx + bw) - max(ax, bx)
    oz = min(az + al, bz + bl) - max(az, bz)
    return (max(0.0, ox), max(0.0, oz))


def _space_wall_length(sp: SpaceSpec, wall_side: str) -> float:
    return sp.size.width_ft if wall_side in {"N", "S"} else sp.size.length_ft


def _validate_plot_and_road(plan: ArchitecturalPlanDocument, issues: list[ValidationIssue]) -> None:
    p = plan.plot
    computed_plot = p.width_ft * p.length_ft

    if p.total_area_sqft is not None and abs(p.total_area_sqft - computed_plot) > 1.0:
        issues.append(
            ValidationIssue(
                severity="error",
                code="PLOT_AREA_MISMATCH",
                json_path="plot.total_area_sqft",
                message=(
                    f"Declared plot.total_area_sqft ({p.total_area_sqft:,.1f} sq.ft) does not match "
                    f"{_fmt_ft(p.width_ft)} × {_fmt_ft(p.length_ft)} = {computed_plot:,.1f} sq.ft."
                ),
                suggestion=f"Update plot.total_area_sqft to {round(computed_plot, 1)} or omit it to auto-calculate.",
            )
        )

    frontage = p.width_ft if p.road.side in {"N", "S"} else p.length_ft
    if p.road.length_ft <= 0:
        issues.append(
            ValidationIssue(
                severity="error",
                code="ROAD_LENGTH_INVALID",
                json_path="plot.road.length_ft",
                message=f"Road length ({p.road.length_ft} ft) must be greater than 0.",
                suggestion=f"Set plot.road.length_ft to {frontage} ft to span the full {p.road.side} frontage.",
            )
        )
    elif p.road.length_ft + TOL < frontage:
        issues.append(
            ValidationIssue(
                severity="warning",
                code="ROAD_PARTIAL_FRONTAGE",
                json_path="plot.road.length_ft",
                message=(
                    f"Road length ({_fmt_ft(p.road.length_ft)}) is shorter than the plot's "
                    f"{p.road.side} frontage ({_fmt_ft(frontage)})."
                ),
                suggestion="Confirm whether the site has partial road access, or match road.length_ft to frontage.",
            )
        )

    if p.road.width_ft < 12:
        issues.append(
            ValidationIssue(
                severity="warning",
                code="ROAD_NARROW",
                json_path="plot.road.width_ft",
                message=f"Road width ({_fmt_ft(p.road.width_ft)}) is narrow for vehicle turning/car parking.",
                suggestion="Typical Indian residential layout roads are 20–40 ft wide.",
            )
        )

    sb = p.setbacks_ft
    # For east/west roads, front/back run along plot width (X) and left/right
    # along length (Z). Use each setback's own plot axis, not labels alone.
    front_back_total, front_back_span = sb.front + sb.back, (p.width_ft if p.road.side in ("E", "W") else p.length_ft)
    left_right_total, left_right_span = sb.left + sb.right, (p.length_ft if p.road.side in ("E", "W") else p.width_ft)
    if left_right_total >= left_right_span:
        issues.append(
            ValidationIssue(
                severity="error",
                code="SETBACK_EXCEEDS_PLOT",
                json_path="plot.setbacks_ft",
                message=f"Combined left+right setbacks ({left_right_total} ft) exceed their plot axis ({left_right_span} ft).",
                suggestion="Reduce left/right setbacks to leave a buildable envelope.",
            )
        )
    if front_back_total >= front_back_span:
        issues.append(
            ValidationIssue(
                severity="error",
                code="SETBACK_EXCEEDS_PLOT",
                json_path="plot.setbacks_ft",
                message=f"Combined front+back setbacks ({front_back_total} ft) exceed their plot axis ({front_back_span} ft).",
                suggestion="Reduce front/back setbacks to leave a buildable envelope.",
            )
        )


def _validate_openings_on_line(
    openings: list[tuple[str, str, float, float, float, float, str]],
    wall_len: float,
    wall_height: float,
    is_parapet: bool,
    floor_id: str,
    space_id: str | None,
) -> list[ValidationIssue]:
    """Each tuple: (id, kind, offset_ft, width_ft, height_ft, sill_ft, json_path)."""
    out: list[ValidationIssue] = []
    intervals: list[tuple[float, float, str]] = []

    for oid, kind, offset, width, height, sill, path in openings:
        start = offset - width / 2.0
        end = offset + width / 2.0
        is_door = kind in {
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

        if is_parapet and is_door:
            out.append(
                ValidationIssue(
                    severity="error",
                    code="DOOR_ON_PARAPET",
                    floor_id=floor_id,
                    space_id=space_id,
                    json_path=path,
                    message=f"Opening '{oid}' ({kind}) cannot be placed on a low parapet wall ({_fmt_ft(wall_height)} high).",
                    suggestion="Move the door to an interior/exterior full wall or change wall kind.",
                )
            )

        if start < -TOL or end > wall_len + TOL:
            out.append(
                ValidationIssue(
                    severity="error",
                    code="OPENING_OUT_OF_WALL",
                    floor_id=floor_id,
                    space_id=space_id,
                    json_path=path,
                    message=(
                        f"Opening '{oid}' (offset {_fmt_ft(offset)}, width {_fmt_ft(width)}) extends beyond wall length "
                        f"({_fmt_ft(wall_len)})."
                    ),
                    suggestion=f"Keep offset_ft between {round(width / 2, 2)} and {round(max(width / 2, wall_len - width / 2), 2)}.",
                )
            )

        if sill + height > wall_height + TOL:
            out.append(
                ValidationIssue(
                    severity="error",
                    code="OPENING_EXCEEDS_WALL_HEIGHT",
                    floor_id=floor_id,
                    space_id=space_id,
                    json_path=path,
                    message=(
                        f"Opening '{oid}' top ({_fmt_ft(sill + height)} = sill {_fmt_ft(sill)} + height {_fmt_ft(height)}) "
                        f"exceeds wall height ({_fmt_ft(wall_height)})."
                    ),
                    suggestion=f"Reduce sill_height_ft/height_ft so their sum is <= {round(wall_height, 2)} ft.",
                )
            )

        for prev_start, prev_end, prev_id in intervals:
            if min(end, prev_end) - max(start, prev_start) > TOL:
                out.append(
                    ValidationIssue(
                        severity="error",
                        code="OPENING_OVERLAP",
                        floor_id=floor_id,
                        space_id=space_id,
                        json_path=path,
                        message=f"Openings '{prev_id}' and '{oid}' overlap along the same wall.",
                        suggestion="Adjust offset_ft or width_ft so openings do not collide.",
                    )
                )
        intervals.append((start, end, oid))
    return out


def _has_open_void_above(sp: SpaceSpec, upper_floor: FloorSpec) -> bool:
    """True if upper floor has a 'cutout' space covering the space below OR nothing covers it."""
    sx, sz, sw, sl = sp.position.x_ft, sp.position.z_ft, sp.size.width_ft, sp.size.length_ft
    covered_area = 0.0
    for usp in upper_floor.built_up_area.spaces:
        ox, oz = _rect_overlap(sx, sz, sw, sl, usp.position.x_ft, usp.position.z_ft, usp.size.width_ft, usp.size.length_ft)
        if ox > TOL and oz > TOL:
            if usp.type == "cutout":
                covered_area += ox * oz
            else:
                return False
    # Allow if empty void (not covered by upper floor rooms) OR fully covered by cutout
    return True


def _space_names_above(sp: SpaceSpec, upper_floor: FloorSpec) -> list[str]:
    names: list[str] = []
    for usp in upper_floor.built_up_area.spaces:
        if usp.type == "cutout":
            continue
        ox, oz = _rect_overlap(
            sp.position.x_ft, sp.position.z_ft, sp.size.width_ft, sp.size.length_ft,
            usp.position.x_ft, usp.position.z_ft, usp.size.width_ft, usp.size.length_ft,
        )
        if ox > TOL and oz > TOL:
            names.append(usp.name)
    return names


def validate_plan(plan: ArchitecturalPlanDocument) -> ValidationReport:
    issues: list[ValidationIssue] = []
    areas = compute_area_summary(plan)
    _validate_plot_and_road(plan, issues)

    p = plan.plot
    sb = p.setbacks_ft
    # Setback envelope in plot coords
    west, east, north, south = {
        "W": (sb.front, sb.back, sb.left, sb.right),
        "E": (sb.back, sb.front, sb.left, sb.right),
        "N": (sb.left, sb.right, sb.front, sb.back),
        "S": (sb.left, sb.right, sb.back, sb.front),
    }[p.road.side]
    env_left, env_right = west, p.width_ft - east
    env_top, env_bottom = north, p.length_ft - south

    seen_floor_ids: set[str] = set()
    sorted_floors = list(enumerate(plan.floors))

    for f_idx, floor in sorted_floors:
        fp_path = f"floors[{f_idx}]"
        if floor.id in seen_floor_ids:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="DUPLICATE_FLOOR_ID",
                    floor_id=floor.id,
                    json_path=f"{fp_path}.id",
                    message=f"Duplicate floor id '{floor.id}'.",
                    suggestion="Give every floor a unique id (e.g. 'ground', 'first', 'second').",
                )
            )
        seen_floor_ids.add(floor.id)

        if floor.default_wall_height_ft < 7.0:
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="FLOOR_HEIGHT_TOO_LOW",
                    floor_id=floor.id,
                    json_path=f"{fp_path}.default_wall_height_ft",
                    message=f"{floor.name} default_wall_height_ft ({_fmt_ft(floor.default_wall_height_ft)}) is below habitable minimum (7' 0\").",
                    suggestion="Set default_wall_height_ft to 9.5–10.5 ft (standard Indian slab-to-slab height).",
                )
            )
        elif floor.default_wall_height_ft < 8.5:
            issues.append(
                ValidationIssue(
                    severity="warning",
                    code="FLOOR_HEIGHT_LOW",
                    floor_id=floor.id,
                    json_path=f"{fp_path}.default_wall_height_ft",
                    message=f"{floor.name} ceiling height ({_fmt_ft(floor.default_wall_height_ft)}) is lower than standard Indian residential height (9' 6\"–10' 6\").",
                )
            )

        bu = floor.built_up_area
        fp = bu.footprint
        bu_path = f"{fp_path}.built_up_area"

        # Footprint inside plot
        if (
            fp.x_ft < -TOL
            or fp.z_ft < -TOL
            or fp.x_ft + fp.width_ft > p.width_ft + TOL
            or fp.z_ft + fp.length_ft > p.length_ft + TOL
        ):
            issues.append(
                ValidationIssue(
                    severity="error",
                    code="FOOTPRINT_OUT_OF_PLOT",
                    floor_id=floor.id,
                    json_path=f"{bu_path}.footprint",
                    message=(
                        f"{floor.name} built-up footprint ({_fmt_ft(fp.x_ft)}..{_fmt_ft(fp.x_ft + fp.width_ft)}, "
                        f"{_fmt_ft(fp.z_ft)}..{_fmt_ft(fp.z_ft + fp.length_ft)}) extends outside the plot "
                        f"({_fmt_ft(p.width_ft)} × {_fmt_ft(p.length_ft)})."
                    ),
                    suggestion="Adjust footprint x_ft/z_ft/width_ft/length_ft to fit within plot dimensions.",
                )
            )

        # Setback compliance
        if env_left < env_right and env_top < env_bottom:
            encroach: list[str] = []
            if fp.x_ft < env_left - TOL:
                encroach.append(f"West by {_fmt_ft(env_left - fp.x_ft)}")
            if fp.x_ft + fp.width_ft > env_right + TOL:
                encroach.append(f"East by {_fmt_ft(fp.x_ft + fp.width_ft - env_right)}")
            if fp.z_ft < env_top - TOL:
                encroach.append(f"North by {_fmt_ft(env_top - fp.z_ft)}")
            if fp.z_ft + fp.length_ft > env_bottom + TOL:
                encroach.append(f"South by {_fmt_ft(fp.z_ft + fp.length_ft - env_bottom)}")
            if encroach:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="SETBACK_VIOLATION",
                        floor_id=floor.id,
                        json_path=f"{bu_path}.footprint",
                        message=f"{floor.name} footprint encroaches into declared setbacks ({', '.join(encroach)}).",
                        suggestion="Adjust footprint position/size or update plot.setbacks_ft.",
                    )
                )

        # Declared target built-up drift check
        fs = areas.floors[f_idx]
        if bu.target_sqft is not None and fs.built_up_sqft > 0:
            drift = abs(fs.built_up_sqft - bu.target_sqft) / max(1.0, bu.target_sqft)
            if drift > 0.08:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="BUILTUP_TARGET_DRIFT",
                        floor_id=floor.id,
                        json_path=f"{bu_path}.target_sqft",
                        message=(
                            f"{floor.name} computed built-up ({fs.built_up_sqft:,.1f} sq.ft) differs from declared "
                            f"target_sqft ({bu.target_sqft:,.1f} sq.ft) by {drift * 100:.1f}%."
                        ),
                        suggestion=f"Adjust rooms or update built_up_area.target_sqft to ~{round(fs.built_up_sqft)}.",
                    )
                )

        upper_floor = plan.floors[f_idx + 1] if f_idx + 1 < len(plan.floors) else None
        lower_floor = plan.floors[f_idx - 1] if f_idx > 0 else None

        # Cantilever check vs lower floor
        if lower_floor is not None:
            lfp = lower_floor.built_up_area.footprint
            max_cant = max(
                lfp.x_ft - fp.x_ft,
                (fp.x_ft + fp.width_ft) - (lfp.x_ft + lfp.width_ft),
                lfp.z_ft - fp.z_ft,
                (fp.z_ft + fp.length_ft) - (lfp.z_ft + lfp.length_ft),
            )
            if max_cant > 3.5 + TOL:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="EXCESS_CANTILEVER",
                        floor_id=floor.id,
                        json_path=f"{bu_path}.footprint",
                        message=f"{floor.name} cantilevers {_fmt_ft(max_cant)} beyond {lower_floor.name} footprint (> 3' 6\" typical limit).",
                        suggestion="Add supporting RCC columns below or reduce the overhang.",
                    )
                )

        # Space-level checks
        seen_space_ids: set[str] = set()
        for s_idx, sp in enumerate(bu.spaces):
            sp_path = f"{bu_path}.spaces[{s_idx}]"
            if sp.id in seen_space_ids:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="DUPLICATE_SPACE_ID",
                        floor_id=floor.id,
                        space_id=sp.id,
                        json_path=f"{sp_path}.id",
                        message=f"Duplicate space id '{sp.id}' on {floor.name}.",
                    )
                )
            seen_space_ids.add(sp.id)

            sx, sz, sw, sl = sp.position.x_ft, sp.position.z_ft, sp.size.width_ft, sp.size.length_ft
            calc_area = sw * sl

            # Declared area check
            if sp.area_sqft is not None and abs(sp.area_sqft - calc_area) > 1.0:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="SPACE_AREA_MISMATCH",
                        floor_id=floor.id,
                        space_id=sp.id,
                        json_path=f"{sp_path}.area_sqft",
                        message=(
                            f"'{sp.name}' declared area_sqft ({sp.area_sqft:,.1f}) does not match "
                            f"{_fmt_ft(sw)} × {_fmt_ft(sl)} = {calc_area:,.1f} sq.ft."
                        ),
                        suggestion=f"Update area_sqft to {round(calc_area, 1)} or omit it.",
                    )
                )

            # Bounds vs footprint & plot
            if (
                sx < -TOL
                or sz < -TOL
                or sx + sw > p.width_ft + TOL
                or sz + sl > p.length_ft + TOL
            ):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="SPACE_OUT_OF_PLOT",
                        floor_id=floor.id,
                        space_id=sp.id,
                        json_path=f"{sp_path}.position",
                        message=f"'{sp.name}' extends outside plot boundaries ({_fmt_ft(p.width_ft)} × {_fmt_ft(p.length_ft)}).",
                        suggestion="Shift position or shrink size so the space fits inside the plot.",
                    )
                )
            elif (
                sx < fp.x_ft - TOL
                or sz < fp.z_ft - TOL
                or sx + sw > fp.x_ft + fp.width_ft + TOL
                or sz + sl > fp.z_ft + fp.length_ft + TOL
            ):
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="SPACE_OUT_OF_FOOTPRINT",
                        floor_id=floor.id,
                        space_id=sp.id,
                        json_path=f"{sp_path}.position",
                        message=f"'{sp.name}' extends outside {floor.name}'s built_up_area.footprint.",
                        suggestion="Expand built_up_area.footprint or adjust the space position/size.",
                    )
                )

            # Minimum Indian room area advisory
            min_rule = INDIAN_MIN_AREAS.get(sp.type)
            if min_rule and calc_area < min_rule[0]:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="SPACE_TOO_SMALL",
                        floor_id=floor.id,
                        space_id=sp.id,
                        json_path=f"{sp_path}.size",
                        message=f"'{sp.name}' is {calc_area:,.1f} sq.ft — smaller than typical Indian minimum ({min_rule[0]:.0f} sq.ft).",
                        suggestion=min_rule[1],
                    )
                )

            if sp.type == "passage" and min(sw, sl) < 2.5:
                issues.append(
                    ValidationIssue(
                        severity="warning",
                        code="PASSAGE_TOO_NARROW",
                        floor_id=floor.id,
                        space_id=sp.id,
                        json_path=f"{sp_path}.size",
                        message=f"Passage '{sp.name}' clear width ({_fmt_ft(min(sw, sl))}) is narrower than 2' 6\".",
                    )
                )

            # --- CRITICAL: Wall / Ceiling Height vs Floor Height & Upper Slab ---
            sp_h = sp.ceiling_height_ft if sp.ceiling_height_ft is not None else floor.default_wall_height_ft
            if sp.ceiling_height_ft is not None:
                if sp.ceiling_height_ft > floor.default_wall_height_ft + TOL:
                    if upper_floor is not None:
                        above_names = _space_names_above(sp, upper_floor)
                        if sp.double_height and _has_open_void_above(sp, upper_floor):
                            pass  # Intentional valid double-height room!
                        else:
                            collision_detail = (
                                f"and collides with {', '.join(repr(n) for n in above_names)} on {upper_floor.name}"
                                if above_names
                                else f"and punctures {upper_floor.name}'s slab at {_fmt_ft(floor.default_wall_height_ft + floor.slab_thickness_ft)}"
                            )
                            issues.append(
                                ValidationIssue(
                                    severity="error",
                                    code="HEIGHT_SLAB_COLLISION",
                                    floor_id=floor.id,
                                    space_id=sp.id,
                                    json_path=f"{sp_path}.ceiling_height_ft",
                                    message=(
                                        f"'{sp.name}' height ({_fmt_ft(sp.ceiling_height_ft)}) exceeds {floor.name} height "
                                        f"({_fmt_ft(floor.default_wall_height_ft)}) {collision_detail}."
                                    ),
                                    suggestion=(
                                        f"Set ceiling_height_ft <= {floor.default_wall_height_ft}, raise {floor.name} "
                                        f"default_wall_height_ft, or set double_height: true with an empty/cutout void above."
                                    ),
                                )
                            )
                    else:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="MIXED_CEILING_HEIGHT",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{sp_path}.ceiling_height_ft",
                                message=(
                                    f"'{sp.name}' height ({_fmt_ft(sp.ceiling_height_ft)}) differs from {floor.name} "
                                    f"default_wall_height_ft ({_fmt_ft(floor.default_wall_height_ft)})."
                                ),
                                suggestion="Allowed on top floor as a raised ceiling, otherwise align heights for a flat slab.",
                            )
                        )
                elif sp.ceiling_height_ft < floor.default_wall_height_ft - TOL and sp.type not in PARAPET_TYPES:
                    if sp.ceiling_height_ft < 7.0:
                        issues.append(
                            ValidationIssue(
                                severity="error",
                                code="ROOM_HEIGHT_TOO_LOW",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{sp_path}.ceiling_height_ft",
                                message=f"'{sp.name}' height ({_fmt_ft(sp.ceiling_height_ft)}) is below habitable minimum (7' 0\").",
                            )
                        )
                    else:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="MIXED_CEILING_HEIGHT",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{sp_path}.ceiling_height_ft",
                                message=(
                                    f"'{sp.name}' ceiling ({_fmt_ft(sp.ceiling_height_ft)}) is lower than {floor.name} "
                                    f"default ({_fmt_ft(floor.default_wall_height_ft)}) — creates a false ceiling / sunken slab step."
                                ),
                            )
                        )

            # Doors & Windows attached to this space (grouped per side)
            is_parapet = sp.type in PARAPET_TYPES
            effective_wall_h = 3.5 if is_parapet and sp.ceiling_height_ft is None else sp_h
            for side in ("N", "S", "E", "W"):
                wall_len = _space_wall_length(sp, side)
                wall_ops: list[tuple[str, str, float, float, float, float, str]] = []
                for d_idx, d in enumerate(sp.doors):
                    if d.wall == side:
                        wall_ops.append((d.id, d.kind, d.offset_ft, d.width_ft, d.height_ft, 0.0, f"{sp_path}.doors[{d_idx}]"))
                for w_idx, w in enumerate(sp.windows):
                    if w.wall == side:
                        wall_ops.append((w.id, w.kind, w.offset_ft, w.width_ft, w.height_ft, w.sill_height_ft, f"{sp_path}.windows[{w_idx}]"))
                if wall_ops:
                    issues.extend(_validate_openings_on_line(wall_ops, wall_len, effective_wall_h, is_parapet, floor.id, sp.id))

            # Furniture bounds relative to parent space
            for fn_idx, fn in enumerate(sp.furniture):
                rot = abs(fn.rotation_deg % 180)
                eff_w = fn.depth_ft if 45 < rot < 135 else fn.width_ft
                eff_d = fn.width_ft if 45 < rot < 135 else fn.depth_ft
                if (
                    fn.x_ft - eff_w / 2 < -0.25
                    or fn.z_ft - eff_d / 2 < -0.25
                    or fn.x_ft + eff_w / 2 > sw + 0.25
                    or fn.z_ft + eff_d / 2 > sl + 0.25
                ):
                    issues.append(
                        ValidationIssue(
                            severity="warning",
                            code="FURNITURE_OUT_OF_SPACE",
                            floor_id=floor.id,
                            space_id=sp.id,
                            json_path=f"{sp_path}.furniture[{fn_idx}]",
                            message=f"Furniture '{fn.id}' ({fn.kind}) extends outside '{sp.name}' ({_fmt_ft(sw)} × {_fmt_ft(sl)}).",
                            suggestion="Adjust furniture x_ft/z_ft (relative to space top-left) or dimensions.",
                        )
                    )

            # Pairwise overlaps with later spaces on same floor
            for j in range(s_idx + 1, len(bu.spaces)):
                other = bu.spaces[j]
                ox, oz = _rect_overlap(
                    sx, sz, sw, sl,
                    other.position.x_ft, other.position.z_ft, other.size.width_ft, other.size.length_ft,
                )
                if ox > TOL and oz > TOL:
                    issues.append(
                        ValidationIssue(
                            severity="error",
                            code="SPACE_OVERLAP",
                            floor_id=floor.id,
                            space_id=sp.id,
                            json_path=f"{sp_path}.position",
                            message=(
                                f"'{sp.name}' overlaps with '{other.name}' by "
                                f"{_fmt_ft(ox)} × {_fmt_ft(oz)} ({ox * oz:,.1f} sq.ft)."
                            ),
                            suggestion="Adjust position or size so spaces do not overlap.",
                        )
                    )

        # Custom wall checks (height vs slab + openings)
        for cw_idx, cw in enumerate(bu.custom_walls):
            cw_path = f"{bu_path}.custom_walls[{cw_idx}]"
            cw_len = math.hypot(cw.end.x_ft - cw.start.x_ft, cw.end.z_ft - cw.start.z_ft)
            if cw_len < 0.25:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="WALL_ZERO_LENGTH",
                        floor_id=floor.id,
                        json_path=cw_path,
                        message=f"Custom wall '{cw.id}' has length < 3\".",
                    )
                )
                continue
            if upper_floor is not None and cw.height_ft > floor.default_wall_height_ft + TOL:
                issues.append(
                    ValidationIssue(
                        severity="error",
                        code="HEIGHT_SLAB_COLLISION",
                        floor_id=floor.id,
                        json_path=f"{cw_path}.height_ft",
                        message=(
                            f"Custom wall '{cw.id}' height ({_fmt_ft(cw.height_ft)}) exceeds {floor.name} height "
                            f"({_fmt_ft(floor.default_wall_height_ft)}) and collides with {upper_floor.name} slab."
                        ),
                        suggestion=f"Reduce wall height_ft to <= {floor.default_wall_height_ft}.",
                    )
                )
            wall_ops = [
                (d.id, d.kind, d.offset_ft, d.width_ft, d.height_ft, 0.0, f"{cw_path}.doors[{i}]")
                for i, d in enumerate(cw.doors)
            ] + [
                (w.id, w.kind, w.offset_ft, w.width_ft, w.height_ft, w.sill_height_ft, f"{cw_path}.windows[{i}]")
                for i, w in enumerate(cw.windows)
            ]
            if wall_ops:
                issues.extend(
                    _validate_openings_on_line(wall_ops, cw_len, cw.height_ft, cw.kind == "parapet", floor.id, None)
                )

        # Category 8 & 9: Non-architect guardrails (connectivity, exterior-only windows, ventilation)
        if floor.traced:
            if not bu.custom_walls or any(s.doors or s.windows for s in bu.spaces):
                issues.append(ValidationIssue(
                    severity="error", code="TRACE_WALLS_REQUIRED", floor_id=floor.id,
                    json_path=bu_path,
                    message="Supply traced walls and attach all openings to walls, never to room labels.",
                ))
            issues.append(ValidationIssue(
                severity="warning", code="TRACE_REVIEW", floor_id=floor.id,
                json_path=bu_path,
                message="Compare against the drawing. Room connectivity and ventilation require manual review.",
            ))
        elif len(bu.spaces) >= 2:
            open_pairs = {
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

            def _space_at_point(px: float, pz: float, ignore_id: str) -> SpaceSpec | None:
                for cand in bu.spaces:
                    if cand.id == ignore_id or cand.type == "cutout" or cand.floor_material == "grass":
                        continue
                    if (
                        cand.position.x_ft - 0.05 <= px <= cand.position.x_ft + cand.size.width_ft + 0.05
                        and cand.position.z_ft - 0.05 <= pz <= cand.position.z_ft + cand.size.length_ft + 0.05
                    ):
                        return cand
                return None

            def _point_outside_wall(sp_ref: SpaceSpec, side: str, offset_ft: float, dist: float = 0.35) -> tuple[float, float]:
                if side == "N":
                    return (sp_ref.position.x_ft + offset_ft, sp_ref.position.z_ft - dist)
                if side == "S":
                    return (sp_ref.position.x_ft + offset_ft, sp_ref.position.z_ft + sp_ref.size.length_ft + dist)
                if side == "W":
                    return (sp_ref.position.x_ft - dist, sp_ref.position.z_ft + offset_ft)
                return (sp_ref.position.x_ft + sp_ref.size.width_ft + dist, sp_ref.position.z_ft + offset_ft)

            # Track doors that open INTO a neighboring room so both sides count as connected
            connected_by_neighbor_door: set[str] = set()
            for sp in bu.spaces:
                for d in sp.doors:
                    px, pz = _point_outside_wall(sp, d.wall, d.offset_ft, 0.35)
                    nbr = _space_at_point(px, pz, sp.id)
                    if nbr is not None:
                        connected_by_neighbor_door.add(nbr.id)

            enclosed_check_types = {"bedroom", "bathroom", "kitchen", "pooja", "study", "store", "utility"}
            vent_required_types = {"bedroom", "kitchen", "bathroom"}

            for s_idx, sp in enumerate(bu.spaces):
                sp_path = f"{bu_path}.spaces[{s_idx}]"
                if sp.type == "cutout" or sp.floor_material == "grass":
                    continue

                # Window on shared interior wall check
                for w_idx, w in enumerate(sp.windows):
                    px, pz = _point_outside_wall(sp, w.wall, w.offset_ft, 0.35)
                    nbr = _space_at_point(px, pz, sp.id)
                    if nbr is not None and nbr.type not in OPEN_AIR_TYPES:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="WINDOW_ON_INTERIOR_WALL",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{sp_path}.windows[{w_idx}]",
                                message=(
                                    f"Window '{w.id}' on '{sp.name}' ({w.wall} wall) faces interior room '{nbr.name}' "
                                    f"instead of open setback/exterior."
                                ),
                                suggestion="Move this window to an exterior wall facing a setback, road, or balcony.",
                            )
                        )

                # Reachability / door connectivity check
                if sp.type in enclosed_check_types:
                    has_own_door = len(sp.doors) > 0
                    has_nbr_door = sp.id in connected_by_neighbor_door
                    has_open_transition = False
                    if not has_own_door and not has_nbr_door:
                        for other in bu.spaces:
                            if other.id == sp.id:
                                continue
                            if frozenset({sp.type, other.type}) not in open_pairs:
                                continue
                            # Check shared edge (touching along X or Z with overlap > 1.5 ft)
                            touch_x = (
                                abs((sp.position.x_ft + sp.size.width_ft) - other.position.x_ft) < 0.2
                                or abs((other.position.x_ft + other.size.width_ft) - sp.position.x_ft) < 0.2
                            )
                            ov_z = min(sp.position.z_ft + sp.size.length_ft, other.position.z_ft + other.size.length_ft) - max(sp.position.z_ft, other.position.z_ft)
                            touch_z = (
                                abs((sp.position.z_ft + sp.size.length_ft) - other.position.z_ft) < 0.2
                                or abs((other.position.z_ft + other.size.length_ft) - sp.position.z_ft) < 0.2
                            )
                            ov_x = min(sp.position.x_ft + sp.size.width_ft, other.position.x_ft + other.size.width_ft) - max(sp.position.x_ft, other.position.x_ft)
                            if (touch_x and ov_z > 1.5) or (touch_z and ov_x > 1.5):
                                has_open_transition = True
                                break
                    if not has_own_door and not has_nbr_door and not has_open_transition:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="ROOM_UNREACHABLE",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{sp_path}.doors",
                                message=f"'{sp.name}' has no door or open entry connecting it to the rest of {floor.name}.",
                                suggestion="Add a door on a wall facing a passage, living/dining hall, or adjacent room.",
                            )
                        )

                # Exterior ventilation advisory
                if sp.type in vent_required_types:
                    has_light = len(sp.windows) > 0 or any(
                        d.kind in {"sliding_door", "bifold_door", "french_door"} for d in sp.doors
                    )
                    if not has_light:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="MISSING_VENTILATION",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{sp_path}.windows",
                                message=f"'{sp.name}' ({sp.type}) has no window, ventilator, or sliding glass door.",
                                suggestion="Add a window (or ventilator for bathrooms) on an exterior wall for daylight & airflow.",
                            )
                        )

        # Multi-floor alignment checks vs lower floor
        if lower_floor is not None:
            # 1. Staircase vertical continuity
            if lower_floor.built_up_area.stairs:
                for l_st in lower_floor.built_up_area.stairs:
                    matched = any(
                        math.hypot(u_st.position.x_ft - l_st.position.x_ft, u_st.position.z_ft - l_st.position.z_ft) <= 1.5
                        for u_st in bu.stairs
                    ) or any(
                        sp.type == "cutout"
                        and sp.position.x_ft <= l_st.position.x_ft + TOL
                        and sp.position.z_ft <= l_st.position.z_ft + TOL
                        and sp.position.x_ft + sp.size.width_ft >= l_st.position.x_ft + l_st.size.width_ft - TOL
                        and sp.position.z_ft + sp.size.length_ft >= l_st.position.z_ft + l_st.size.length_ft - TOL
                        for sp in bu.spaces
                    )
                    if not matched:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="STAIR_MISALIGNED",
                                floor_id=floor.id,
                                json_path=f"{bu_path}.stairs",
                                message=(
                                    f"{floor.name} has no staircase landing aligned with {lower_floor.name} "
                                    f"stair '{l_st.id}' at ({l_st.position.x_ft}', {l_st.position.z_ft}')."
                                ),
                                suggestion="Align stairs vertically at identical (x_ft, z_ft) coordinates across floors.",
                            )
                        )

            # 2. Plumbing/Vastu warning: bathroom directly above pooja or kitchen
            for sp in bu.spaces:
                if sp.type != "bathroom":
                    continue
                for lsp in lower_floor.built_up_area.spaces:
                    if lsp.type not in {"pooja", "kitchen"}:
                        continue
                    ox, oz = _rect_overlap(
                        sp.position.x_ft, sp.position.z_ft, sp.size.width_ft, sp.size.length_ft,
                        lsp.position.x_ft, lsp.position.z_ft, lsp.size.width_ft, lsp.size.length_ft,
                    )
                    if ox > 0.5 and oz > 0.5:
                        issues.append(
                            ValidationIssue(
                                severity="warning",
                                code="WET_AREA_VASTU_ALERT",
                                floor_id=floor.id,
                                space_id=sp.id,
                                json_path=f"{bu_path}.spaces",
                                message=(
                                    f"{floor.name} bathroom '{sp.name}' overlaps directly above "
                                    f"{lower_floor.name} {lsp.type} '{lsp.name}'."
                                ),
                                suggestion="Consider shifting wet areas off Pooja/Kitchen stacks for plumbing and Vastu.",
                            )
                        )

    error_count = sum(1 for i in issues if i.severity == "error")
    warning_count = sum(1 for i in issues if i.severity == "warning")
    return ValidationReport(
        valid=error_count == 0,
        error_count=error_count,
        warning_count=warning_count,
        issues=issues,
        areas=areas,
    )
