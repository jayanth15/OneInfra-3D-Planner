from __future__ import annotations

import re
import threading
import uuid
from typing import Any, Literal

from mcp.server.mcpserver import MCPServer
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from .config import settings
from .database import create_db_and_tables, engine
from .dxf_export import export_plan_to_dxf
from .events import plan_events
from .models import Project, utcnow
from .plan_ops import (
    ROOM_DEFAULTS,
    AnchorKind,
    auto_fix_plan,
    auto_furnish_space,
    build_empty_plan,
    clone_floor_spec,
    compute_plan_analysis,
    find_free_position,
    generate_column_grid,
    render_floor_ascii_map,
    reset_plan_floors,
    resolve_anchor_position,
    resolve_relative_position,
    rotate_plan,
    round_half,
    round_quarter,
    short_id,
)
from .schemas import (
    ArchitecturalPlanDocument,
    BrandingConfig,
    ColumnSpec,
    CustomWallSpec,
    DoorKind,
    DoorSpec,
    Facing,
    FloorMaterial,
    FloorSpec,
    FurnitureKind,
    Position2D,
    RoomType,
    Side,
    Size2D,
    SpaceFurniture,
    SpaceSpec,
    StairSpec,
    StairStyle,
    WallKind,
    WindowKind,
    WindowSpec,
    compute_area_summary,
)
from .validator import validate_plan

MCP_TOOL_NAMES = [
    "init_plan",
    "list_projects",
    "get_plan",
    "update_plot_or_floor",
    "rotate_building",
    "reset_floor_or_plan",
    "upsert_rooms",
    "delete_room",
    "set_openings",
    "add_custom_wall",
    "set_stairs_and_columns",
    "furnish_rooms",
    "clone_floor",
    "remove_floor",
    "validate_and_fix_plan",
    "publish_plan",
    "set_branding",
]

mcp_server = MCPServer(
    name="oneinfra-3d-planner",
    title="OneInfra 3D Architectural Planner MCP",
    instructions=(
        "For a hand sketch or architect drawing, transcribe the supplied design using import_drawing_draft. "
        "Ask about unclear scale, units, orientation, dimensions and heights before importing. "
        "Do not invent geometry, auto-fix, reset or publish a trace. Stage furniture separately. "
        "Only for explicitly requested new designs without a drawing: "
        "Every edit saves directly to the live studio database and automatically compiles into both 2D blueprints "
        "and interactive 3D walkthroughs. Workflow: call `init_plan` first, then `upsert_rooms` (prefer `anchor` or "
        "`relative_to` so rooms snap flush without overlapping), then `set_openings` (doors on interior/entry walls, "
        "windows on exterior walls only), `set_stairs_and_columns`, `furnish_rooms`, `clone_floor` for upper floors, "
        "and `validate_and_fix_plan` until error_count == 0. "
        "Confirm ambiguous units. Pass wall thicknesses in INCHES and "
        "all lengths/heights in FEET."
    ),
)


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return cleaned[:90] or f"plan-{uuid.uuid4().hex[:6]}"


def _unique_slug(session: Session, desired: str) -> str:
    base = _slugify(desired)
    candidate = base
    suffix = 2
    while session.exec(select(Project.id).where(Project.slug == candidate)).first() is not None:
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


def _studio_urls(slug: str) -> dict[str, str]:
    base = settings.public_app_url.rstrip("/")
    return {
        "studio_url": f"{base}/admin/projects/{slug}",
        "viewer_url": f"{base}/view/{slug}",
    }


_SLUG_LOCKS_GUARD = threading.Lock()
_SLUG_LOCKS: dict[str, threading.RLock] = {}


def slug_write_lock(slug: str) -> threading.RLock:
    """Serialize mutating tool calls per project slug so parallel AI tool calls never clobber each other."""
    with _SLUG_LOCKS_GUARD:
        lock = _SLUG_LOCKS.get(slug)
        if lock is None:
            lock = threading.RLock()
            _SLUG_LOCKS[slug] = lock
        return lock


def _load_project_and_plan(session: Session, slug: str) -> tuple[Project, ArchitecturalPlanDocument]:
    project = session.exec(select(Project).where(Project.slug == slug)).first()
    if project is None:
        raise ValueError(f"Project '{slug}' not found. Call list_projects to see available slugs.")
    plan = ArchitecturalPlanDocument.model_validate(project.plan_data)
    return project, plan


def _save_project_plan(
    session: Session,
    project: Project,
    plan: ArchitecturalPlanDocument,
    *,
    source: str = "mcp",
) -> dict[str, Any]:
    # Re-validate full document before committing so in-place mutations can never corrupt SQLite.
    plan = ArchitecturalPlanDocument.model_validate(plan.model_dump())
    summary = compute_area_summary(plan)
    report = validate_plan(plan)
    project.plan_data = plan.model_dump()
    project.facing = plan.plot.facing
    project.plot_width_ft = plan.plot.width_ft
    project.plot_depth_ft = plan.plot.length_ft
    project.floor_count = len(plan.floors)
    project.total_carpet_sqft = summary.total_carpet_sqft
    project.total_builtup_sqft = summary.total_built_up_sqft
    project.updated_at = utcnow()
    session.add(project)
    session.commit()
    session.refresh(project)

    plan_events.publish(
        project.slug,
        {
            "type": "plan_updated",
            "slug": project.slug,
            "source": source,
            "updated_at": project.updated_at.isoformat(),
        },
    )

    return {
        "slug": project.slug,
        "title": project.title,
        "status": project.status,
        **_studio_urls(project.slug),
        "areas": summary.model_dump(),
        "validation": {
            "valid": report.valid,
            "error_count": report.error_count,
            "warning_count": report.warning_count,
            "issues": [i.model_dump() for i in report.issues],
        },
    }


