# OneInfra architectural kit

## Saved surface finishes

Run `node frontend/scripts/build-finishes.mjs` from the workspace root to regenerate
the eight WebP color and height pairs in `frontend/public/architecture/finishes/`.
The viewer caches them by material and keeps a procedural fallback during loading.
Oak, marble, limestone and terrazzo use 1024 px maps; plaster, stair stone,
roof tile and brushed steel use 512 px maps. These files contain no project data.

Use a `sliding_door` with an ID ending in `-lift-door` for a centre-opening lift
entrance. The procedural frame fits the opening and renders its call panel on
local +Z (west for a wall drawn north to south). The matching 2D symbol uses
two opposing leaves.

`joinery.blend` contains the assembled sample wall. `preview.png` is a Cycles render.
To regenerate from the workspace root with Blender 5.3, run:

```sh
blender --background --factory-startup --python-exit-code 1 --python assets/architecture/build.py
```

This replaces the generated scene, preview and five GLBs. Save hand edits separately.

## Placement in the viewer

Files are served under `/architecture/`. GLBs use metres, X along the wall,
Y up, +Z toward the viewer. Convert metres to planner feet once (multiply
by 1/0.3048). Align the root to the local wall direction.

| Asset | Origin and sizing |
| --- | --- |
| `plaster-wall-unit` | Bottom centre, 1 m long × 1 m tall × 0.1143 m thick. Scale X and Y to segment length and height in metres, Z to thickness / 0.1143. |
| `teak-entry-3x7` | Bottom centre of a 3 × 7 ft opening, 4.5 in wall. Allow 37 mm extra trim at each side and above. Rotate `LeafPivot` around local Y for swing. |
| `graphite-slider-4x4` | Bottom centre of a 4 × 4 ft opening. Sill extends 26 mm down and 45 mm past each jamb. Translate `Sash_L` and `Sash_R` along local X. |
| `ivory-switch` | Centre of rear mounting face. Place flush against plaster. |
| `limestone-skirting` | Bottom centre of rear face. Scale X only, stop at door trim. |

Keep `splitWallAroundOpenings` for arbitrary wall sizes and cutaways.
The sample door and window require matching openings. Use the existing
procedural fallback for other sizes, or regenerate frames and leaves to fit.
The GLBs contain movable nodes but no animation clips or interaction logic.

## Malabar bedroom

Run `blender -b --factory-startup --python-exit-code 1 --python assets/architecture/bedroom.py`
to regenerate `bedroom.blend`, `bedroom.png` and the six bedroom GLBs.
Keep hand-edited copies elsewhere. The Blender scene includes staging, art,
wall finishes and area lights for the still. Only the furniture is exported.

The viewer loads a king bed with two nightstands and opal lamps, a wardrobe,
and a fan when those furniture types are present. Nightstands extend about
1.58 ft beyond each side of the bed; reserve clearance when planning.
Full-height exterior bedroom windows get curtains when furniture is visible.
Matching 3 × 7 ft doors in 4.5 in walls and 4 × 4 ft windows use the first
kit in full-wall mode. The procedural wall generator still sizes and cuts walls.
No saved projects are migrated. In Aangan Villa, enter Walk mode and choose
Guest Bedroom to inspect the new assets.

## Living and dining

From the workspace root, run `blender -b --factory-startup --python-exit-code 1 --python assets/architecture/living.py`.
It imports the seating generator, builds the approved mobile sofa and armchair
plus nine companion models in `frontend/public/architecture/`, and replaces
`living/living.blend`, `living/lounge.png` and `living/dining.png`.
The staged renders use the same geometry as the GLBs with studio lighting.
The original high-detail seats remain in `seating/seating.blend`.

