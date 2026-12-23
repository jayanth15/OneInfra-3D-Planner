import type { FloorMaterial, FurnitureKind, RoomType } from "./plan-types"

export interface RoomTypeMeta {
  type: RoomType
  label: string
  fill2d: string
  stroke2d: string
  defaultMaterial: FloorMaterial
  defaultWidthFt: number
  defaultDepthFt: number
  defaultIncludeInCarpet: boolean
}

export const ROOM_TYPES: RoomTypeMeta[] = [
  {
    type: "living",
    label: "Living Hall",
    fill2d: "#eef2ff",
    stroke2d: "#4f46e5",
    defaultMaterial: "marble",
    defaultWidthFt: 14,
    defaultDepthFt: 12,
    defaultIncludeInCarpet: true,
  },
  {
    type: "dining",
    label: "Dining Hall",
    fill2d: "#f5f3ff",
    stroke2d: "#7c3aed",
    defaultMaterial: "vitrified",
    defaultWidthFt: 12,
    defaultDepthFt: 10,
    defaultIncludeInCarpet: true,
  },
  {
    type: "bedroom",
    label: "Bedroom",
    fill2d: "#fef3c7",
    stroke2d: "#d97706",
    defaultMaterial: "wood",
    defaultWidthFt: 12,
    defaultDepthFt: 12,
    defaultIncludeInCarpet: true,
  },
  {
    type: "kitchen",
    label: "Kitchen",
    fill2d: "#fee2e2",
    stroke2d: "#dc2626",
    defaultMaterial: "granite",
    defaultWidthFt: 10,
    defaultDepthFt: 10,
    defaultIncludeInCarpet: true,
  },
  {
    type: "pooja",
    label: "Pooja Room",
    fill2d: "#ffedd5",
    stroke2d: "#ea580c",
    defaultMaterial: "marble",
    defaultWidthFt: 5,
    defaultDepthFt: 5,
    defaultIncludeInCarpet: true,
  },
  {
    type: "bathroom",
    label: "Bathroom",
    fill2d: "#e0f2fe",
    stroke2d: "#0284c7",
    defaultMaterial: "ceramic",
    defaultWidthFt: 6,
    defaultDepthFt: 5,
    defaultIncludeInCarpet: true,
  },
  {
    type: "utility",
    label: "Utility",
    fill2d: "#ecfeff",
    stroke2d: "#0891b2",
    defaultMaterial: "ceramic",
    defaultWidthFt: 4,
    defaultDepthFt: 8,
    defaultIncludeInCarpet: false,
  },
  {
    type: "balcony",
    label: "Balcony",
    fill2d: "#dcfce7",
    stroke2d: "#16a34a",
    defaultMaterial: "terrazzo",
    defaultWidthFt: 12,
    defaultDepthFt: 5,
    defaultIncludeInCarpet: false,
  },
  {
    type: "terrace",
    label: "Terrace",
    fill2d: "#d1fae5",
    stroke2d: "#059669",
    defaultMaterial: "terrazzo",
    defaultWidthFt: 14,
    defaultDepthFt: 12,
    defaultIncludeInCarpet: false,
  },
  {
    type: "parking",
    label: "Car Parking",
    fill2d: "#f1f5f9",
    stroke2d: "#475569",
    defaultMaterial: "concrete",
    defaultWidthFt: 12,
    defaultDepthFt: 14,
    defaultIncludeInCarpet: false,
  },
  {
    type: "sitout",
    label: "Sit-out",
    fill2d: "#ecfdf5",
    stroke2d: "#10b981",
    defaultMaterial: "terrazzo",
    defaultWidthFt: 10,
    defaultDepthFt: 5,
    defaultIncludeInCarpet: false,
  },
  {
    type: "staircase",
    label: "Staircase",
    fill2d: "#f4f4f5",
    stroke2d: "#52525b",
    defaultMaterial: "granite",
    defaultWidthFt: 8,
    defaultDepthFt: 11,
    defaultIncludeInCarpet: false,
  },
  {
    type: "study",
    label: "Study / WFH",
    fill2d: "#ede9fe",
    stroke2d: "#6d28d9",
    defaultMaterial: "wood",
    defaultWidthFt: 8,
    defaultDepthFt: 8,
    defaultIncludeInCarpet: true,
  },
  {
    type: "passage",
    label: "Passage / Foyer",
    fill2d: "#f8fafc",
    stroke2d: "#64748b",
    defaultMaterial: "vitrified",
    defaultWidthFt: 5,
    defaultDepthFt: 8,
    defaultIncludeInCarpet: true,
  },
  {
    type: "store",
    label: "Wardrobe / Store",
    fill2d: "#fef9c3",
    stroke2d: "#ca8a04",
    defaultMaterial: "wood",
    defaultWidthFt: 6,
    defaultDepthFt: 4,
    defaultIncludeInCarpet: true,
  },
  {
    type: "cutout",
    label: "Void / Cutout",
    fill2d: "#f1f5f9",
    stroke2d: "#64748b",
    defaultMaterial: "concrete",
    defaultWidthFt: 10,
    defaultDepthFt: 10,
    defaultIncludeInCarpet: false,
  },
  {
    type: "custom",
    label: "Custom Room",
    fill2d: "#f3f4f6",
    stroke2d: "#4b5563",
    defaultMaterial: "vitrified",
    defaultWidthFt: 10,
    defaultDepthFt: 10,
    defaultIncludeInCarpet: true,
  },
]