def _find_floor(plan: ArchitecturalPlanDocument, floor_id: str) -> FloorSpec:
    for f in plan.floors:
        if f.id == floor_id or f.name.lower() == floor_id.lower():
            return f
    available = [f.id for f in plan.floors]
    raise ValueError(f"Floor '{floor_id}' not found. Available floors: {available}")


class RoomUpsertInput(BaseModel):
    id: str | None = Field(default=None, description="Optional stable ID (auto-generated if omitted; pass existing ID to update)")
    name: str = Field(description="Human-readable room name, e.g. 'Living Hall', 'Master Bedroom', 'Modular Kitchen'")
    type: RoomType = Field(default="custom")
    width_ft: float = Field(gt=0.5, description="Room width along West-East (X) in feet")
    length_ft: float = Field(gt=0.5, description="Room length along North-South (Z) in feet")
    x_ft: float | None = Field(default=None, description="Exact West->East position in feet (optional if using anchor/relative_to/auto_place)")
    z_ft: float | None = Field(default=None, description="Exact North->South position in feet (optional if using anchor/relative_to/auto_place)")
    anchor: AnchorKind | None = Field(default=None, description="Snap flush to a footprint corner/edge: NW, N, NE, W, CENTER, E, SW, S, SE")
    relative_to_space_id: str | None = Field(default=None, description="Existing space ID on this floor to place flush next to")
    relative_side: Side | None = Field(default=None, description="Side of relative_to_space_id to attach to: N, S, E, W")
    relative_align: Literal["start", "center", "end"] = Field(default="start", description="Alignment along the shared edge")
    auto_place: bool = Field(default=False, description="If true and no coordinates given, automatically find the first non-overlapping spot")
    ceiling_height_ft: float | None = Field(default=None, description="Optional ceiling/wall height override in feet")
    wall_thickness_in: float | None = Field(default=None, description="Optional wall thickness override in inches")
    double_height: bool = Field(default=False, description="True for double-height spaces (requires cutout/open void above)")
    floor_material: FloorMaterial | None = Field(default=None)
    include_in_carpet: bool | None = Field(default=None)


class OpeningInput(BaseModel):
    space_id: str = Field(description="ID of the space this door or window belongs to")
    opening_category: Literal["door", "window"] = Field(description="'door' or 'window'")
    wall: Side = Field(description="Wall side of the space: N, S, E, or W")
    kind: str | None = Field(
        default=None,
        description="Door: door|open_door|double_door|open_double_door|sliding_door|bifold_door|pocket_door|french_door|pivot_door|arch. Window: window|french_window|ventilator",
    )
    position: Literal["left", "center", "right"] | None = Field(default="center", description="Shortcut along wall; ignored if offset_ft is set")
    offset_ft: float | None = Field(default=None, description="Exact center offset from wall start in feet")
    width_ft: float | None = Field(default=None)
    height_ft: float | None = Field(default=None)
    sill_height_ft: float | None = Field(default=None, description="Window sill height in feet (e.g. 3.0 standard, 6.0 ventilator, 0 french_window)")
    swing: Literal["in", "out", "left", "right"] = "in"


class FurnitureInput(BaseModel):
    space_id: str
    kind: FurnitureKind
    x_ft: float | None = Field(default=None, description="Room-relative X in feet (defaults to room center)")
    z_ft: float | None = Field(default=None, description="Room-relative Z in feet (defaults to room center)")
    width_ft: float | None = None
    depth_ft: float | None = None
    height_ft: float | None = None
    mount_height_ft: float | None = Field(
        default=None,
        description="Height above floor in feet for wall/ceiling-mounted items (e.g. 7.5 for ac_split, 8.8 for ceiling_fan)",
    )
    rotation_deg: float = 0.0
    label: str | None = None


