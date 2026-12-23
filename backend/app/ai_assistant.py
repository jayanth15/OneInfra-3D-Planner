from __future__ import annotations

import os

from pydantic import BaseModel, Field

from .config import settings
from .plan_ops import auto_fix_plan, road_side_for_facing
from .schemas import (
    AIGeneratePlanRequest,
    AIGeneratePlanResponse,
    ArchitecturalPlanDocument,
    BuiltUpAreaSpec,
    DoorSpec,
    FloorSpec,
    PlotConfig,
    Position2D,
    RectFootprint,
    RoadConfig,
    SetbacksFt,
    Size2D,
    SpaceFurniture,
    SpaceSpec,
    StairSpec,
    WindowSpec,
)
from .validator import validate_plan


class _GeneratedLayoutMeta(BaseModel):
    summary: str = Field(description="Brief summary of the generated Indian residential layout.")
    vastu_notes: list[str] = Field(description="2 to 4 concise Vastu & ventilation highlights.")
    plan_data: ArchitecturalPlanDocument


def _round_half(v: float) -> float:
    return max(1.0, round(v * 2) / 2)


def _deterministic_v2_plan(req: AIGeneratePlanRequest) -> AIGeneratePlanResponse:
    pw = req.plot_width_ft
    pl = req.plot_length_ft
    road_side = road_side_for_facing(req.facing)
    road_len = req.road_length_ft if req.road_length_ft is not None else (pw if road_side in {"N", "S"} else pl)
    wall_h = req.wall_height_ft
    ext_wall_in = req.wall_thickness_in

    if req.built_up_width_ft and req.built_up_length_ft:
        bw = min(pw, req.built_up_width_ft)
        bl = min(pl, req.built_up_length_ft)
        sf = _round_half(max(0.0, (pl - bl) * 0.6 if road_side in {"N", "S"} else (pw - bw) * 0.6))
        sb = _round_half(max(0.0, (pl - bl) - sf if road_side in {"N", "S"} else (pl - bl) / 2))
        ss = _round_half(max(0.0, (pw - bw) / 2 if road_side in {"N", "S"} else (pw - bw) - sf))
        bx = sf if road_side == "W" else ss
        bz = sf if road_side == "N" else sb
    else:
        sf = 4.0 if pl >= 45 else 3.0
        sb = 3.0 if pl >= 45 else 2.0
        ss = 3.0 if pw >= 36 else 2.0
        bx = sf if road_side == "W" else ss
        bz = sf if road_side == "N" else sb
        bw = max(14.0, _round_half(pw - (sf + ss if road_side in {"E", "W"} else 2 * ss)))
        bl = max(18.0, _round_half(pl - (sf + sb if road_side in {"N", "S"} else 2 * ss)))

    left_w = _round_half(bw * 0.48)
    right_w = _round_half(bw - left_w)
    r1 = _round_half(bl * 0.31)
    r2 = _round_half(bl * 0.35)
    r3 = _round_half(bl - r1 - r2)
    stair_w = min(8.0, _round_half(left_w * 0.68))
    pooja_w = _round_half(left_w - stair_w)
    pooja_d = min(5.5, _round_half(r1 * 0.48))
    bath_d = min(5.0, _round_half(r2 * 0.4))
    din_d = _round_half(r2 - bath_d)
    bath_w = min(6.5, _round_half(left_w * 0.55))
    util_w = min(3.5, _round_half(right_w * 0.25))

    g_spaces = [
        SpaceSpec(id="ai_g_stair", name="Staircase", type="staircase", position=Position2D(x_ft=bx, z_ft=bz), size=Size2D(width_ft=stair_w, length_ft=r1), area_sqft=stair_w * r1, ceiling_height_ft=wall_h, floor_material="granite", include_in_carpet=False),
        SpaceSpec(id="ai_g_pooja", name="Pooja Room", type="pooja", position=Position2D(x_ft=bx + stair_w, z_ft=bz), size=Size2D(width_ft=pooja_w, length_ft=pooja_d), area_sqft=pooja_w * pooja_d, ceiling_height_ft=wall_h, floor_material="marble", include_in_carpet=True, doors=[DoorSpec(id="ai_dp", wall="S", offset_ft=pooja_w / 2, width_ft=min(2.5, max(1.75, pooja_w - 0.8)), height_ft=7.0)]),
        SpaceSpec(id="ai_g_foyer", name="Entry Passage", type="passage", position=Position2D(x_ft=bx + stair_w, z_ft=bz + pooja_d), size=Size2D(width_ft=pooja_w, length_ft=_round_half(r1 - pooja_d)), area_sqft=pooja_w * _round_half(r1 - pooja_d), ceiling_height_ft=wall_h, floor_material="vitrified", include_in_carpet=True),
        SpaceSpec(id="ai_g_park", name="Car Parking", type="parking", position=Position2D(x_ft=bx + left_w, z_ft=bz), size=Size2D(width_ft=right_w, length_ft=r1), area_sqft=right_w * r1, ceiling_height_ft=wall_h, floor_material="concrete", include_in_carpet=False),
        SpaceSpec(id="ai_g_dining", name="Dining Hall", type="dining", position=Position2D(x_ft=bx, z_ft=bz + r1), size=Size2D(width_ft=left_w, length_ft=din_d), area_sqft=left_w * din_d, ceiling_height_ft=wall_h, floor_material="vitrified", include_in_carpet=True, windows=[WindowSpec(id="ai_wd", wall="W", offset_ft=din_d / 2, width_ft=min(4.5, max(2.0, din_d - 1.5)), height_ft=4.5, sill_height_ft=3.0)]),
        SpaceSpec(id="ai_g_bath", name="Common Bath", type="bathroom", position=Position2D(x_ft=bx, z_ft=bz + r1 + din_d), size=Size2D(width_ft=bath_w, length_ft=bath_d), area_sqft=bath_w * bath_d, ceiling_height_ft=wall_h, floor_material="ceramic", include_in_carpet=True, doors=[DoorSpec(id="ai_db", wall="E", offset_ft=bath_d / 2, width_ft=2.5, height_ft=7.0)], windows=[WindowSpec(id="ai_wb", wall="W", offset_ft=bath_d / 2, width_ft=min(2.0, max(1.25, bath_d - 1.0)), height_ft=1.5, sill_height_ft=6.0, kind="ventilator")]),
        SpaceSpec(id="ai_g_lobby", name="Wash Lobby", type="passage", position=Position2D(x_ft=bx + bath_w, z_ft=bz + r1 + din_d), size=Size2D(width_ft=_round_half(left_w - bath_w), length_ft=bath_d), area_sqft=_round_half(left_w - bath_w) * bath_d, ceiling_height_ft=wall_h, floor_material="vitrified", include_in_carpet=True),
        SpaceSpec(id="ai_g_living", name="Living Hall", type="living", position=Position2D(x_ft=bx + left_w, z_ft=bz + r1), size=Size2D(width_ft=right_w, length_ft=r2), area_sqft=right_w * r2, ceiling_height_ft=wall_h, floor_material="marble", include_in_carpet=True, doors=[DoorSpec(id="ai_dm", wall="N", offset_ft=right_w / 2, width_ft=min(4.0, max(3.0, right_w - 2.0)), height_ft=7.0, kind="double_door")], windows=[WindowSpec(id="ai_wl", wall="E", offset_ft=r2 / 2, width_ft=min(5.0, max(2.5, r2 - 2.5)), height_ft=4.5, sill_height_ft=3.0)], furniture=[SpaceFurniture(id="ai_fs", kind="sofa_l", x_ft=right_w * 0.55, z_ft=r2 * 0.55, width_ft=min(7.0, right_w - 2), depth_ft=min(5.0, r2 - 3), height_ft=2.8, rotation_deg=180)]),
        SpaceSpec(id="ai_g_bed1", name="Parents Bedroom", type="bedroom", position=Position2D(x_ft=bx, z_ft=bz + r1 + r2), size=Size2D(width_ft=left_w, length_ft=r3), area_sqft=left_w * r3, ceiling_height_ft=wall_h, floor_material="wood", include_in_carpet=True, doors=[DoorSpec(id="ai_dbed", wall="N", offset_ft=left_w * 0.72, width_ft=3.0, height_ft=7.0)], windows=[WindowSpec(id="ai_wbed", wall="S", offset_ft=left_w / 2, width_ft=min(4.5, max(2.5, left_w - 2.0)), height_ft=4.5, sill_height_ft=3.0)], furniture=[SpaceFurniture(id="ai_fbed", kind="bed_king", x_ft=left_w / 2, z_ft=r3 / 2, width_ft=min(6.0, left_w - 2), depth_ft=min(6.5, r3 - 2), height_ft=2.2)]),
        SpaceSpec(id="ai_g_kitchen", name="Modular Kitchen", type="kitchen", position=Position2D(x_ft=bx + left_w, z_ft=bz + r1 + r2), size=Size2D(width_ft=_round_half(right_w - util_w), length_ft=r3), area_sqft=_round_half(right_w - util_w) * r3, ceiling_height_ft=wall_h, floor_material="granite", include_in_carpet=True, windows=[WindowSpec(id="ai_wk", wall="S", offset_ft=_round_half(right_w - util_w) / 2, width_ft=min(4.0, max(2.0, right_w - util_w - 1.5)), height_ft=3.5, sill_height_ft=3.5)]),
        SpaceSpec(id="ai_g_util", name="Utility", type="utility", position=Position2D(x_ft=bx + left_w + _round_half(right_w - util_w), z_ft=bz + r1 + r2), size=Size2D(width_ft=util_w, length_ft=r3), area_sqft=util_w * r3, ceiling_height_ft=wall_h, floor_material="ceramic", include_in_carpet=False, doors=[DoorSpec(id="ai_du", wall="W", offset_ft=r3 / 2, width_ft=2.5, height_ft=7.0)]),
    ]

    floors: list[FloorSpec] = [
        FloorSpec(
            id="ground",
            name="Ground Floor",
            level_index=0,
            default_wall_height_ft=wall_h,
            slab_thickness_ft=0.5,
            default_exterior_wall_thickness_in=ext_wall_in,
            default_interior_wall_thickness_in=4.5,
            built_up_area=BuiltUpAreaSpec(
                footprint=RectFootprint(x_ft=bx, z_ft=bz, width_ft=bw, length_ft=bl),
                spaces=g_spaces,
                stairs=[StairSpec(id="ai_st_g", position=Position2D(x_ft=bx + 0.5, z_ft=bz + 0.5), size=Size2D(width_ft=max(3.5, stair_w - 1), length_ft=max(5.0, r1 - 1)), direction="S", style="u_turn", steps=17)],
            ),
        )
    ]

    if req.floors >= 2:
        f_spaces = [
            SpaceSpec(id="ai_f_stair", name="Stair Landing", type="staircase", position=Position2D(x_ft=bx, z_ft=bz), size=Size2D(width_ft=stair_w, length_ft=r1), area_sqft=stair_w * r1, ceiling_height_ft=wall_h, floor_material="granite", include_in_carpet=False),
            SpaceSpec(id="ai_f_land", name="Upper Passage", type="passage", position=Position2D(x_ft=bx + stair_w, z_ft=bz), size=Size2D(width_ft=pooja_w, length_ft=r1), area_sqft=pooja_w * r1, ceiling_height_ft=wall_h, floor_material="vitrified", include_in_carpet=True),
            SpaceSpec(id="ai_f_balc", name="Front Balcony", type="balcony", position=Position2D(x_ft=bx + left_w, z_ft=bz), size=Size2D(width_ft=right_w, length_ft=r1), area_sqft=right_w * r1, ceiling_height_ft=3.5, floor_material="terrazzo", include_in_carpet=False, furniture=[SpaceFurniture(id="ai_fsw", kind="swing_jhula", x_ft=right_w / 2, z_ft=r1 / 2, width_ft=min(5.5, right_w - 2), depth_ft=2.4, height_ft=6.0)]),
            SpaceSpec(id="ai_f_lounge", name="Family Lounge", type="living", position=Position2D(x_ft=bx, z_ft=bz + r1), size=Size2D(width_ft=left_w, length_ft=r2), area_sqft=left_w * r2, ceiling_height_ft=wall_h, floor_material="marble", include_in_carpet=True),
            SpaceSpec(id="ai_f_kids", name="Kids Bedroom", type="bedroom", position=Position2D(x_ft=bx + left_w, z_ft=bz + r1), size=Size2D(width_ft=right_w, length_ft=r2), area_sqft=right_w * r2, ceiling_height_ft=wall_h, floor_material="wood", include_in_carpet=True, doors=[DoorSpec(id="ai_dk", wall="N", offset_ft=right_w / 2, width_ft=min(4.5, max(3.0, right_w - 2)), height_ft=7.0, kind="sliding_door")], windows=[WindowSpec(id="ai_wk2", wall="E", offset_ft=r2 / 2, width_ft=min(4.5, max(2.5, r2 - 2)), height_ft=4.5, sill_height_ft=3.0)]),
            SpaceSpec(id="ai_f_master", name="Master Bedroom", type="bedroom", position=Position2D(x_ft=bx, z_ft=bz + r1 + r2), size=Size2D(width_ft=left_w, length_ft=r3), area_sqft=left_w * r3, ceiling_height_ft=wall_h, floor_material="wood", include_in_carpet=True, doors=[DoorSpec(id="ai_dm2", wall="N", offset_ft=left_w / 2, width_ft=3.0, height_ft=7.0)], windows=[WindowSpec(id="ai_wm", wall="S", offset_ft=left_w / 2, width_ft=min(4.5, max(2.5, left_w - 2)), height_ft=4.5, sill_height_ft=3.0)], furniture=[SpaceFurniture(id="ai_fmb", kind="bed_king", x_ft=left_w / 2, z_ft=r3 / 2, width_ft=min(6.0, left_w - 2), depth_ft=min(6.5, r3 - 2), height_ft=2.2)]),
            SpaceSpec(id="ai_f_mbath", name="Master Bath", type="bathroom", position=Position2D(x_ft=bx + left_w, z_ft=bz + r1 + r2), size=Size2D(width_ft=_round_half(right_w * 0.55), length_ft=r3), area_sqft=_round_half(right_w * 0.55) * r3, ceiling_height_ft=wall_h, floor_material="ceramic", include_in_carpet=True, doors=[DoorSpec(id="ai_dmb", wall="W", offset_ft=r3 / 2, width_ft=2.5, height_ft=7.0)], windows=[WindowSpec(id="ai_wmb", wall="S", offset_ft=_round_half(right_w * 0.55) / 2, width_ft=2.0, height_ft=1.5, sill_height_ft=6.0, kind="ventilator")]),
            SpaceSpec(id="ai_f_rbalc", name="Sit-out Balcony", type="balcony", position=Position2D(x_ft=bx + left_w + _round_half(right_w * 0.55), z_ft=bz + r1 + r2), size=Size2D(width_ft=_round_half(right_w - _round_half(right_w * 0.55)), length_ft=r3), area_sqft=_round_half(right_w - _round_half(right_w * 0.55)) * r3, ceiling_height_ft=3.5, floor_material="terrazzo", include_in_carpet=False),
        ]
        floors.append(
            FloorSpec(
                id="first",
                name="First Floor",
                level_index=1,
                default_wall_height_ft=wall_h,
                slab_thickness_ft=0.5,
                default_exterior_wall_thickness_in=ext_wall_in,
                default_interior_wall_thickness_in=4.5,
                built_up_area=BuiltUpAreaSpec(
                    footprint=RectFootprint(x_ft=bx, z_ft=bz, width_ft=bw, length_ft=bl),
                    spaces=f_spaces,
                    stairs=[StairSpec(id="ai_st_f", position=Position2D(x_ft=bx + 0.5, z_ft=bz + 0.5), size=Size2D(width_ft=max(3.5, stair_w - 1), length_ft=max(5.0, r1 - 1)), direction="S", style="u_turn", steps=17)],
                ),
            )
        )

    plan = ArchitecturalPlanDocument(
        schema_version=2,
        unit="ft",
        plot=PlotConfig(
            width_ft=pw,
            length_ft=pl,
            total_area_sqft=pw * pl,
            facing=req.facing,
            road=RoadConfig(
                side=road_side,
                width_ft=req.road_width_ft,
                length_ft=road_len,
                label=f"{int(req.road_width_ft)} ft {road_side} Road",
            ),
            boundary_wall_height_ft=4.5,
            setbacks_ft=SetbacksFt(front=sf, back=sb, left=ss, right=ss),
        ),
        floors=floors,
        notes=f"Generated from prompt: {req.prompt.strip()}",
    )
    report = validate_plan(plan)

    return AIGeneratePlanResponse(
        mode="deterministic_fallback",
        model_used="built-in-vastu-v2-generator",
        summary=(
            f"Generated v2 JSON for {int(pw)}' × {int(pl)}' ({int(pw * pl):,} sq.ft) {req.facing}-facing "
            f"{req.bhk}BHK ({req.floors} floors, {wall_h:g}' height, {ext_wall_in:g}\" walls) with {int(req.road_width_ft)}' road."
        ),
        vastu_notes=[
            f"Road placed on {road_side} side ({int(req.road_width_ft)}' wide, {int(road_len)}' long).",
            "Kitchen in SE quadrant, Pooja room in NE, Master Bedroom in SW.",
            "Staircase stacked at identical (x_ft, z_ft) coordinates across floors.",
        ],
        plan_data=plan,
        validation=report,
    )


