from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic_ai import Agent, RunContext, UsageLimits
from pydantic_ai.capabilities import RetryOnModelErrors
from pydantic_ai.messages import ModelMessage, ModelRequest, UserPromptPart
from pydantic_ai.models.openrouter import OpenRouterModel, OpenRouterModelSettings
from pydantic_ai.providers.openrouter import OpenRouterProvider
from pydantic_ai_harness import (
    ClampOversizedMessages,
    DetectLoops,
    Planning,
    RepairToolArguments,
    ReportToolErrors,
    SlidingWindowCompaction,
    WrapUpAtLimits,
)
from sqlmodel import Session, select

from . import mcp_server
from .config import settings
from .database import engine
from .mcp_server import FurnitureInput, OpeningInput, RoomUpsertInput
from .models import Project
from .plan_ops import compute_plan_analysis
from .schemas import (
    ArchitecturalPlanDocument,
    ChatToolCallRecord,
    Facing,
    Side,
    StairStyle,
    WallKind,
)


@dataclass
class PlanChatDeps:
    slug: str
    tool_calls: list[ChatToolCallRecord] = field(default_factory=list)
    plan_modified: bool = False
    on_tool_call: Callable[[ChatToolCallRecord, bool], None] | None = None

    def record_tool(self, name: str, summary: str, *, modified: bool = False) -> None:
        if modified:
            self.plan_modified = True
        rec = ChatToolCallRecord(name=name, summary=summary)
        self.tool_calls.append(rec)
        if self.on_tool_call is not None:
            try:
                self.on_tool_call(rec, modified)
            except Exception:
                pass


# Per-project conversation history kept across turns in the Studio Chat Sidebar
_CHAT_HISTORIES: dict[str, list[ModelMessage]] = {}

SYSTEM_INSTRUCTIONS = """
You are **OneInfra Architect AI**, an expert Indian residential architect, civil engineer, and Vastu Shastra advisor embedded directly inside the OneInfra 2D & 3D Planner Studio.

You have full live building tools wired directly into the user's open floor plan (`slug` is automatically provided in context — never ask the user for a slug).
Every edit you make updates the live 2D blueprint AND automatically renders into the 3D model!

### Coordinate & Unit Conventions
- All lengths, widths, positions, and heights are in **FEET (`ft`)**.
- Plot origin `(0, 0)` is the **North-West (NW)** corner. `+X` goes **East**, `+Z` goes **South**, `-Z` is **True North (top)**.
- Wall thicknesses are in **INCHES (`in`)** — standard Indian masonry is `9` in exterior walls and `4.5` in interior partitions.
- Never reinterpret units. Ask about missing or conflicting measurements.
- Supplied drawings take priority. For a drawing or traced project, preserve the architect's geometry. Do not run the generation workflow below, reset, auto-fix, or redesign. Request the drawing in the OneInfra agent session for transcription if unavailable here. Only make explicitly requested changes.

### Workflow only for explicitly requested new designs without a source drawing
1. Always call `inspect_plan` first if you need to see the current layout, room IDs, or ASCII spatial map before editing.
2. For large multi-step builds (e.g., "Build a 2400 sqft 4BHK Vastu house"), batch rooms into a single `upsert_rooms` call and openings into a single `set_openings` call to stay fast and decisive:
   - `update_overall_size_and_plot` (sets plot W×L / total area, built-up footprint, wall height & thickness, facing)
   - `reset_plan` if replacing an existing layout from scratch (pass `keep_single_floor=True` if building a single-storey house, or call `remove_floor` to delete an unused upper floor — NEVER set footprint width/length to 0!)
   - `upsert_rooms` (batch clean architectural rooms — typically 8–14 rooms per floor — using `anchor` like `NE`/`SE`/`SW`/`NW`, `relative_to_space_id`, or exact non-overlapping coordinates)
   - `set_openings` (doors connecting rooms, windows ONLY on exterior walls)
   - `set_stairs_and_columns` (including `auto_generate_columns=True` for RCC column grids)
   - `furnish_rooms` (`auto_furnish_all=True`)
   - `clone_floor` if multi-floor duplex is requested
   - `validate_and_fix_plan(auto_fix=True)` at the end so the plan has **0 errors**!
3. When asked to rotate the building, use `rotate_building(direction="cw"|"ccw"|"180")` — True North stays properly anchored at Top (`-Z`) while the building, facing, road, rooms, openings, stairs, and columns all rotate accurately.
4. Keep replies concise, structured, and actionable (bullet highlights of room dimensions, sq.ft totals, Vastu grade, and any warnings).
""".strip()