@mcp_server.tool()
def import_drawing_draft(title: str, plan: ArchitecturalPlanDocument, bhk_label: str = "") -> dict[str, Any]:
    """Save a NEW draft after reading the user's drawing and resolving unclear measurements.

    Use feet from NW (+X east, +Z south), inches for wall thickness. Supply every
    wall once in custom_walls with opening centre offsets measured from its start.
    Spaces describe room extents, never implied partitions. Supply explicit site,
    floor and opening dimensions. Never include private drawing paths in notes.
    Return the validation report for comparison with the original before publication.
    """
    def require(obj: BaseModel, *fields: str) -> None:
        missing = sorted(set(fields) - obj.model_fields_set)
        if missing:
            raise ValueError(f"Confirm {type(obj).__name__}: {', '.join(missing)} before tracing.")

    if len(title.strip()) < 2:
        raise ValueError("Supply a project title.")
    require(plan.plot, "facing", "road", "setbacks_ft", "boundary_wall_height_ft")
    require(plan.plot.road, "side", "width_ft", "length_ft")
    require(plan.plot.setbacks_ft, "front", "back", "left", "right")
    plan = plan.model_copy(deep=True)
    for floor in plan.floors:
        require(floor, "default_wall_height_ft", "slab_thickness_ft")
        floor.traced = True
        area = floor.built_up_area
        if not area.spaces or not area.custom_walls or any(s.doors or s.windows for s in area.spaces):
            raise ValueError("Supply spaces and explicit walls. Attach openings only to walls.")
        for column in area.columns:
            require(column, "width_in", "depth_in")
        for stair in area.stairs:
            require(stair, "direction", "steps", "style")
        ids = set()
        for wall in area.custom_walls:
            require(wall, "kind", "height_ft", "thickness_in")
            for item in [wall, *wall.doors, *wall.windows]:
                if item.id in ids:
                    raise ValueError(f"Duplicate wall or opening ID: {item.id}")
                ids.add(item.id)
            for door in wall.doors:
                require(door, "kind", "width_ft", "height_ft", "swing")
            for window in wall.windows:
                require(window, "kind", "width_ft", "height_ft", "sill_height_ft")
    with Session(engine) as session:
        project = Project(slug=_unique_slug(session, title), title=title.strip(),
                          status="draft", bhk_label=bhk_label.strip())
        return _save_project_plan(session, project, plan)


@mcp_server.tool()
def init_plan(
    title: str,
    plot_width_ft: float,
    plot_length_ft: float,
    built_up_width_ft: float | None = None,
    built_up_length_ft: float | None = None,
    facing: Facing = "E",
    road_side: Side | None = None,
    road_width_ft: float = 30.0,
    floors: int = 2,
    default_wall_height_ft: float = 10.0,
    default_exterior_wall_thickness_in: float = 9.0,
    default_interior_wall_thickness_in: float = 4.5,
    bhk_label: str = "3 BHK",
    location: str = "",
    subtitle: str = "",
    notes: str | None = None,
) -> dict[str, Any]:
    """
    Create a brand-new draft architectural floor plan project and open it in the live studio.
    Example: 'total area 2400 sqft, 60L x 40W, built-up 55L x 35W, wall thickness 9 in, height 11 ft'
    -> plot_width_ft=40, plot_length_ft=60, built_up_width_ft=35, built_up_length_ft=55,
       default_exterior_wall_thickness_in=9, default_wall_height_ft=11.
    Returns slug, studio_url, viewer_url, setbacks, and floor footprints ready for upsert_rooms.
    """
    create_db_and_tables()
    plan = build_empty_plan(
        plot_width_ft=plot_width_ft,
        plot_length_ft=plot_length_ft,
        built_up_width_ft=built_up_width_ft,
        built_up_length_ft=built_up_length_ft,
        facing=facing,
        road_side=road_side,
        road_width_ft=road_width_ft,
        floors=floors,
        default_wall_height_ft=default_wall_height_ft,
        default_exterior_wall_thickness_in=default_exterior_wall_thickness_in,
        default_interior_wall_thickness_in=default_interior_wall_thickness_in,
        notes=notes,
    )
    summary = compute_area_summary(plan)
    auto_sub = subtitle.strip() or f"{plot_width_ft:g}' × {plot_length_ft:g}' {facing}-Facing {bhk_label}"

    with Session(engine) as session:
        slug = _unique_slug(session, title)
        project = Project(
            slug=slug,
            title=title.strip(),
            subtitle=auto_sub,
            description=notes or "",
            location=location.strip(),
            status="draft",
            bhk_label=bhk_label.strip(),
            facing=plan.plot.facing,
            plot_width_ft=plan.plot.width_ft,
            plot_depth_ft=plan.plot.length_ft,
            floor_count=len(plan.floors),
            total_carpet_sqft=summary.total_carpet_sqft,
            total_builtup_sqft=summary.total_built_up_sqft,
            plan_data=plan.model_dump(),
        )
        session.add(project)
        session.commit()
        session.refresh(project)
        res = _save_project_plan(session, project, plan)
        res["floors"] = [
            {
                "id": f.id,
                "name": f.name,
                "wall_height_ft": f.default_wall_height_ft,
                "exterior_wall_in": f.default_exterior_wall_thickness_in,
                "interior_wall_in": f.default_interior_wall_thickness_in,
                "footprint": f.built_up_area.footprint.model_dump(),
            }
            for f in plan.floors
        ]
        return res


@mcp_server.tool()
def list_projects() -> list[dict[str, Any]]:
    """List all floor plan projects (drafts and published) with slugs, plot sizes, areas, and studio URLs."""
    create_db_and_tables()
    with Session(engine) as session:
        projects = session.exec(select(Project).order_by(Project.updated_at.desc())).all()
        return [
            {
                "slug": p.slug,
                "title": p.title,
                "status": p.status,
                "bhk_label": p.bhk_label,
                "facing": p.facing,
                "plot_ft": f"{p.plot_width_ft:g}x{p.plot_depth_ft:g}",
                "floors": p.floor_count,
                "built_up_sqft": p.total_builtup_sqft,
                "carpet_sqft": p.total_carpet_sqft,
                **_studio_urls(p.slug),
            }
            for p in projects
        ]


