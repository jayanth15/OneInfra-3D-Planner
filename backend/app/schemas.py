from __future__ import annotations

import math
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Facing = Literal["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
Side = Literal["N", "S", "E", "W"]

RoomType = Literal[
    "living",
    "bedroom",
    "kitchen",
    "bathroom",
    "pooja",
    "dining",
    "balcony",
    "utility",
    "parking",
    "sitout",
    "staircase",
    "study",
    "passage",
    "terrace",
    "store",
    "cutout",
    "custom",
]

FloorMaterial = Literal[
    "vitrified",
    "marble",
    "wood",
    "granite",
    "ceramic",
    "terrazzo",
    "concrete",
    "grass",
]

WallKind = Literal["exterior", "interior", "parapet", "glass"]

DoorKind = Literal[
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
]
DOOR_KINDS: frozenset[str] = frozenset(
    {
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
)
WindowKind = Literal["window", "french_window", "ventilator"]
OpeningKind = Literal[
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
    "window",
    "french_window",
    "ventilator",
]

StairStyle = Literal["straight", "u_turn", "l_turn"]

FurnitureKind = Literal[
    "sofa_l",
    "sofa_3",
    "armchair",
    "coffee_table",
    "tv_unit",
    "bookshelf",
    "shoe_rack",
    "dining_6",
    "dining_4",
    "bed_king",
    "bed_queen",
    "bed_single",
    "wardrobe",
    "study_desk",
    "office_chair",
    "kitchen_counter",
    "kitchen_island",
    "kitchen_chimney",
    "fridge",
    "stove",
    "sink",
    # Sanitary & Bathroom
    "toilet",
    "indian_wc",
    "bidet",
    "urinal",
    "washbasin",
    "double_vanity",
    "pedestal_basin",
    "shower",
    "shower_panel",
    "bathtub",
    "jacuzzi",
    "mirror_cabinet",
    "towel_warmer",
    "exhaust_fan",
    "linen_cabinet",
    "geyser",
    # Laundry & HVAC/Lighting
    "washing_machine",
    "ac_split",
    "ceiling_fan",
    "chandelier",
    # Vehicles & Exterior
    "car",
    "car_sedan",
    "car_ev",
    "two_wheeler",
    "plant",
    "pooja_mandir",
    "swing_jhula",
    "water_tank",
]

# ---------- v2 JSON-First Architectural Schema ----------


class Position2D(BaseModel):
    x_ft: float = Field(description="Distance from plot left/West edge in feet")
    z_ft: float = Field(description="Distance from plot top/North edge in feet")


class Size2D(BaseModel):
    width_ft: float = Field(gt=0, description="Width along X (West-East) in feet")
    length_ft: float = Field(gt=0, description="Length/depth along Z (North-South) in feet")


class RectFootprint(BaseModel):
    x_ft: float = Field(description="Top-left X offset from plot West edge (ft)")
    z_ft: float = Field(description="Top-left Z offset from plot North edge (ft)")
    width_ft: float = Field(gt=0, description="Footprint width along X (ft)")
    length_ft: float = Field(gt=0, description="Footprint length along Z (ft)")


class SetbacksFt(BaseModel):
    front: float = Field(default=3.0, ge=0, description="Setback from road side (ft)")
    back: float = Field(default=2.0, ge=0, description="Setback opposite road side (ft)")
    left: float = Field(default=2.0, ge=0, description="Left/West side setback (ft)")
    right: float = Field(default=2.0, ge=0, description="Right/East side setback (ft)")


class RoadConfig(BaseModel):
    side: Side = Field(default="E", description="Side of plot facing the road (N, S, E, W)")
    width_ft: float = Field(default=30.0, gt=0, description="Road width in feet")
    length_ft: float = Field(default=40.0, ge=0, description="Road frontage length along the plot in feet")
    label: str | None = Field(default=None, description="Optional road label, e.g. '30 ft Main Road'")


class PlotConfig(BaseModel):
    width_ft: float = Field(gt=0, description="Plot width along X (West-East) in feet")
    length_ft: float = Field(gt=0, description="Plot length/depth along Z (North-South) in feet")
    total_area_sqft: float | None = Field(
        default=None,
        description="Optional declared total plot area in sq.ft (validated against width_ft * length_ft)",
    )
    facing: Facing = Field(default="E", description="Vastu plot facing direction")
    road: RoadConfig = Field(default_factory=RoadConfig)
    boundary_wall_height_ft: float = Field(default=4.5, ge=0, le=15)
    setbacks_ft: SetbacksFt = Field(default_factory=SetbacksFt)


class DoorSpec(BaseModel):
    id: str
    wall: Side = Field(description="Wall side of the parent space: N, S, E, or W")
    offset_ft: float = Field(ge=0, description="Center offset from wall start (W->E for N/S, N->S for E/W) in ft")
    width_ft: float = Field(default=3.0, gt=0.5, le=20.0)
    height_ft: float = Field(default=7.0, gt=1.0, le=16.0)
    kind: DoorKind = "door"
    swing: Literal["in", "out", "left", "right"] = "in"


class WindowSpec(BaseModel):
    id: str
    wall: Side = Field(description="Wall side of the parent space: N, S, E, or W")
    offset_ft: float = Field(ge=0, description="Center offset from wall start (W->E for N/S, N->S for E/W) in ft")
    width_ft: float = Field(default=4.5, gt=0.5, le=24.0)
    height_ft: float = Field(default=4.5, gt=0.5, le=14.0)
    sill_height_ft: float = Field(default=3.0, ge=0, le=12.0)
    kind: WindowKind = "window"


class WallDoorSpec(BaseModel):
    id: str
    offset_ft: float = Field(ge=0)
    width_ft: float = Field(default=3.0, gt=0.5, le=20.0)
    height_ft: float = Field(default=7.0, gt=1.0, le=16.0)
    kind: DoorKind = "door"
    swing: Literal["in", "out", "left", "right"] = "in"


class WallWindowSpec(BaseModel):
    id: str
    offset_ft: float = Field(ge=0)
    width_ft: float = Field(default=4.5, gt=0.5, le=24.0)
    height_ft: float = Field(default=4.5, gt=0.5, le=14.0)
    sill_height_ft: float = Field(default=3.0, ge=0, le=12.0)
    kind: WindowKind = "window"


class SpaceFurniture(BaseModel):
    id: str
    kind: FurnitureKind
    x_ft: float = Field(description="Center X inside the parent space (relative to space top-left)")
    z_ft: float = Field(description="Center Z inside the parent space (relative to space top-left)")
    width_ft: float = Field(gt=0.2, le=40.0)
    depth_ft: float = Field(gt=0.2, le=40.0)
    height_ft: float = Field(default=2.5, gt=0.2, le=20.0)
    mount_height_ft: float | None = Field(
        default=None,
        ge=0.0,
        le=20.0,
        description="Optional elevation above floor in ft for wall/ceiling-mounted items (e.g. Split AC at 7.5 ft)",
    )
    rotation_deg: float = 0.0
    label: str | None = None


class SpaceSpec(BaseModel):
    id: str
    name: str
    type: RoomType = "custom"
    position: Position2D
    size: Size2D
    area_sqft: float | None = Field(
        default=None,
        description="Optional declared area in sq.ft (validated against size.width_ft * size.length_ft)",
    )
    ceiling_height_ft: float | None = Field(
        default=None,
        description="Optional room ceiling/wall height override in feet; validated against floor height & upper slab",
    )
    wall_thickness_in: float | None = Field(
        default=None,
        description="Optional wall thickness in inches (e.g. 9 for exterior brick, 4.5 for internal partition)",
    )
    double_height: bool = Field(
        default=False,
        description="Set true for double-height spaces (requires an open 'cutout' void directly above)",
    )
    floor_material: FloorMaterial = "vitrified"
    color: str | None = None
    include_in_carpet: bool = True
    show_label: bool = True
    doors: list[DoorSpec] = Field(default_factory=list)
    windows: list[WindowSpec] = Field(default_factory=list)
    furniture: list[SpaceFurniture] = Field(default_factory=list)


class CustomWallSpec(BaseModel):
    id: str
    start: Position2D
    end: Position2D
    height_ft: float = Field(default=10.0, gt=0.5, le=35.0)
    thickness_in: float = Field(default=9.0, gt=1.0, le=36.0)
    kind: WallKind = "exterior"
    color: str | None = None
    doors: list[WallDoorSpec] = Field(default_factory=list)
    windows: list[WallWindowSpec] = Field(default_factory=list)


class StairSpec(BaseModel):
    id: str
    position: Position2D
    size: Size2D
    direction: Side = "S"
    style: StairStyle = "u_turn"
    steps: int = Field(default=17, ge=4, le=40)


class ColumnSpec(BaseModel):
    id: str
    position: Position2D
    width_in: float = Field(default=9.0, gt=2.0, le=48.0)
    depth_in: float = Field(default=12.0, gt=2.0, le=48.0)


class BuiltUpAreaSpec(BaseModel):
    target_sqft: float | None = Field(
        default=None,
        description="Optional expected built-up area for this floor in sq.ft (checked against computed built-up)",
    )
    footprint: RectFootprint
    spaces: list[SpaceSpec] = Field(default_factory=list)
    custom_walls: list[CustomWallSpec] = Field(default_factory=list)
    stairs: list[StairSpec] = Field(default_factory=list)
    columns: list[ColumnSpec] = Field(default_factory=list)


class FloorSpec(BaseModel):
    traced: bool = Field(default=False, description="Use only supplied wall segments and their openings.")
    id: str
    name: str
    level_index: int = Field(ge=0, le=10)
    default_wall_height_ft: float = Field(default=10.0, gt=4.0, le=30.0)
    slab_thickness_ft: float = Field(default=0.5, gt=0.1, le=2.5)
    default_exterior_wall_thickness_in: float = Field(
        default=9.0,
        gt=1.0,
        le=36.0,
        description="Default exterior masonry wall thickness in inches (standard Indian brick wall is 9 in)",
    )
    default_interior_wall_thickness_in: float = Field(
        default=4.5,
        gt=1.0,
        le=24.0,
        description="Default internal partition wall thickness in inches (standard Indian partition is 4.5 in)",
    )
    built_up_area: BuiltUpAreaSpec


class BrandingConfig(BaseModel):
    company_name: str | None = Field(default=None, max_length=120, description="Builder / engineering firm name")
    tagline: str | None = Field(default=None, max_length=180, description="Short brand tagline")
    phone: str | None = Field(default=None, max_length=40, description="Contact phone / WhatsApp")
    email: str | None = Field(default=None, max_length=120, description="Contact email")
    logo_url: str | None = Field(default=None, max_length=400, description="Optional URL to company logo image")
    prepared_by: str | None = Field(default=None, max_length=120, description="Engineer / designer credit")


class ArchitecturalPlanDocument(BaseModel):
    schema_version: Literal[2] = 2
    unit: Literal["ft"] = "ft"
    plot: PlotConfig
    floors: list[FloorSpec] = Field(min_length=1, max_length=6)
    branding: BrandingConfig | None = None
    notes: str | None = None


# ---------- Compiled Render Models (Read-Only 2D & 3D Viewers) ----------


class CompiledOpening(BaseModel):
    id: str
    wall_id: str
    kind: OpeningKind
    offset_ft: float
    width_ft: float
    height_ft: float
    sill_height_ft: float
    swing: Literal["in", "out", "left", "right"] = "in"


class CompiledWall(BaseModel):
    id: str
    x1: float
    z1: float
    x2: float
    z2: float
    thickness_ft: float
    height_ft: float
    kind: WallKind
    color: str | None = None
    space_ids: list[str] = Field(default_factory=list)


class CompiledRoom(BaseModel):
    id: str
    name: str
    type: RoomType
    x: float
    z: float
    width_ft: float
    length_ft: float
    ceiling_height_ft: float
    floor_material: FloorMaterial
    color: str | None = None
    include_in_carpet: bool
    show_label: bool
    is_cutout: bool = False
    double_height: bool = False


class CompiledFurniture(BaseModel):
    id: str
    space_id: str
    kind: FurnitureKind
    x: float
    z: float
    width_ft: float
    depth_ft: float
    height_ft: float
    rotation_deg: float
    label: str | None = None


class CompiledStair(BaseModel):
    id: str
    x: float
    z: float
    width_ft: float
    length_ft: float
    direction: Side
    style: StairStyle
    steps: int


class CompiledColumn(BaseModel):
    id: str
    x: float
    z: float
    width_ft: float
    depth_ft: float


class CompiledFloor(BaseModel):
    id: str
    name: str
    level_index: int
    default_wall_height_ft: float
    slab_thickness_ft: float
    footprint: RectFootprint
    rooms: list[CompiledRoom]
    walls: list[CompiledWall]
    openings: list[CompiledOpening]
    stairs: list[CompiledStair]
    furniture: list[CompiledFurniture]
    columns: list[CompiledColumn]


# ---------- Validation Models ----------


class ValidationIssue(BaseModel):
    severity: Literal["error", "warning"]
    code: str
    floor_id: str | None = None
    space_id: str | None = None
    json_path: str
    message: str
    suggestion: str | None = None


class FloorAreaSummary(BaseModel):
    floor_id: str
    name: str
    footprint_sqft: float
    carpet_sqft: float
    balcony_sqft: float
    parking_sqft: float
    built_up_sqft: float


class PlanAreaSummary(BaseModel):
    plot_sqft: float
    road_width_ft: float
    road_length_ft: float
    total_carpet_sqft: float
    total_built_up_sqft: float
    total_balcony_sqft: float
    total_parking_sqft: float
    open_setback_sqft: float
    floors: list[FloorAreaSummary]


class ValidationReport(BaseModel):
    valid: bool
    error_count: int
    warning_count: int
    issues: list[ValidationIssue]
    areas: PlanAreaSummary


def compute_area_summary(plan: ArchitecturalPlanDocument) -> PlanAreaSummary:
    plot_sqft = round(plan.plot.width_ft * plan.plot.length_ft, 1)
    floor_summaries: list[FloorAreaSummary] = []
    total_carpet = 0.0
    total_builtup = 0.0
    total_balcony = 0.0
    total_parking = 0.0
    ground_footprint = 0.0

    for idx, floor in enumerate(plan.floors):
        bu = floor.built_up_area
        fp_area = bu.footprint.width_ft * bu.footprint.length_ft
        if idx == 0:
            ground_footprint = fp_area

        carpet = 0.0
        balcony = 0.0
        parking = 0.0
        enclosed = 0.0
        for sp in bu.spaces:
            if sp.type == "cutout" or sp.floor_material == "grass":
                continue
            area = sp.size.width_ft * sp.size.length_ft
            if sp.type in {"balcony", "terrace"}:
                balcony += area
            elif sp.type in {"parking", "sitout"}:
                parking += area
            elif sp.include_in_carpet:
                carpet += area
                enclosed += area
            else:
                enclosed += area

        # Approximate brick wall allowance (9" external / 4.5" internal ≈ ~10-12% over carpet)
        wall_allowance = 0.0
        for cw in bu.custom_walls:
            if cw.kind == "parapet":
                continue
            length = math.hypot(cw.end.x_ft - cw.start.x_ft, cw.end.z_ft - cw.start.z_ft)
            wall_allowance += length * (cw.thickness_in / 12.0) * 0.65

        built_up = enclosed + (enclosed * 0.12 if wall_allowance == 0 else wall_allowance) + balcony * 0.5 + parking * 0.5
        if fp_area > 0 and built_up == 0:
            built_up = fp_area

        floor_summaries.append(
            FloorAreaSummary(
                floor_id=floor.id,
                name=floor.name,
                footprint_sqft=round(fp_area, 1),
                carpet_sqft=round(carpet, 1),
                balcony_sqft=round(balcony, 1),
                parking_sqft=round(parking, 1),
                built_up_sqft=round(built_up, 1),
            )
        )
        total_carpet += carpet
        total_builtup += built_up
        total_balcony += balcony
        total_parking += parking

    return PlanAreaSummary(
        plot_sqft=plot_sqft,
        road_width_ft=plan.plot.road.width_ft,
        road_length_ft=plan.plot.road.length_ft,
        total_carpet_sqft=round(total_carpet, 1),
        total_built_up_sqft=round(total_builtup, 1),
        total_balcony_sqft=round(total_balcony, 1),
        total_parking_sqft=round(total_parking, 1),
        open_setback_sqft=round(max(0.0, plot_sqft - ground_footprint), 1),
        floors=floor_summaries,
    )


# ---------- API Payloads ----------


class LoginRequest(BaseModel):
    email: str
    password: str


class AuthStatusResponse(BaseModel):
    authenticated: bool
    email: str | None = None
    role: Literal["admin", "viewer"] = "viewer"


class ProjectSummaryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    title: str
    subtitle: str
    description: str
    location: str
    status: Literal["published", "draft"]
    bhk_label: str
    facing: str
    plot_width_ft: float
    plot_depth_ft: float
    floor_count: int
    total_carpet_sqft: float
    total_builtup_sqft: float
    plan_data: ArchitecturalPlanDocument
    validation: ValidationReport
    created_at: datetime
    updated_at: datetime


class ProjectCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    slug: str | None = Field(default=None, max_length=120)
    subtitle: str = Field(default="", max_length=240)
    description: str = ""
    location: str = Field(default="", max_length=160)
    status: Literal["published", "draft"] = "draft"
    bhk_label: str = Field(default="3 BHK", max_length=32)
    plan_data: ArchitecturalPlanDocument


class ProjectUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    subtitle: str | None = Field(default=None, max_length=240)
    description: str | None = None
    location: str | None = Field(default=None, max_length=160)
    status: Literal["published", "draft"] | None = None
    bhk_label: str | None = Field(default=None, max_length=32)
    plan_data: ArchitecturalPlanDocument | None = None


class AIGeneratePlanRequest(BaseModel):
    prompt: str = Field(min_length=5, max_length=1500)
    plot_width_ft: float = Field(default=30.0, gt=15, le=120)
    plot_length_ft: float = Field(default=40.0, gt=20, le=150)
    built_up_width_ft: float | None = Field(default=None, gt=10, le=120)
    built_up_length_ft: float | None = Field(default=None, gt=10, le=150)
    wall_height_ft: float = Field(default=10.0, gt=6.5, le=20)
    wall_thickness_in: float = Field(default=9.0, gt=2.0, le=24)
    facing: Facing = "E"
    road_width_ft: float = Field(default=30.0, gt=8, le=120)
    road_length_ft: float | None = None
    floors: int = Field(default=2, ge=1, le=3)
    bhk: int = Field(default=3, ge=1, le=6)
    current_plan: ArchitecturalPlanDocument | None = None


class AIGeneratePlanResponse(BaseModel):
    mode: Literal["llm", "deterministic_fallback"]
    model_used: str
    summary: str
    vastu_notes: list[str]
    plan_data: ArchitecturalPlanDocument
    validation: ValidationReport


class AIStatusResponse(BaseModel):
    llm_configured: bool
    model: str | None = None
    mode: Literal["llm", "deterministic_fallback"]


class VastuCheckItem(BaseModel):
    id: str
    title: str
    status: Literal["pass", "advisory", "na"]
    zone: str
    detail: str


class VastuScorecard(BaseModel):
    score: int
    max_score: int
    grade: str
    checks: list[VastuCheckItem]


class CostEstimateTier(BaseModel):
    tier: Literal["standard", "premium", "luxury"]
    label: str
    rate_per_sqft_inr: int
    estimated_total_inr: int
    estimated_lakhs: float


class PlanAnalysisResponse(BaseModel):
    vastu: VastuScorecard
    cost_tiers: list[CostEstimateTier]
    total_built_up_sqft: float
    column_count: int
    room_count: int


class MCPInfoResponse(BaseModel):
    server_name: str
    http_endpoint: str
    stdio_command: str
    stdio_args: list[str]
    auth_required: bool
    tools: list[str]


class ChatToolCallRecord(BaseModel):
    name: str
    summary: str


class PlanChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=6000)
    current_plan: ArchitecturalPlanDocument | None = None


class PlanChatResponse(BaseModel):
    reply: str
    model: str
    tool_calls: list[ChatToolCallRecord] = Field(default_factory=list)
    plan_modified: bool = False
    project: ProjectSummaryResponse