def _build_pydantic_ai_model(model_name: str):
    if model_name.startswith("openrouter:") or settings.openrouter_api_key.strip():
        from pydantic_ai.models.openrouter import OpenRouterModel
        from pydantic_ai.providers.openrouter import OpenRouterProvider

        raw_model = model_name.removeprefix("openrouter:")
        if not raw_model:
            raw_model = settings.openrouter_model.strip() or "deepseek/deepseek-v4.1-flash-1214"
        return OpenRouterModel(
            raw_model,
            provider=OpenRouterProvider(
                api_key=settings.openrouter_api_key.strip() or os.environ.get("OPENROUTER_API_KEY"),
                app_title="OneInfra 3D Planner",
            ),
        )
    return model_name


async def generate_plan_with_ai(req: AIGeneratePlanRequest) -> AIGeneratePlanResponse:
    model_name = settings.detected_ai_model
    if not model_name:
        return _deterministic_v2_plan(req)

    if settings.openrouter_api_key and not os.environ.get("OPENROUTER_API_KEY"):
        os.environ["OPENROUTER_API_KEY"] = settings.openrouter_api_key
    if settings.openai_api_key and not os.environ.get("OPENAI_API_KEY"):
        os.environ["OPENAI_API_KEY"] = settings.openai_api_key
    if settings.anthropic_api_key and not os.environ.get("ANTHROPIC_API_KEY"):
        os.environ["ANTHROPIC_API_KEY"] = settings.anthropic_api_key
    if (settings.google_api_key or settings.gemini_api_key) and not os.environ.get("GEMINI_API_KEY"):
        os.environ["GEMINI_API_KEY"] = settings.google_api_key or settings.gemini_api_key

    try:
        from pydantic_ai import Agent, ModelRetry

        model_obj = _build_pydantic_ai_model(model_name)
        agent: Agent[None, _GeneratedLayoutMeta] = Agent(
            model_obj,
            output_type=_GeneratedLayoutMeta,
            retries=3,
            system_prompt=(
                "You are an expert Indian residential architect outputting schema_version=2 ArchitecturalPlanDocument JSON "
                "in FEET (ft) and square feet (sq.ft). STRICT RULES:\n"
                "1. Spaces on the same floor must NEVER overlap and must lie strictly inside built_up_area.footprint.\n"
                "2. Set space.area_sqft = width_ft * length_ft and plot.total_area_sqft = width_ft * length_ft.\n"
                "3. Keep space ceiling_height_ft <= floor.default_wall_height_ft when another floor is above (unless double_height=true with cutout void above).\n"
                "4. Attach doors/windows to space wall sides ('N'|'S'|'E'|'W') with offset_ft strictly within [width_ft/2, wall_length - width_ft/2].\n"
                "5. Put windows ONLY on exterior walls facing setbacks/road, never between two enclosed rooms.\n"
                "6. Give every bedroom, bathroom, utility, pooja, and store a door connecting it to passages/living/dining.\n"
                "7. Stack stairs at identical (x_ft, z_ft) coordinates across floors, and keep furniture coordinates relative to parent space top-left."
            ),
        )

        @agent.output_validator
        def _self_heal_layout(output: _GeneratedLayoutMeta) -> _GeneratedLayoutMeta:
            fixed_plan, _ = auto_fix_plan(output.plan_data)
            report = validate_plan(fixed_plan)
            if not report.valid:
                err_lines = [
                    f"- [{i.code}] {i.json_path}: {i.message} (Tip: {i.suggestion or 'fix geometry'})"
                    for i in report.issues
                    if i.severity == "error"
                ][:8]
                raise ModelRetry(
                    "The generated floor plan has validation errors. Fix all of them and return a valid plan:\n"
                    + "\n".join(err_lines)
                )
            output.plan_data = fixed_plan
            return output

        bu_hint = (
            f" Built-up footprint: {req.built_up_width_ft}ft W x {req.built_up_length_ft}ft L."
            if req.built_up_width_ft and req.built_up_length_ft
            else ""
        )
        base_ctx = (
            f"\nExisting JSON to modify (preserve untouched spaces where possible):\n{req.current_plan.model_dump_json()}"
            if req.current_plan is not None
            else ""
        )
        result = await agent.run(
            f"Create/update a {req.floors}-floor, {req.bhk} BHK Indian house on {req.plot_width_ft}ft W x {req.plot_length_ft}ft L "
            f"{req.facing}-facing plot (road width {req.road_width_ft}ft, wall height {req.wall_height_ft}ft, exterior wall {req.wall_thickness_in}in)."
            f"{bu_hint} Request: {req.prompt}{base_ctx}"
        )
        output: _GeneratedLayoutMeta = result.output
        report = validate_plan(output.plan_data)
        return AIGeneratePlanResponse(
            mode="llm",
            model_used=model_name,
            summary=output.summary,
            vastu_notes=output.vastu_notes,
            plan_data=output.plan_data,
            validation=report,
        )
    except Exception as exc:
        fallback = _deterministic_v2_plan(req)
        fallback.summary = f"(Fallback used — {type(exc).__name__}) {fallback.summary}"
        return fallback