@mcp_server.tool()
def get_plan(slug: str, include_full_json: bool = False) -> dict[str, Any]:
    """
    Inspect a project's current layout, validation issues, Vastu scorecard, and a visual ASCII spatial map
    for every floor so you can see exactly where rooms sit and what open space remains.
    """
    with Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        report = validate_plan(plan)
        analysis = compute_plan_analysis(plan)
        out: dict[str, Any] = {
            "slug": project.slug,
            "title": project.title,
            "status": project.status,
            **_studio_urls(project.slug),
            "plot": plan.plot.model_dump(),
            "traced_floors": [f.id for f in plan.floors if f.traced],
            "ascii_maps": {f.id: render_floor_ascii_map(plan, f) for f in plan.floors},
            "areas": report.areas.model_dump(),
            "validation": {
                "valid": report.valid,
                "error_count": report.error_count,
                "warning_count": report.warning_count,
                "issues": [i.model_dump() for i in report.issues],
            },
            "vastu": analysis.vastu.model_dump(),
        }
        if include_full_json:
            out["plan_data"] = plan.model_dump()
        return out


@mcp_server.tool()
def update_plot_or_floor(
    slug: str,
    plot_width_ft: float | None = None,
    plot_length_ft: float | None = None,
    total_area_sqft: float | None = None,
    facing: Facing | None = None,
    road_side: Side | None = None,
    road_width_ft: float | None = None,
    floor_id: str | None = None,
    default_wall_height_ft: float | None = None,
    default_exterior_wall_thickness_in: float | None = None,
    default_interior_wall_thickness_in: float | None = None,
    slab_thickness_ft: float | None = None,
    footprint_x_ft: float | None = None,
    footprint_z_ft: float | None = None,
    footprint_width_ft: float | None = None,
    footprint_length_ft: float | None = None,
) -> dict[str, Any]:
    """Update overall plot size/total area/facing/road OR floor wall height, wall thickness, and built-up footprint (applies to all floors if floor_id is omitted)."""
    if plot_width_ft is not None and plot_width_ft < 10.0:
        raise ValueError("plot_width_ft must be at least 10 ft.")
    if plot_length_ft is not None and plot_length_ft < 10.0:
        raise ValueError("plot_length_ft must be at least 10 ft.")
    if total_area_sqft is not None and total_area_sqft < 100.0:
        raise ValueError("total_area_sqft must be at least 100 sq.ft.")
    if footprint_width_ft is not None and footprint_width_ft <= 0:
        raise ValueError(
            "footprint_width_ft must be greater than 0 ft. To remove an unused upper floor, call remove_floor(floor_id=...) instead."
        )
    if footprint_length_ft is not None and footprint_length_ft <= 0:
        raise ValueError(
            "footprint_length_ft must be greater than 0 ft. To remove an unused upper floor, call remove_floor(floor_id=...) instead."
        )
    if default_wall_height_ft is not None and not (6.0 <= default_wall_height_ft <= 20.0):
        raise ValueError("default_wall_height_ft must be between 6 ft and 20 ft.")
    if default_exterior_wall_thickness_in is not None and not (3.0 <= default_exterior_wall_thickness_in <= 24.0):
        raise ValueError("default_exterior_wall_thickness_in must be between 3 in and 24 in.")
    if default_interior_wall_thickness_in is not None and not (2.0 <= default_interior_wall_thickness_in <= 18.0):
        raise ValueError("default_interior_wall_thickness_in must be between 2 in and 18 in.")

    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        if plot_width_ft is not None:
            plan.plot.width_ft = plot_width_ft
        if plot_length_ft is not None:
            plan.plot.length_ft = plot_length_ft
        if total_area_sqft is not None and plot_length_ft is None:
            plan.plot.length_ft = max(10.0, round_half(total_area_sqft / max(10.0, plan.plot.width_ft)))
        if plot_width_ft is not None or plot_length_ft is not None or total_area_sqft is not None:
            plan.plot.total_area_sqft = round(plan.plot.width_ft * plan.plot.length_ft, 1)
        if facing is not None:
            plan.plot.facing = facing
        if road_side is not None:
            plan.plot.road.side = road_side
        if road_width_ft is not None:
            plan.plot.road.width_ft = road_width_ft
        plan.plot.road.length_ft = plan.plot.width_ft if plan.plot.road.side in {"N", "S"} else plan.plot.length_ft

        target_floors = [_find_floor(plan, floor_id)] if floor_id is not None else list(plan.floors)
        for fl in target_floors:
            if default_wall_height_ft is not None:
                fl.default_wall_height_ft = default_wall_height_ft
            if default_exterior_wall_thickness_in is not None:
                fl.default_exterior_wall_thickness_in = default_exterior_wall_thickness_in
            if default_interior_wall_thickness_in is not None:
                fl.default_interior_wall_thickness_in = default_interior_wall_thickness_in
            if slab_thickness_ft is not None:
                fl.slab_thickness_ft = slab_thickness_ft
            fp = fl.built_up_area.footprint
            if footprint_width_ft is not None:
                fp.width_ft = max(4.0, min(footprint_width_ft, plan.plot.width_ft))
            if footprint_length_ft is not None:
                fp.length_ft = max(4.0, min(footprint_length_ft, plan.plot.length_ft))
            if footprint_x_ft is not None:
                fp.x_ft = footprint_x_ft
            elif footprint_width_ft is not None:
                fp.x_ft = round_half(max(0.0, (plan.plot.width_ft - fp.width_ft) / 2.0))
            if footprint_z_ft is not None:
                fp.z_ft = footprint_z_ft
            elif footprint_length_ft is not None:
                fp.z_ft = round_half(max(0.0, (plan.plot.length_ft - fp.length_ft) / 2.0))
            # Clamp footprint inside plot if plot shrank
            fp.width_ft = max(4.0, min(fp.width_ft, plan.plot.width_ft))
            fp.length_ft = max(4.0, min(fp.length_ft, plan.plot.length_ft))
            fp.x_ft = max(0.0, min(plan.plot.width_ft - fp.width_ft, fp.x_ft))
            fp.z_ft = max(0.0, min(plan.plot.length_ft - fp.length_ft, fp.z_ft))

        # Keep setbacks consistent with updated ground footprint if footprint dimensions were explicitly changed
        if (footprint_width_ft is not None or footprint_length_ft is not None) and plan.floors:
            gfp = plan.floors[0].built_up_area.footprint
            m_left = round_half(max(0.0, gfp.x_ft))
            m_right = round_half(max(0.0, plan.plot.width_ft - (gfp.x_ft + gfp.width_ft)))
            m_top = round_half(max(0.0, gfp.z_ft))
            m_bottom = round_half(max(0.0, plan.plot.length_ft - (gfp.z_ft + gfp.length_ft)))
            rs = plan.plot.road.side
            if rs == "E":
                plan.plot.setbacks_ft.front = m_right
                plan.plot.setbacks_ft.left = m_left
                plan.plot.setbacks_ft.right = m_right
                plan.plot.setbacks_ft.back = min(m_top, m_bottom)
            elif rs == "W":
                plan.plot.setbacks_ft.front = m_left
                plan.plot.setbacks_ft.left = m_left
                plan.plot.setbacks_ft.right = m_right
                plan.plot.setbacks_ft.back = min(m_top, m_bottom)
            elif rs == "N":
                plan.plot.setbacks_ft.front = m_top
                plan.plot.setbacks_ft.back = m_bottom
                plan.plot.setbacks_ft.left = m_left
                plan.plot.setbacks_ft.right = m_right
            else:
                plan.plot.setbacks_ft.front = m_bottom
                plan.plot.setbacks_ft.back = m_top
                plan.plot.setbacks_ft.left = m_left
                plan.plot.setbacks_ft.right = m_right

        return _save_project_plan(session, project, plan)