export const ROOM_TYPE_MAP: Record<RoomType, RoomTypeMeta> = Object.fromEntries(
  ROOM_TYPES.map((r) => [r.type, r])
) as Record<RoomType, RoomTypeMeta>

export const FLOOR_MATERIALS: Array<{ value: FloorMaterial; label: string; swatch: string }> = [
  { value: "vitrified", label: "Vitrified Tile", swatch: "#eae6df" },
  { value: "marble", label: "Italian Marble", swatch: "#f5f3ee" },
  { value: "wood", label: "Teak Wood", swatch: "#b88a5d" },
  { value: "granite", label: "Kota / Granite", swatch: "#7c7b78" },
  { value: "ceramic", label: "Bath Ceramic", swatch: "#d7e3ea" },
  { value: "terrazzo", label: "Terrazzo / Deck", swatch: "#d8d1c5" },
  { value: "concrete", label: "Parking Paver", swatch: "#a5a7aa" },
  { value: "grass", label: "Lawn Grass", swatch: "#6c9c56" },
]

export const DOOR_KIND_OPTIONS: Array<{ label: string; value: import("./plan-types").DoorKind }> = [
  { label: "Single Flush Door", value: "door" },
  { label: "Open Walk-Through Door", value: "open_door" },
  { label: "Double Main Door", value: "double_door" },
  { label: "Open Double Door", value: "open_double_door" },
  { label: "Sliding Glass (2-Panel)", value: "sliding_door" },
  { label: "Bi-Fold Glass Accordion", value: "bifold_door" },
  { label: "Pocket Sliding Door", value: "pocket_door" },
  { label: "French Double Glass", value: "french_door" },
  { label: "Modern Pivot Door", value: "pivot_door" },
  { label: "Open Archway", value: "arch" },
]

const DOOR_KIND_SET = new Set<string>(DOOR_KIND_OPTIONS.map((d) => d.value))

export function isDoorOpeningKind(kind: string): boolean {
  return DOOR_KIND_SET.has(kind)
}

export type FurnitureCategory =
  | "Living & Dining"
  | "Bedroom & Study"
  | "Kitchen"
  | "Sanitary & Bath"
  | "Wall & Ceiling Appliances"
  | "Cars & Exterior"

export interface FurnitureCatalogItem {
  kind: FurnitureKind
  label: string
  category: FurnitureCategory
  widthFt: number
  depthFt: number
  heightFt: number
  /** Default height above floor (ft) for wall/ceiling mounted appliances like Split AC */
  defaultMountHeightFt?: number
  /** Visual hint: wall-mounted, ceiling-mounted, or floor-standing */
  mountType?: "floor" | "wall" | "ceiling"
}

