export type Facing = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW"
export type Side = "N" | "S" | "E" | "W"
export type AreaUnit = "sqft" | "sqyd" | "sqm"

export type RoomType =
  | "living"
  | "bedroom"
  | "kitchen"
  | "bathroom"
  | "pooja"
  | "dining"
  | "balcony"
  | "utility"
  | "parking"
  | "sitout"
  | "staircase"
  | "study"
  | "passage"
  | "terrace"
  | "store"
  | "cutout"
  | "custom"

export type FloorMaterial =
  | "vitrified"
  | "marble"
  | "wood"
  | "granite"
  | "ceramic"
  | "terrazzo"
  | "concrete"
  | "grass"

export type WallKind = "exterior" | "interior" | "parapet" | "glass"
export type DoorKind =
  | "door"
  | "open_door"
  | "double_door"
  | "open_double_door"
  | "sliding_door"
  | "bifold_door"
  | "pocket_door"
  | "french_door"
  | "pivot_door"
  | "arch"
export type WindowKind = "window" | "french_window" | "ventilator"
export type OpeningKind = DoorKind | WindowKind
export type StairStyle = "straight" | "u_turn" | "l_turn"

export type FurnitureKind =
  | "sofa_l"
  | "sofa_3"
  | "armchair"
  | "coffee_table"
  | "tv_unit"
  | "bookshelf"
  | "shoe_rack"
  | "dining_6"
  | "dining_4"
  | "bed_king"
  | "bed_queen"
  | "bed_single"
  | "wardrobe"
  | "study_desk"
  | "office_chair"
  | "kitchen_counter"
  | "kitchen_island"
  | "kitchen_chimney"
  | "fridge"
  | "stove"
  | "sink"
  | "toilet"
  | "indian_wc"
  | "bidet"
  | "urinal"
  | "washbasin"
  | "double_vanity"
  | "pedestal_basin"
  | "shower"
  | "shower_panel"
  | "bathtub"
  | "jacuzzi"
  | "mirror_cabinet"
  | "towel_warmer"
  | "exhaust_fan"
  | "linen_cabinet"
  | "geyser"
  | "washing_machine"
  | "ac_split"
  | "ceiling_fan"
  | "chandelier"
  | "car"
  | "car_sedan"
  | "car_ev"
  | "two_wheeler"
  | "plant"
  | "pooja_mandir"
  | "swing_jhula"
  | "water_tank"

// ---------- v2 JSON-First Authoring Schema ----------

export interface Position2D {
  x_ft: number
  z_ft: number
}

export interface Size2D {
  width_ft: number
  length_ft: number
}

export interface RectFootprint {
  x_ft: number
  z_ft: number
  width_ft: number
  length_ft: number
}

export interface SetbacksFt {
  front: number
  back: number
  left: number
  right: number
}

export interface RoadConfig {
  side: Side
  width_ft: number
  length_ft: number
  label?: string | null
}

export interface PlotConfig {
  width_ft: number
  length_ft: number
  total_area_sqft?: number | null
  facing: Facing
  road: RoadConfig
  boundary_wall_height_ft: number
  setbacks_ft: SetbacksFt
}

export interface DoorSpec {
  id: string
  wall: Side
  offset_ft: number
  width_ft: number
  height_ft: number
  kind: DoorKind
  swing?: "in" | "out" | "left" | "right"
}

export interface WindowSpec {
  id: string
  wall: Side
  offset_ft: number
  width_ft: number
  height_ft: number
  sill_height_ft: number
  kind: WindowKind
}

export interface WallDoorSpec {
  id: string
  offset_ft: number
  width_ft: number
  height_ft: number
  kind: DoorKind
  swing?: "in" | "out" | "left" | "right"
}

export interface WallWindowSpec {
  id: string
  offset_ft: number
  width_ft: number
  height_ft: number
  sill_height_ft: number
  kind: WindowKind
}

export interface SpaceFurniture {
  id: string
  kind: FurnitureKind
  x_ft: number
  z_ft: number
  width_ft: number
  depth_ft: number
  height_ft: number
  mount_height_ft?: number | null
  rotation_deg: number
  label?: string | null
}

export interface SpaceSpec {
  id: string
  name: string
  type: RoomType
  position: Position2D
  size: Size2D
  area_sqft?: number | null
  ceiling_height_ft?: number | null
  wall_thickness_in?: number | null
  double_height?: boolean
  floor_material: FloorMaterial
  color?: string | null
  include_in_carpet: boolean
  show_label: boolean
  doors: DoorSpec[]
  windows: WindowSpec[]
  furniture: SpaceFurniture[]
}

export interface CustomWallSpec {
  id: string
  start: Position2D
  end: Position2D
  height_ft: number
  thickness_in: number
  kind: WallKind
  color?: string | null
  doors: WallDoorSpec[]
  windows: WallWindowSpec[]
}

export interface StairSpec {
  id: string
  position: Position2D
  size: Size2D
  direction: Side
  style: StairStyle
  steps: number
}

export interface ColumnSpec {
  id: string
  position: Position2D
  width_in: number
  depth_in: number
}

export interface BuiltUpAreaSpec {
  target_sqft?: number | null
  footprint: RectFootprint
  spaces: SpaceSpec[]
  custom_walls: CustomWallSpec[]
  stairs: StairSpec[]
  columns: ColumnSpec[]
}

export interface FloorSpec {
  traced?: boolean
  id: string
  name: string
  level_index: number
  default_wall_height_ft: number
  slab_thickness_ft: number
  default_exterior_wall_thickness_in?: number
  default_interior_wall_thickness_in?: number
  built_up_area: BuiltUpAreaSpec
}