@mcp_server.tool()
def upsert_rooms(slug: str, floor_id: str, rooms: list[RoomUpsertInput]) -> dict[str, Any]:
    """
    Add or update one or more rooms on a floor in a single batch.
    Supports exact (x_ft, z_ft), footprint `anchor` (NW/N/NE/W/CENTER/E/SW/S/SE),
    `relative_to_space_id` + `relative_side`, or `auto_place=True`.
    Returns updated ASCII spatial map + validation report immediately.
    """
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fl = _find_floor(plan, floor_id)
        bu = fl.built_up_area

        placed_ids: list[str] = []
        for item in rooms:
            existing_idx = next((i for i, s in enumerate(bu.spaces) if item.id and s.id == item.id), -1)
            existing = bu.spaces[existing_idx] if existing_idx >= 0 else None
            sp_id = item.id or (existing.id if existing else short_id("sp"))

            if item.x_ft is not None and item.z_ft is not None:
                pos = Position2D(x_ft=round_half(item.x_ft), z_ft=round_half(item.z_ft))
            elif item.relative_to_space_id and item.relative_side:
                ref = next((s for s in bu.spaces if s.id == item.relative_to_space_id), None)
                if ref is None:
                    raise ValueError(f"relative_to_space_id '{item.relative_to_space_id}' not found on floor '{fl.id}'.")
                pos = resolve_relative_position(ref, item.width_ft, item.length_ft, item.relative_side, item.relative_align)
            elif item.anchor is not None:
                pos = resolve_anchor_position(fl, item.width_ft, item.length_ft, item.anchor)
            elif existing is not None:
                pos = existing.position
            else:
                pos = find_free_position(fl, item.width_ft, item.length_ft, exclude_id=sp_id)

            def_mat, def_carpet = ROOM_DEFAULTS.get(item.type, ("vitrified", True))
            ceil_h = item.ceiling_height_ft
            if ceil_h is None:
                if existing is not None and existing.ceiling_height_ft is not None:
                    ceil_h = existing.ceiling_height_ft
                elif item.type in {"balcony", "terrace"}:
                    ceil_h = 3.5
                else:
                    ceil_h = fl.default_wall_height_ft

            spec = SpaceSpec(
                id=sp_id,
                name=item.name,
                type=item.type,
                position=pos,
                size=Size2D(width_ft=round_half(item.width_ft), length_ft=round_half(item.length_ft)),
                area_sqft=round(round_half(item.width_ft) * round_half(item.length_ft), 1),
                ceiling_height_ft=ceil_h,
                wall_thickness_in=item.wall_thickness_in if item.wall_thickness_in is not None else (existing.wall_thickness_in if existing else None),
                double_height=item.double_height,
                floor_material=item.floor_material or (existing.floor_material if existing else def_mat),
                include_in_carpet=item.include_in_carpet if item.include_in_carpet is not None else (existing.include_in_carpet if existing else def_carpet),
                show_label=existing.show_label if existing else True,
                doors=existing.doors if existing else [],
                windows=existing.windows if existing else [],
                furniture=existing.furniture if existing else [],
            )
            if existing_idx >= 0:
                bu.spaces[existing_idx] = spec
            else:
                bu.spaces.append(spec)
            placed_ids.append(sp_id)

        res = _save_project_plan(session, project, plan)
        res["placed_space_ids"] = placed_ids
        res["ascii_map"] = render_floor_ascii_map(plan, fl)
        return res