export const FURNITURE_CATALOG: FurnitureCatalogItem[] = [
  // Living & Dining
  { kind: "sofa_l", label: "Modern L-Shape Sofa", category: "Living & Dining", widthFt: 7.5, depthFt: 5.5, heightFt: 2.8 },
  { kind: "sofa_3", label: "3-Seater Lounge Sofa", category: "Living & Dining", widthFt: 6.5, depthFt: 2.9, heightFt: 2.8 },
  { kind: "armchair", label: "Designer Armchair", category: "Living & Dining", widthFt: 2.8, depthFt: 2.7, heightFt: 2.9 },
  { kind: "coffee_table", label: "Marble Center Table", category: "Living & Dining", widthFt: 3.6, depthFt: 2.1, heightFt: 1.4 },
  { kind: "tv_unit", label: "Fluted TV Wall & OLED", category: "Living & Dining", widthFt: 6.0, depthFt: 1.3, heightFt: 5.2 },
  { kind: "bookshelf", label: "Modern Display Shelf", category: "Living & Dining", widthFt: 4.0, depthFt: 1.2, heightFt: 6.8 },
  { kind: "shoe_rack", label: "Entry Shoe Console", category: "Living & Dining", widthFt: 3.8, depthFt: 1.2, heightFt: 3.0 },
  { kind: "dining_6", label: "6-Seater Marble Dining", category: "Living & Dining", widthFt: 6.0, depthFt: 3.4, heightFt: 2.5 },
  { kind: "dining_4", label: "4-Seater Dining Set", category: "Living & Dining", widthFt: 4.2, depthFt: 3.0, heightFt: 2.5 },

  // Wall & Ceiling Appliances
  { kind: "ac_split", label: "Split AC (Wall-Mounted)", category: "Wall & Ceiling Appliances", widthFt: 3.2, depthFt: 0.85, heightFt: 1.0, defaultMountHeightFt: 7.5, mountType: "wall" },
  { kind: "ceiling_fan", label: "Modern BLDC Ceiling Fan", category: "Wall & Ceiling Appliances", widthFt: 4.2, depthFt: 4.2, heightFt: 1.1, defaultMountHeightFt: 8.8, mountType: "ceiling" },
  { kind: "chandelier", label: "Ring LED Chandelier", category: "Wall & Ceiling Appliances", widthFt: 3.0, depthFt: 3.0, heightFt: 1.8, defaultMountHeightFt: 8.0, mountType: "ceiling" },
  { kind: "kitchen_chimney", label: "Glass Chimney Hood", category: "Wall & Ceiling Appliances", widthFt: 2.8, depthFt: 1.6, heightFt: 2.2, defaultMountHeightFt: 5.2, mountType: "wall" },

  // Bedroom & Study
  { kind: "bed_king", label: "King Bed + Side Lamps", category: "Bedroom & Study", widthFt: 6.4, depthFt: 6.6, heightFt: 3.6 },
  { kind: "bed_queen", label: "Queen Bed + Side Lamps", category: "Bedroom & Study", widthFt: 5.4, depthFt: 6.3, heightFt: 3.5 },
  { kind: "bed_single", label: "Single Upholstered Bed", category: "Bedroom & Study", widthFt: 3.4, depthFt: 6.3, heightFt: 3.2 },
  { kind: "wardrobe", label: "Sliding Glass Wardrobe", category: "Bedroom & Study", widthFt: 5.8, depthFt: 1.9, heightFt: 7.5 },
  { kind: "study_desk", label: "WFH Desk & Monitor", category: "Bedroom & Study", widthFt: 4.2, depthFt: 2.0, heightFt: 2.5 },
  { kind: "office_chair", label: "Ergonomic WFH Chair", category: "Bedroom & Study", widthFt: 2.0, depthFt: 2.0, heightFt: 3.4 },

  // Kitchen & Laundry
  { kind: "kitchen_counter", label: "Sage Handleless Modular Kitchen", category: "Kitchen", widthFt: 8.5, depthFt: 2.1, heightFt: 2.8 },
  { kind: "kitchen_island", label: "Quartz Waterfall Island + Stools", category: "Kitchen", widthFt: 6.0, depthFt: 2.8, heightFt: 3.0 },
  { kind: "stove", label: "Brass 4-Burner Built-In Hob", category: "Kitchen", widthFt: 2.6, depthFt: 1.8, heightFt: 0.3 },
  { kind: "fridge", label: "Brushed Steel French-Door Fridge", category: "Kitchen", widthFt: 2.8, depthFt: 2.4, heightFt: 6.0 },
  { kind: "sink", label: "Stone Rim Basin & Brass Mixer", category: "Kitchen", widthFt: 2.4, depthFt: 1.7, heightFt: 0.9 },
  { kind: "washing_machine", label: "Front-Load Washer in Warm Enamel", category: "Kitchen", widthFt: 2.1, depthFt: 2.1, heightFt: 2.9 },

  // Sanitary & Bath (16 Modern Fixtures!)
  { kind: "toilet", label: "Wall-Hung Rimless WC & Bidet Spray", category: "Sanitary & Bath", widthFt: 1.5, depthFt: 2.1, heightFt: 2.4 },
  { kind: "indian_wc", label: "Indian Squat WC (Orissa Pan)", category: "Sanitary & Bath", widthFt: 1.8, depthFt: 2.2, heightFt: 0.5 },
  { kind: "bidet", label: "Modern Ceramic Bidet", category: "Sanitary & Bath", widthFt: 1.4, depthFt: 2.0, heightFt: 1.5 },
  { kind: "urinal", label: "Sensor Wall Urinal", category: "Sanitary & Bath", widthFt: 1.2, depthFt: 1.1, heightFt: 2.3, defaultMountHeightFt: 2.2, mountType: "wall" },
  { kind: "washbasin", label: "Fluted Walnut Vanity & Halo Mirror", category: "Sanitary & Bath", widthFt: 2.4, depthFt: 1.5, heightFt: 5.6 },
  { kind: "double_vanity", label: "Double Basin Luxury Vanity", category: "Sanitary & Bath", widthFt: 5.0, depthFt: 1.8, heightFt: 5.6 },
  { kind: "pedestal_basin", label: "Sculpted Pedestal Basin", category: "Sanitary & Bath", widthFt: 1.9, depthFt: 1.6, heightFt: 2.8 },
  { kind: "shower", label: "Brass Rain-Shower Glass Enclosure", category: "Sanitary & Bath", widthFt: 3.2, depthFt: 3.2, heightFt: 7.2 },
  { kind: "shower_panel", label: "Rain & Body-Jet Shower Column", category: "Sanitary & Bath", widthFt: 1.1, depthFt: 1.1, heightFt: 5.4, defaultMountHeightFt: 2.0, mountType: "wall" },
  { kind: "bathtub", label: "Freestanding Oval Soak Tub", category: "Sanitary & Bath", widthFt: 5.5, depthFt: 2.7, heightFt: 2.0 },
  { kind: "jacuzzi", label: "Corner Spa Jacuzzi Tub", category: "Sanitary & Bath", widthFt: 5.4, depthFt: 5.4, heightFt: 2.2 },
  { kind: "mirror_cabinet", label: "Illuminated Oak Mirror Cabinet", category: "Sanitary & Bath", widthFt: 2.6, depthFt: 0.65, heightFt: 2.6, defaultMountHeightFt: 4.2, mountType: "wall" },
  { kind: "towel_warmer", label: "Heated Chrome Towel Rail", category: "Sanitary & Bath", widthFt: 1.8, depthFt: 0.45, heightFt: 3.2, defaultMountHeightFt: 3.4, mountType: "wall" },
  { kind: "geyser", label: "Wall Water Heater (Geyser)", category: "Sanitary & Bath", widthFt: 1.3, depthFt: 1.3, heightFt: 2.0, defaultMountHeightFt: 6.8, mountType: "wall" },
  { kind: "exhaust_fan", label: "Bath Exhaust Fan", category: "Sanitary & Bath", widthFt: 1.1, depthFt: 0.45, heightFt: 1.1, defaultMountHeightFt: 7.6, mountType: "wall" },
  { kind: "linen_cabinet", label: "Tall Bath Linen Tower", category: "Sanitary & Bath", widthFt: 1.6, depthFt: 1.4, heightFt: 6.5 },

  // Cars & Exterior
  { kind: "car", label: "Luxury SUV", category: "Cars & Exterior", widthFt: 14.5, depthFt: 6.2, heightFt: 5.6 },
  { kind: "car_sedan", label: "Executive Sedan", category: "Cars & Exterior", widthFt: 14.8, depthFt: 5.9, heightFt: 4.7 },
  { kind: "car_ev", label: "Compact EV Crossover", category: "Cars & Exterior", widthFt: 12.6, depthFt: 5.7, heightFt: 5.1 },
  { kind: "two_wheeler", label: "Electric Scooter / Bike", category: "Cars & Exterior", widthFt: 6.2, depthFt: 2.2, heightFt: 3.6 },
  { kind: "pooja_mandir", label: "Backlit Carved Teak Mandir", category: "Cars & Exterior", widthFt: 3.0, depthFt: 1.6, heightFt: 5.8 },
  { kind: "swing_jhula", label: "Designer Balcony Jhula", category: "Cars & Exterior", widthFt: 5.5, depthFt: 2.5, heightFt: 6.2 },
  { kind: "plant", label: "Fluted Ceramic Planter", category: "Cars & Exterior", widthFt: 1.6, depthFt: 1.6, heightFt: 4.5 },
  { kind: "water_tank", label: "Terrace Overhead Tank", category: "Cars & Exterior", widthFt: 4.2, depthFt: 4.2, heightFt: 5.0 },
]

export const FURNITURE_MAP: Record<FurnitureKind, FurnitureCatalogItem> = Object.fromEntries(
  FURNITURE_CATALOG.map((item) => [item.kind, item])
) as Record<FurnitureKind, FurnitureCatalogItem>