export interface BrandingConfig {
  company_name?: string | null
  tagline?: string | null
  phone?: string | null
  email?: string | null
  logo_url?: string | null
  prepared_by?: string | null
}

export interface ArchitecturalPlanDocument {
  schema_version: 2
  unit: "ft"
  plot: PlotConfig
  floors: FloorSpec[]
  branding?: BrandingConfig | null
  notes?: string | null
}

// ---------- Compiled Read-Only Render Models ----------

export interface CompiledOpening {
  id: string
  wall_id: string
  kind: OpeningKind
  offset_ft: number
  width_ft: number
  height_ft: number
  sill_height_ft: number
  swing: "in" | "out" | "left" | "right"
}

export interface CompiledWall {
  id: string
  x1: number
  z1: number
  x2: number
  z2: number
  thickness_ft: number
  height_ft: number
  kind: WallKind
  color?: string | null
  space_ids: string[]
}

export interface CompiledRoom {
  id: string
  name: string
  type: RoomType
  x: number
  z: number
  width_ft: number
  length_ft: number
  ceiling_height_ft: number
  floor_material: FloorMaterial
  color?: string | null
  include_in_carpet: boolean
  show_label: boolean
  is_cutout: boolean
  double_height: boolean
}

export interface CompiledFurniture {
  id: string
  space_id: string
  kind: FurnitureKind
  x: number
  z: number
  width_ft: number
  depth_ft: number
  height_ft: number
  mount_height_ft: number
  rotation_deg: number
  label?: string | null
}

export interface CompiledStair {
  id: string
  x: number
  z: number
  width_ft: number
  length_ft: number
  direction: Side
  style: StairStyle
  steps: number
}

export interface CompiledColumn {
  id: string
  x: number
  z: number
  width_ft: number
  depth_ft: number
}

export interface CompiledFloor {
  id: string
  name: string
  level_index: number
  default_wall_height_ft: number
  slab_thickness_ft: number
  footprint: RectFootprint
  rooms: CompiledRoom[]
  walls: CompiledWall[]
  openings: CompiledOpening[]
  stairs: CompiledStair[]
  furniture: CompiledFurniture[]
  columns: CompiledColumn[]
}

// ---------- Validation & API Models ----------

export interface ValidationIssue {
  severity: "error" | "warning"
  code: string
  floor_id?: string | null
  space_id?: string | null
  json_path: string
  message: string
  suggestion?: string | null
}

export interface FloorAreaSummary {
  floor_id: string
  name: string
  footprint_sqft: number
  carpet_sqft: number
  balcony_sqft: number
  parking_sqft: number
  built_up_sqft: number
}

export interface PlanAreaSummary {
  plot_sqft: number
  road_width_ft: number
  road_length_ft: number
  total_carpet_sqft: number
  total_built_up_sqft: number
  total_balcony_sqft: number
  total_parking_sqft: number
  open_setback_sqft: number
  floors: FloorAreaSummary[]
}

export interface ValidationReport {
  valid: boolean
  error_count: number
  warning_count: number
  issues: ValidationIssue[]
  areas: PlanAreaSummary
}

export interface AuthStatus {
  authenticated: boolean
  email: string | null
  role: "admin" | "viewer"
}

export interface ProjectRecord {
  id: number
  slug: string
  title: string
  subtitle: string
  description: string
  location: string
  status: "published" | "draft"
  bhk_label: string
  facing: string
  plot_width_ft: number
  plot_depth_ft: number
  floor_count: number
  total_carpet_sqft: number
  total_builtup_sqft: number
  plan_data: ArchitecturalPlanDocument
  validation: ValidationReport
  created_at: string
  updated_at: string
}

export interface AIStatusResponse {
  llm_configured: boolean
  model: string | null
  mode: "llm" | "deterministic_fallback"
}

export interface AIGeneratePlanRequest {
  prompt: string
  plot_width_ft: number
  plot_length_ft: number
  built_up_width_ft?: number
  built_up_length_ft?: number
  wall_height_ft?: number
  wall_thickness_in?: number
  facing: Facing
  road_width_ft: number
  road_length_ft?: number
  floors: number
  bhk: number
  current_plan?: ArchitecturalPlanDocument
}

export interface AIGeneratePlanResponse {
  mode: "llm" | "deterministic_fallback"
  model_used: string
  summary: string
  vastu_notes: string[]
  plan_data: ArchitecturalPlanDocument
  validation: ValidationReport
}

export interface VastuCheckItem {
  id: string
  title: string
  status: "pass" | "advisory" | "na"
  zone: string
  detail: string
}

export interface VastuScorecard {
  score: number
  max_score: number
  grade: string
  checks: VastuCheckItem[]
}

export interface CostEstimateTier {
  tier: "standard" | "premium" | "luxury"
  label: string
  rate_per_sqft_inr: number
  estimated_total_inr: number
  estimated_lakhs: number
}

export interface PlanAnalysisResponse {
  vastu: VastuScorecard
  cost_tiers: CostEstimateTier[]
  total_built_up_sqft: number
  column_count: number
  room_count: number
}

export interface MCPInfoResponse {
  server_name: string
  http_endpoint: string
  stdio_command: string
  stdio_args: string[]
  auth_required: boolean
  tools: string[]
}

export interface ChatToolCallRecord {
  name: string
  summary: string
}

export interface PlanChatRequest {
  message: string
  current_plan?: ArchitecturalPlanDocument
}

export interface PlanChatResponse {
  reply: string
  model: string
  tool_calls: ChatToolCallRecord[]
  plan_modified: boolean
  project: ProjectRecord
}