@mcp_server.tool()
def delete_room(slug: str, floor_id: str, space_id: str) -> dict[str, Any]:
    """Delete a space from a floor by its space_id."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fl = _find_floor(plan, floor_id)
        before = len(fl.built_up_area.spaces)
        fl.built_up_area.spaces = [s for s in fl.built_up_area.spaces if s.id != space_id]
        if len(fl.built_up_area.spaces) == before:
            raise ValueError(f"Space '{space_id}' not found on floor '{fl.id}'.")
        res = _save_project_plan(session, project, plan)
        res["ascii_map"] = render_floor_ascii_map(plan, fl)
        return res


@mcp_server.tool()
def set_openings(
    slug: str,
    floor_id: str,
    openings: list[OpeningInput],
    replace_existing: bool = False,
) -> dict[str, Any]:
    """
    Add doors and windows onto rooms of a floor in a batch.
    Use position='left'|'center'|'right' or exact offset_ft; offsets are automatically clamped to wall bounds.
    """
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fl = _find_floor(plan, floor_id)
        space_map = {s.id: s for s in fl.built_up_area.spaces}

        if replace_existing:
            touched = {op.space_id for op in openings}
            for sid in touched:
                if sid in space_map:
                    space_map[sid].doors = []
                    space_map[sid].windows = []

        for op in openings:
            sp = space_map.get(op.space_id)
            if sp is None:
                raise ValueError(f"Space '{op.space_id}' not found on floor '{fl.id}'.")
            wall_len = sp.size.width_ft if op.wall in {"N", "S"} else sp.size.length_ft

            if op.opening_category == "door":
                dkind: DoorKind = (
                    op.kind
                    if op.kind
                    in {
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
                    else "door"
                )  # type: ignore[assignment]
                default_w = (
                    8.0
                    if dkind == "bifold_door"
                    else 6.0
                    if dkind == "sliding_door"
                    else 5.0
                    if dkind in {"open_double_door", "french_door"}
                    else 4.5
                    if dkind in {"double_door", "pivot_door"}
                    else 4.0
                    if dkind == "arch"
                    else 3.5
                    if dkind in {"open_door", "pocket_door"}
                    else 3.0
                )
                w = min(op.width_ft or default_w, max(1.0, round_quarter(wall_len - 0.5)))
                h = op.height_ft or 7.0
                if op.offset_ft is not None:
                    off = op.offset_ft
                elif op.position == "left":
                    off = min(wall_len - w / 2, w / 2 + 0.75)
                elif op.position == "right":
                    off = max(w / 2, wall_len - w / 2 - 0.75)
                else:
                    off = wall_len / 2
                off = max(w / 2, min(wall_len - w / 2, round_quarter(off)))
                sp.doors.append(DoorSpec(id=short_id("d"), wall=op.wall, offset_ft=off, width_ft=w, height_ft=h, kind=dkind, swing=op.swing))
            else:
                wkind: WindowKind = (op.kind if op.kind in {"window", "french_window", "ventilator"} else "window")  # type: ignore[assignment]
                default_w = 2.0 if wkind == "ventilator" else (5.0 if wkind == "french_window" else 4.5)
                default_h = 1.5 if wkind == "ventilator" else (7.0 if wkind == "french_window" else 4.5)
                default_sill = 6.0 if wkind == "ventilator" else (0.0 if wkind == "french_window" else 3.0)
                w = min(op.width_ft or default_w, max(0.75, round_quarter(wall_len - 0.5)))
                h = op.height_ft or default_h
                sill = op.sill_height_ft if op.sill_height_ft is not None else default_sill
                if op.offset_ft is not None:
                    off = op.offset_ft
                elif op.position == "left":
                    off = min(wall_len - w / 2, w / 2 + 0.75)
                elif op.position == "right":
                    off = max(w / 2, wall_len - w / 2 - 0.75)
                else:
                    off = wall_len / 2
                off = max(w / 2, min(wall_len - w / 2, round_quarter(off)))
                sp.windows.append(WindowSpec(id=short_id("w"), wall=op.wall, offset_ft=off, width_ft=w, height_ft=h, sill_height_ft=sill, kind=wkind))

        return _save_project_plan(session, project, plan)


@mcp_server.tool()
def add_custom_wall(
    slug: str,
    floor_id: str,
    start_x_ft: float,
    start_z_ft: float,
    end_x_ft: float,
    end_z_ft: float,
    height_ft: float | None = None,
    thickness_in: float | None = None,
    kind: WallKind = "exterior",
) -> dict[str, Any]:
    """Add an explicit custom wall segment (height in ft, thickness in inches) onto a floor."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fl = _find_floor(plan, floor_id)
        thick = thickness_in or (fl.default_exterior_wall_thickness_in if kind == "exterior" else fl.default_interior_wall_thickness_in)
        wall = CustomWallSpec(
            id=short_id("cw"),
            start=Position2D(x_ft=round_half(start_x_ft), z_ft=round_half(start_z_ft)),
            end=Position2D(x_ft=round_half(end_x_ft), z_ft=round_half(end_z_ft)),
            height_ft=height_ft or fl.default_wall_height_ft,
            thickness_in=thick,
            kind=kind,
        )
        fl.built_up_area.custom_walls.append(wall)
        res = _save_project_plan(session, project, plan)
        res["wall_id"] = wall.id
        return res


