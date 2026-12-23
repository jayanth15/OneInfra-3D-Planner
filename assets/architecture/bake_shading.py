"""Bake reusable soft occlusion into furniture on the workstation, not on the phone."""
from pathlib import Path
import sys
import bpy
import numpy as np

if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
    raise RuntimeError("Run in a new background factory session.")

folder = Path(__file__).resolve().parents[2] / "frontend/public/architecture"
models = ("marina-sofa", "madras-chair", "marina-chaise", "adyar-coffee", "cove-chair",
          "cove-dining", "teak-console", "teak-shelf", "entry-bench", "ficus",
          "malabar-king", "malabar-wardrobe", "malabar-nightstand", "opal-lamp",
          "sage-counter", "brass-hob", "stone-basin", "graphite-chimney", "quartz-island",
          "steel-fridge", "linen-washer", "backlit-mandir",
          "floating-wc", "petal-vanity", "rain-shower", "halo-mirror",
          "fluted-pedestal", "still-water-tub")


def bake(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = folder / (name + ".glb")
    bpy.ops.import_scene.gltf(filepath=str(path))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.world = bpy.data.worlds.new("Bake studio")
    scene.world.light_settings.distance = .42
    items = list(bpy.context.selected_objects)
    meshes = [o for o in items if o.type == 'MESH']
    if any(o.data.color_attributes for o in meshes):
        raise RuntimeError(f"Regenerate {name} before baking to protect existing vertex colors")
    for obj in items:
        obj.select_set(obj.type == "MESH")
    for obj in meshes:
        attr = obj.data.color_attributes.new(name="Soft shadow", type="BYTE_COLOR", domain="POINT")
        obj.data.color_attributes.active_color = attr
    bpy.context.view_layer.objects.active = meshes[0]
    result = bpy.ops.object.bake(type='AO', target='VERTEX_COLORS', use_selected_to_active=False)
    if "FINISHED" not in result:
        raise RuntimeError(f"Occlusion bake failed: {name}")
    for obj in meshes:
        attr = obj.data.color_attributes.active_color
        rgba = np.empty((len(attr.data), 4), dtype=np.float32)
        attr.data.foreach_get("color", rgba.ravel())
        # Keep enough bounce in seams to avoid solid black patches.
        rgba[:, :3] = .28 + .72 * rgba[:, :3].clip(0, 1)
        rgba[:, 3] = 1
        attr.data.foreach_set("color", rgba.ravel())
    for obj in items:
        obj.select_set(True)
    dest = path.with_suffix(".baked.glb")
    bpy.ops.export_scene.gltf(filepath=str(dest), use_selection=True, export_format="GLB",
                              export_vertex_color="ACTIVE", export_animations=False)
    dest.replace(path)


for name in (sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else models):
    if name not in models:
        raise ValueError(name)
    bake(name)