def _resolve_chat_model() -> tuple[Any, OpenRouterModelSettings | None]:
    if settings.openrouter_api_key:
        model_id = settings.openrouter_model or "deepseek/deepseek-v4.1-flash-1214"
        if settings.ai_model and settings.ai_model.startswith("openrouter:"):
            model_id = settings.ai_model.removeprefix("openrouter:")
        return (
            OpenRouterModel(
                model_id,
                provider=OpenRouterProvider(api_key=settings.openrouter_api_key),
            ),
            OpenRouterModelSettings(
                openrouter_reasoning={"effort": "low"},
            ),
        )
    if settings.detected_ai_model:
        return settings.detected_ai_model, None
    raise RuntimeError(
        "No LLM API key configured. Set OPENROUTER_API_KEY in backend/.env to enable the AI Architect chatbot."
    )


def _create_architect_agent() -> Agent[PlanChatDeps, str]:
    model, model_settings = _resolve_chat_model()
    agent: Agent[PlanChatDeps, str] = Agent(
        model=model,
        model_settings=model_settings,
        deps_type=PlanChatDeps,
        instructions=SYSTEM_INSTRUCTIONS,
        retries=3,
        capabilities=[
            RetryOnModelErrors(max_attempts=3),
            RepairToolArguments(),
            ReportToolErrors(),
            DetectLoops(action="nudge"),
            Planning(),
            SlidingWindowCompaction(keep_messages=30, preserve_first_user_message=True),
            ClampOversizedMessages(max_part_chars=12000),
            WrapUpAtLimits(),
        ],
    )

    @agent.tool
    def inspect_plan(ctx: RunContext[PlanChatDeps], include_full_json: bool = False) -> dict[str, Any]:
        """Inspect the active project's plot, floors, ASCII spatial map, areas, validation issues, and Vastu score."""
        res = mcp_server.get_plan(ctx.deps.slug, include_full_json=include_full_json)
        ctx.deps.record_tool(
            "inspect_plan",
            f"Inspected {res['plot']['width_ft']}'×{res['plot']['length_ft']}' plot ({res['validation']['error_count']} errors)",
            modified=False,
        )
        return res

    @agent.tool
    def update_overall_size_and_plot(
        ctx: RunContext[PlanChatDeps],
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
        """Update overall plot size, total area (sq.ft), built-up footprint W×L, facing, road, wall height (ft), or wall thickness (in)."""
        res = mcp_server.update_plot_or_floor(
            slug=ctx.deps.slug,
            plot_width_ft=plot_width_ft,
            plot_length_ft=plot_length_ft,
            total_area_sqft=total_area_sqft,
            facing=facing,
            road_side=road_side,
            road_width_ft=road_width_ft,
            floor_id=floor_id,
            default_wall_height_ft=default_wall_height_ft,
            default_exterior_wall_thickness_in=default_exterior_wall_thickness_in,
            default_interior_wall_thickness_in=default_interior_wall_thickness_in,
            slab_thickness_ft=slab_thickness_ft,
            footprint_x_ft=footprint_x_ft,
            footprint_z_ft=footprint_z_ft,
            footprint_width_ft=footprint_width_ft,
            footprint_length_ft=footprint_length_ft,
        )
        ctx.deps.record_tool(
            "update_overall_size_and_plot",
            f"Plot {res['areas']['plot_sqft']:,.0f} sq.ft · Built-up {res['areas']['total_built_up_sqft']:,.0f} sq.ft",
            modified=True,
        )
        return res

    @agent.tool
    def rotate_building(
        ctx: RunContext[PlanChatDeps],
        direction: Literal["cw", "ccw", "180"] = "cw",
    ) -> dict[str, Any]:
        """Rotate the entire building 90° clockwise ('cw'), 90° counter-clockwise ('ccw'), or 180° while keeping True North fixed at Top (-Z)."""
        res = mcp_server.rotate_building(ctx.deps.slug, direction=direction)
        ctx.deps.record_tool(
            "rotate_building",
            f"Rotated {direction.upper()} -> {res['facing']}-facing ({res['plot_width_ft']}'×{res['plot_length_ft']}')",
            modified=True,
        )
        return res

    @agent.tool
    def reset_plan(
        ctx: RunContext[PlanChatDeps],
        floor_id: str | None = None,
        keep_single_floor: bool = False,
    ) -> dict[str, Any]:
        """Clear all rooms, custom walls, stairs, and columns on one floor (pass floor_id) or ALL floors (omit floor_id). Pass keep_single_floor=True to collapse to Ground Floor only."""
        res = mcp_server.reset_floor_or_plan(
            ctx.deps.slug,
            floor_id=floor_id,
            keep_single_floor=keep_single_floor,
        )
        ctx.deps.record_tool(
            "reset_plan",
            f"Cleared {floor_id or ('plan (single floor)' if keep_single_floor else 'all floors')} to clean plot footprint",
            modified=True,
        )
        return res

    @agent.tool
    def upsert_rooms(
        ctx: RunContext[PlanChatDeps],
        floor_id: str,
        rooms: list[RoomUpsertInput],
    ) -> dict[str, Any]:
        """Add or update one or more rooms on a floor. Use anchor (NW/N/NE/W/CENTER/E/SW/S/SE), relative_to_space_id, exact coords, or auto_place=True."""
        res = mcp_server.upsert_rooms(ctx.deps.slug, floor_id=floor_id, rooms=rooms)
        ctx.deps.record_tool(
            "upsert_rooms",
            f"Placed/updated {len(rooms)} room(s) on {floor_id}",
            modified=True,
        )
        return res

    @agent.tool
    def delete_room(
        ctx: RunContext[PlanChatDeps],
        floor_id: str,
        space_id: str,
    ) -> dict[str, Any]:
        """Delete a room from a floor by its space_id."""
        res = mcp_server.delete_room(ctx.deps.slug, floor_id=floor_id, space_id=space_id)
        ctx.deps.record_tool("delete_room", f"Deleted '{space_id}' from {floor_id}", modified=True)
        return res

    @agent.tool
    def set_openings(
        ctx: RunContext[PlanChatDeps],
        floor_id: str,
        openings: list[OpeningInput],
        replace_existing: bool = False,
    ) -> dict[str, Any]:
        """Add or replace doors and windows on rooms on a floor."""
        res = mcp_server.set_openings(
            ctx.deps.slug, floor_id=floor_id, openings=openings, replace_existing=replace_existing
        )
        ctx.deps.record_tool(
            "set_openings",
            f"Configured {len(openings)} door/window opening(s) on {floor_id}",
            modified=True,
        )
        return res

    @agent.tool
    def add_custom_wall(
        ctx: RunContext[PlanChatDeps],
        floor_id: str,
        start_x_ft: float,
        start_z_ft: float,
        end_x_ft: float,
        end_z_ft: float,
        height_ft: float | None = None,
        thickness_in: float | None = None,
        kind: WallKind = "exterior",
    ) -> dict[str, Any]:
        """Draw a custom wall segment (exterior, interior, parapet, or glass) on a floor."""
        res = mcp_server.add_custom_wall(
            ctx.deps.slug,
            floor_id=floor_id,
            start_x_ft=start_x_ft,
            start_z_ft=start_z_ft,
            end_x_ft=end_x_ft,
            end_z_ft=end_z_ft,
            height_ft=height_ft,
            thickness_in=thickness_in,
            kind=kind,
        )
        ctx.deps.record_tool("add_custom_wall", f"Added {kind} wall on {floor_id}", modified=True)
        return res

    @agent.tool
    def set_stairs_and_columns(
        ctx: RunContext[PlanChatDeps],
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
        """Place a staircase and/or auto-generate an Indian RCC structural column grid on a floor."""
        res = mcp_server.set_stairs_and_columns(
            ctx.deps.slug,
            floor_id=floor_id,
            stair_x_ft=stair_x_ft,
            stair_z_ft=stair_z_ft,
            stair_width_ft=stair_width_ft,
            stair_length_ft=stair_length_ft,
            stair_direction=stair_direction,
            stair_style=stair_style,
            stair_steps=stair_steps,
            align_stairs_with_lower_floor=align_stairs_with_lower_floor,
            auto_generate_columns=auto_generate_columns,
            column_width_in=column_width_in,
            column_depth_in=column_depth_in,
        )
        ctx.deps.record_tool(
            "set_stairs_and_columns",
            f"Updated stairs/columns on {floor_id}",
            modified=True,
        )
        return res

    @agent.tool
    def furnish_rooms(
        ctx: RunContext[PlanChatDeps],
        floor_id: str,
        auto_furnish_all: bool = False,
        items: list[FurnitureInput] | None = None,
    ) -> dict[str, Any]:
        """Auto-furnish all rooms on a floor or place specific furniture pieces."""
        res = mcp_server.furnish_rooms(
            ctx.deps.slug, floor_id=floor_id, auto_furnish_all=auto_furnish_all, items=items
        )
        ctx.deps.record_tool(
            "furnish_rooms",
            f"{'Auto-furnished all rooms' if auto_furnish_all else f'Placed {len(items or [])} item(s)'} on {floor_id}",
            modified=True,
        )
        return res

    @agent.tool
    def clone_floor(
        ctx: RunContext[PlanChatDeps],
        source_floor_id: str,
        target_floor_id: str | None = None,
        new_floor_name: str | None = None,
    ) -> dict[str, Any]:
        """Clone a floor's footprint, rooms, stairs, and columns to an upper floor."""
        res = mcp_server.clone_floor(
            ctx.deps.slug,
            source_floor_id=source_floor_id,
            target_floor_id=target_floor_id,
            new_floor_name=new_floor_name,
        )
        ctx.deps.record_tool(
            "clone_floor",
            f"Cloned {source_floor_id} -> {new_floor_name or target_floor_id or 'upper floor'}",
            modified=True,
        )
        return res

    @agent.tool
    def remove_floor(
        ctx: RunContext[PlanChatDeps],
        floor_id: str,
    ) -> dict[str, Any]:
        """Remove an unused upper floor (e.g. 'first') when designing a single-storey house. At least 1 floor must remain."""
        res = mcp_server.remove_floor(ctx.deps.slug, floor_id=floor_id)
        ctx.deps.record_tool("remove_floor", f"Removed floor '{floor_id}'", modified=True)
        return res

    @agent.tool
    def validate_and_fix_plan(
        ctx: RunContext[PlanChatDeps],
        auto_fix: bool = True,
    ) -> dict[str, Any]:
        """Run all 9 architectural validation categories and optionally auto-fix overlaps, opening bounds, and area mismatches."""
        res = mcp_server.validate_and_fix_plan(ctx.deps.slug, auto_fix=auto_fix)
        did_mod = bool(auto_fix and res.get("fixed_count", 0) > 0)
        ctx.deps.record_tool(
            "validate_and_fix_plan",
            f"{res['validation']['error_count']} error(s), {res['validation']['warning_count']} warn(s), fixed {res.get('fixed_count', 0)}",
            modified=did_mod,
        )
        return res

    @agent.tool
    def set_branding(
        ctx: RunContext[PlanChatDeps],
        company_name: str | None = None,
        tagline: str | None = None,
        phone: str | None = None,
        email: str | None = None,
        logo_url: str | None = None,
        prepared_by: str | None = None,
    ) -> dict[str, Any]:
        """Set white-label company branding displayed on the customer viewer and Blueprint PDF title block."""
        res = mcp_server.set_branding(
            ctx.deps.slug,
            company_name=company_name,
            tagline=tagline,
            phone=phone,
            email=email,
            logo_url=logo_url,
            prepared_by=prepared_by,
        )
        ctx.deps.record_tool("set_branding", f"Updated branding ({company_name or 'details'})", modified=True)
        return res

    @agent.tool
    def publish_plan(ctx: RunContext[PlanChatDeps], publish: bool = True) -> dict[str, Any]:
        """Publish (requires 0 errors) or unpublish the active project."""
        res = mcp_server.publish_plan(ctx.deps.slug, publish=publish)
        ctx.deps.record_tool("publish_plan", "Published live" if publish else "Moved to draft", modified=True)
        return res

    @agent.tool
    def get_vastu_and_cost_analysis(ctx: RunContext[PlanChatDeps]) -> dict[str, Any]:
        """Compute detailed Vastu Shastra scorecard and Standard/Premium/Luxury turnkey construction cost estimates."""
        with Session(engine) as session:
            proj = session.exec(select(Project).where(Project.slug == ctx.deps.slug)).first()
            if proj is None:
                raise ValueError(f"Project '{ctx.deps.slug}' not found.")
            plan = ArchitecturalPlanDocument.model_validate(proj.plan_data)
            analysis = compute_plan_analysis(plan)
        ctx.deps.record_tool(
            "get_vastu_and_cost_analysis",
            f"Vastu {analysis.vastu.grade} ({analysis.vastu.score}/{analysis.vastu.max_score}) · ~₹{analysis.cost_tiers[0].estimated_lakhs}L",
            modified=False,
        )
        return analysis.model_dump()

    return agent


def reset_chat_history(slug: str) -> None:
    _CHAT_HISTORIES.pop(slug, None)


def _trim_chat_history(messages: list[ModelMessage], max_messages: int = 60) -> list[ModelMessage]:
    """Trim conversation history only on a clean user-prompt boundary so tool call/return pairs stay valid."""
    if len(messages) <= max_messages:
        return messages
    start = len(messages) - max_messages
    for idx in range(start, len(messages)):
        msg = messages[idx]
        if isinstance(msg, ModelRequest) and any(isinstance(p, UserPromptPart) for p in msg.parts):
            return messages[idx:]
    return messages[-max_messages:]


async def run_plan_chat_turn(
    slug: str,
    user_message: str,
    *,
    on_tool_call: Callable[[ChatToolCallRecord, bool], None] | None = None,
) -> tuple[str, str, list[ChatToolCallRecord], bool]:
    """
    Runs one agentic turn of the Pydantic AI + pydantic-ai-harness Architect Chatbot
    on the specified project slug, returning (reply, model_name, tool_calls, plan_modified).
    """
    agent = _create_architect_agent()
    deps = PlanChatDeps(slug=slug, on_tool_call=on_tool_call)
    history = _CHAT_HISTORIES.get(slug, [])

    result = await agent.run(
        user_message,
        deps=deps,
        message_history=history,
        usage_limits=UsageLimits(request_limit=24),
    )

    _CHAT_HISTORIES[slug] = _trim_chat_history(result.all_messages(), max_messages=60)

    model_label = settings.detected_ai_model or settings.openrouter_model or "openrouter"
    return str(result.output), model_label, deps.tool_calls, deps.plan_modified