@mcp_server.tool()
def set_stairs_and_columns(
    slug: str,
    floor_id: str,
    stair_x_ft: float | None = None,
    stair_z_ft: float | None = None,
    stair_width_ft: float = 7.0,
    stair_length_ft: float = 10.0,
    stair_direction: Side = "S",
    stair_style: StairStyle = "u_turn",
    stair_steps: int = 17,
    align_stairs_with_lower_floor: bool = False,
    auto_generate_columns: bool = False,
    column_width_in: float = 9.0,
    column_depth_in: float = 12.0,
) -> dict[str, Any]:
    """Place or align staircases across floors, and optionally auto-generate a practical RCC column grid."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fl = _find_floor(plan, floor_id)
        f_idx = plan.floors.index(fl)

        if align_stairs_with_lower_floor and f_idx > 0:
            lower = plan.floors[f_idx - 1]
            fl.built_up_area.stairs = [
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
        elif stair_x_ft is not None and stair_z_ft is not None:
            fl.built_up_area.stairs.append(
                StairSpec(
                    id=short_id("st"),
                    position=Position2D(x_ft=round_half(stair_x_ft), z_ft=round_half(stair_z_ft)),
                    size=Size2D(width_ft=round_half(stair_width_ft), length_ft=round_half(stair_length_ft)),
                    direction=stair_direction,
                    style=stair_style,
                    steps=stair_steps,
                )
            )

        if auto_generate_columns:
            fl.built_up_area.columns = generate_column_grid(fl, width_in=column_width_in, depth_in=column_depth_in)

        res = _save_project_plan(session, project, plan)
        res["stair_count"] = len(fl.built_up_area.stairs)
        res["column_count"] = len(fl.built_up_area.columns)
        return res


@mcp_server.tool()
def furnish_rooms(
    slug: str,
    floor_id: str,
    auto_furnish_all: bool = False,
    items: list[FurnitureInput] | None = None,
) -> dict[str, Any]:
    """Auto-furnish all rooms on a floor by room type, or place explicit room-relative furniture items."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fl = _find_floor(plan, floor_id)
        space_map = {s.id: s for s in fl.built_up_area.spaces}

        if auto_furnish_all:
            for sp in fl.built_up_area.spaces:
                if not sp.furniture:
                    sp.furniture = auto_furnish_space(sp)

        for item in items or []:
            sp = space_map.get(item.space_id)
            if sp is None:
                raise ValueError(f"Space '{item.space_id}' not found on floor '{fl.id}'.")
            sp.furniture.append(
                SpaceFurniture(
                    id=short_id("fn"),
                    kind=item.kind,
                    x_ft=item.x_ft if item.x_ft is not None else round_quarter(sp.size.width_ft / 2),
                    z_ft=item.z_ft if item.z_ft is not None else round_quarter(sp.size.length_ft / 2),
                    width_ft=item.width_ft or 4.0,
                    depth_ft=item.depth_ft or 2.5,
                    height_ft=item.height_ft or 2.5,
                    mount_height_ft=item.mount_height_ft,
                    rotation_deg=item.rotation_deg,
                    label=item.label,
                )
            )
        return _save_project_plan(session, project, plan)


@mcp_server.tool()
def clone_floor(
    slug: str,
    source_floor_id: str,
    target_floor_id: str | None = None,
    new_floor_name: str | None = None,
) -> dict[str, Any]:
    """
    Clone a floor's layout (rooms, walls, stairs, columns) into an existing empty floor (if target_floor_id
    is given) or append it as a brand-new upper floor. Keeps stairs & structural walls vertically aligned!
    """
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        src = _find_floor(plan, source_floor_id)
        if target_floor_id:
            tgt = _find_floor(plan, target_floor_id)
            cloned = clone_floor_spec(src, tgt.level_index, new_id=tgt.id, new_name=new_floor_name or tgt.name)
            idx = plan.floors.index(tgt)
            plan.floors[idx] = cloned
        else:
            if len(plan.floors) >= 6:
                raise ValueError("Maximum 6 floors supported.")
            cloned = clone_floor_spec(src, len(plan.floors), new_name=new_floor_name)
            plan.floors.append(cloned)
        res = _save_project_plan(session, project, plan)
        res["cloned_floor_id"] = cloned.id
        res["ascii_map"] = render_floor_ascii_map(plan, cloned)
        return res