The viewer reuses the same sofa for `sofa_3` and `sofa_l`; the latter adds
a separate chaise. The first coffee table in the room guides which edge gets
the chaise. This is a visual fit heuristic, not collision validation. A rug
appears beneath a coffee table when the room permits. The rug, books and
ceramics are decorative and do not create plan entries or cost items.
Dining dimensions describe the tabletop; allow additional clearance for chairs.
The TV unit includes its wall panel and the shoe bench includes a wall mirror.
To check a project, use Walk mode and select the living or dining room.

## Kitchen and pooja

Run `blender -b --factory-startup --python-exit-code 1 --python assets/architecture/kitchen.py`.
It replaces eight GLBs in `frontend/public/architecture/`: `sage-counter`,
`brass-hob`, `stone-basin`, `graphite-chimney`, `quartz-island`, `steel-fridge`,
`linen-washer` and `backlit-mandir`. It also refreshes `kitchen/kitchen.blend`,
`kitchen/kitchen.png` and `kitchen/pooja.png`. The scripts are standalone
atelier scenes; they never connect to the interactive Blender session.

The counter, island, fridge, washer, vanity and shower use physical metric
heights, so the sink, hob and hood align with the kitchen platform at 2.9 ft.
The sink and hob origins sit at the worktop; the hood origin sits at its
mounting height. Scale their width and depth to plan dimensions rather than
squashing height. The island includes two tucked brass stools, the fridge has
a dispenser, and the washer includes a glass door. The mandir includes a
backlit arch, carved lattice sides, a stepped roof, brass bell, marigold toran
and lit diyas; its decoration is visual only.

## Bathrooms

Run `blender -b --factory-startup --python-exit-code 1 --python assets/architecture/bathroom.py`.
It imports helper functions from `kitchen.py`, then replaces six GLBs:
`floating-wc`, `petal-vanity`, `rain-shower`, `halo-mirror`, `fluted-pedestal`
and `still-water-tub`. It also refreshes `bathroom/bathroom.blend`,
`bathroom/bathroom.png` and `bathroom/spa.png`. These are illustrative models,
not construction details. The WC needs a concealed carrier in the wall; its
included bidet spray is decorative. Vanity and mirror are one model, so do not
stack a separate `mirror_cabinet` over it. The shower is a corner enclosure
with stone on its back and right walls; leave those sides against walls.
The tub has an empty bowl and should not be used as a structural tray.
Rebake with `bake_shading.py -- <model names>` after regenerating these GLBs.

## Drawing-based projects

Give the agent a legible photo, scan or PDF with a known dimension. Identify
the revision and floor for each sheet. Check orientation, scale, dimension
chains, wall thicknesses, openings, levels and site data with the owner of
the drawing. Ask for missing information or explicit approval of presentation
assumptions. Never scale an oblique photo by pixel distance alone.

The agent reads the attachment in its own session and calls the backend MCP
tool `import_drawing_draft` with the transcribed v2 document. The tool takes
structured data, not an uploaded file. It creates a new draft. Use one
`custom_walls` entry per segment with opening centres measured along it from
`start`. Rooms still supply rectangular floor surfaces, labels and furniture.
Flag shapes that cannot be represented faithfully. On traced floors, room
edges never generate walls. Compare both views against the original before
publishing; validation cannot verify transcription, closure, access or
ventilation. Keep original sheets outside the public asset directories.

## Walkthrough lighting

After regenerating the unshaded living and bedroom GLBs, run from the root:

```sh
blender -b --factory-startup --python-exit-code 1 --python assets/architecture/bake_shading.py
backend/.venv/bin/python assets/architecture/daylight.py /path/to/exported-project.json
```

The first command adds vertex occlusion once. For a partial rebuild append
`-- marina-sofa` or a list of freshly exported model names without extensions.
The second creates public living-room floor maps and updates the bundled index;
only bake plans approved for public assets. Rebuild the frontend after baking.
Geometry changes invalidate the map; the viewer uses real-time lighting until
rebaked. Furniture is excluded from the floor bake. The sky bake approximates
each storey independently. The directional light follows a selected exterior
window for presentation and does not simulate geographic sun position.
