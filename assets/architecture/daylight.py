"""Offline floor irradiance for a reviewed plan. Use backend/.venv/bin/python."""
from pathlib import Path
import json
import math
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / "backend"))


def signature(floor):
    # Match daylightKey() in the browser. Only light-blocking geometry counts:
    # names, furniture and private project details never go in the public index.
    def canonical(value):
        if isinstance(value, list):
            return [canonical(v) for v in value]
        if isinstance(value, dict):
            return {k: canonical(v) for k, v in value.items()
                    if k not in ("name", "id", "furniture", "label", "color", "show_label")
                    and v is not None and v is not False}
        if isinstance(value, (float, int)) and not isinstance(value, bool):
            return math.floor(value * 10000 + .5)
        return value

    data = json.dumps(canonical(floor), sort_keys=True, separators=(",", ":"))
    a, b = 17, 23
    for c in data:
        a = (a * 31 + ord(c)) & 0xffffffff
        b = (b * 131 + ord(c)) & 0xffffffff
    return f"{a:08x}{b:08x}"


def prepare(paths):
    from app.schemas import FloorSpec
    from app.wall_gen import compile_floor

    target = root / "frontend/public/daylight"
    target.mkdir(exist_ok=True)
    index = root / "frontend/lib/daylight-index.json"
    keys = set(json.loads(index.read_text()) if index.exists() else [])
    with tempfile.TemporaryDirectory() as tmp:
        jobs = {}
        for path in paths:
            data = json.loads(Path(path).read_text())
            for floor in data.get("plan_data", data)["floors"]:
                if not any(r["type"] == "living" for r in floor["built_up_area"]["spaces"]):
                    continue
                key = signature(floor)
                jobs[key] = compile_floor(FloorSpec.model_validate(floor)).model_dump(mode="json")
        if not jobs:
            raise ValueError("No living room to bake")
        source = Path(tmp) / "floors.json"
        source.write_text(json.dumps(jobs))
        subprocess.run(["blender", "-b", "--factory-startup", "--python-exit-code", "1",
                        "--python", __file__, "--", str(source)], check=True)
        for image in Path(tmp).glob("*.png"):
            (target / image.name).write_bytes(image.read_bytes())
            keys.add(image.stem)
        index.write_text(json.dumps(sorted(keys), indent=2) + "\n")


def render(source):
    import bpy
    if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
        raise RuntimeError("Use an isolated background session")
    for key, floor in json.loads(source.read_text()).items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 48
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 4
        scene.world = bpy.data.worlds.new("Sky")
        sky = scene.world.node_tree.nodes["Background"]
        sky.inputs["Color"].default_value = (.84, .91, 1, 1)
        sky.inputs["Strength"].default_value = 1.5
        scene.view_settings.view_transform = 'Standard'
        scene.render.resolution_percentage = 100
        scene.render.image_settings.color_mode = 'RGB'
        plaster = bpy.data.materials.new("Warm plaster")
        plaster.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.77,.72,.63,1)
        plaster.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1

        def blocker(x,z,h,w,d,height,angle=0):
            if min(w,d,height) <= 0:
                return
            bpy.ops.mesh.primitive_cube_add(size=1,location=(x,-z,h))
            ob = bpy.context.object
            ob.scale = (w,d,height)
            ob.rotation_euler.z = angle
            ob.data.materials.append(plaster)
            ob.visible_camera = False

        for wall in floor["walls"]:
            if wall["kind"] == "glass":
                continue
            dx, dz = wall["x2"]-wall["x1"],wall["z2"]-wall["z1"]
            length = math.hypot(dx,dz)
            if length < .01:
                continue

            def segment(a,b,low,high):
                t = (a+b)*.5/length
                blocker(wall["x1"]+dx*t,wall["z1"]+dz*t,(low+high)/2,b-a,
                        wall["thickness_ft"],high-low,-math.atan2(dz,dx))

            cursor = 0
            ops = sorted((o for o in floor["openings"] if o["wall_id"] == wall["id"]),
                         key=lambda o:o["offset_ft"])
            for op in ops:
                a = max(cursor,op["offset_ft"]-op["width_ft"]/2)
                b = min(length,op["offset_ft"]+op["width_ft"]/2)
                segment(cursor,a,0,wall["height_ft"])
                segment(a,b,0,op["sill_height_ft"])
                segment(a,b,op["sill_height_ft"]+op["height_ft"],wall["height_ft"])
                cursor = b
            segment(cursor,length,0,wall["height_ft"])
        for c in floor["columns"]:
            h = floor["default_wall_height_ft"]
            blocker(c["x"],c["z"],h/2,c["width_ft"],c["depth_ft"],h)
        for r in floor["rooms"]:
            if r["is_cutout"] or r["type"] in ("terrace","balcony") or r["floor_material"]=="grass":
                continue
            w,d = r["width_ft"],r["length_ft"]
            blocker(r["x"]+w/2,r["z"]+d/2,r["ceiling_height_ft"]+.05,w,d,.1)
        # A neutral diffuse receiver isolates lighting from the viewer's finish.
        bpy.ops.mesh.primitive_plane_add(size=10000)
        receiver = bpy.data.materials.new("Receiver")
        shader = receiver.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = (.66,.66,.66,1)
        shader.inputs["Roughness"].default_value = 1
        bpy.context.object.data.materials.append(receiver)
        bpy.ops.object.camera_add()
        camera = scene.camera = bpy.context.object
        camera.data.type = 'ORTHO'
        camera.rotation_euler = (0,0,0)
        for i,r in enumerate(floor["rooms"]):
            if r["type"] != "living":
                continue
            w,d = r["width_ft"],r["length_ft"]
            camera.location = (r["x"]+w/2,-r["z"]-d/2,50)
            camera.data.ortho_scale = max(w,d)
            scene.render.resolution_x = max(1,round(w*320/max(w,d)))
            scene.render.resolution_y = max(1,round(d*320/max(w,d)))
            scene.render.filepath = str(source.parent/f"{key}-{i}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    if "--" in sys.argv:
        render(Path(sys.argv[-1]))
    else:
        prepare(sys.argv[1:])