@mcp_server.tool()
def validate_and_fix_plan(slug: str, auto_fix: bool = False) -> dict[str, Any]:
    """Run all 9 validation categories + Vastu scorecard + rough construction cost estimate; optionally auto-fix common errors."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        fixed_count = 0
        if auto_fix:
            plan, fixed_count = auto_fix_plan(plan)
            res = _save_project_plan(session, project, plan)
        else:
            report = validate_plan(plan)
            res = {
                "slug": project.slug,
                "title": project.title,
                "status": project.status,
                **_studio_urls(project.slug),
                "areas": report.areas.model_dump(),
                "validation": {
                    "valid": report.valid,
                    "error_count": report.error_count,
                    "warning_count": report.warning_count,
                    "issues": [i.model_dump() for i in report.issues],
                },
            }
        analysis = compute_plan_analysis(plan)
        res["fixed_count"] = fixed_count
        res["vastu"] = analysis.vastu.model_dump()
        res["cost_tiers"] = [c.model_dump() for c in analysis.cost_tiers]
        return res


@mcp_server.tool()
def publish_plan(slug: str, publish: bool = True) -> dict[str, Any]:
    """Publish a validated plan (0 errors required) to generate the live customer view-only 3D link, or unpublish back to draft."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        report = validate_plan(plan)
        if publish and not report.valid:
            raise ValueError(
                f"Cannot publish '{slug}' with {report.error_count} error(s). Call validate_and_fix_plan first."
            )
        project.status = "published" if publish else "draft"
        res = _save_project_plan(session, project, plan)
        res["dxf_export_ready"] = len(export_plan_to_dxf(plan, title=project.title)) > 0
        return res


@mcp_server.tool()
def set_branding(
    slug: str,
    company_name: str | None = None,
    tagline: str | None = None,
    phone: str | None = None,
    email: str | None = None,
    logo_url: str | None = None,
    prepared_by: str | None = None,
) -> dict[str, Any]:
    """Attach builder / engineering company white-label branding to the customer 3D viewer and PDF blueprint title block."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        curr = plan.branding or BrandingConfig()
        plan.branding = BrandingConfig(
            company_name=company_name if company_name is not None else curr.company_name,
            tagline=tagline if tagline is not None else curr.tagline,
            phone=phone if phone is not None else curr.phone,
            email=email if email is not None else curr.email,
            logo_url=logo_url if logo_url is not None else curr.logo_url,
            prepared_by=prepared_by if prepared_by is not None else curr.prepared_by,
        )
        return _save_project_plan(session, project, plan)


@mcp_server.tool()
def rotate_building(
    slug: str,
    direction: Literal["cw", "ccw", "180"] = "cw",
) -> dict[str, Any]:
    """
    Rotate the entire building & plot 90° clockwise ('cw'), 90° counter-clockwise ('ccw'),
    or 180° while keeping True North fixed properly at Top (-Z). Updates facing, road side,
    setbacks, rooms, doors, windows, furniture, stairs, columns, and custom walls.
    """
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        rotated = rotate_plan(plan, direction=direction)
        res = _save_project_plan(session, project, rotated)
        res["facing"] = rotated.plot.facing
        res["road_side"] = rotated.plot.road.side
        res["plot_width_ft"] = rotated.plot.width_ft
        res["plot_length_ft"] = rotated.plot.length_ft
        return res


@mcp_server.tool()
def remove_floor(
    slug: str,
    floor_id: str,
) -> dict[str, Any]:
    """Remove an upper floor (e.g. 'first') when building a single-storey or fewer-floor house. At least 1 floor must remain."""
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        if len(plan.floors) <= 1:
            raise ValueError("Cannot remove the only floor in the plan. Use reset_floor_or_plan to clear its rooms instead.")
        target = _find_floor(plan, floor_id)
        plan.floors = [f for f in plan.floors if f.id != target.id]
        for idx, fl in enumerate(plan.floors):
            fl.level_index = idx
        res = _save_project_plan(session, project, plan)
        res["remaining_floors"] = [f.id for f in plan.floors]
        return res


@mcp_server.tool()
def reset_floor_or_plan(
    slug: str,
    floor_id: str | None = None,
    keep_single_floor: bool = False,
) -> dict[str, Any]:
    """
    Clear all rooms, custom walls, stairs, and columns on a specific floor (pass floor_id),
    or reset ALL floors to an empty plot/built-up footprint (omit floor_id) while keeping
    plot dimensions, wall height, wall thickness, and facing intact.
    Set keep_single_floor=True (with floor_id omitted) to collapse to a single Ground Floor.
    """
    with slug_write_lock(slug), Session(engine) as session:
        project, plan = _load_project_and_plan(session, slug)
        cleared = reset_plan_floors(plan, floor_id=floor_id)
        if keep_single_floor and floor_id is None and len(cleared.floors) > 1:
            cleared.floors = cleared.floors[:1]
            cleared.floors[0].level_index = 0
        return _save_project_plan(session, project, cleared)


if __name__ == "__main__":
    create_db_and_tables()
    mcp_server.run(transport="stdio")
