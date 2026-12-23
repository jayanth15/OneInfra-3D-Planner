"""Run with Blender 5.3 --background --factory-startup --python-exit-code 1 --python build.py."""
from pathlib import Path
import math as m
import random
import bpy
from mathutils import Vector

if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in __import__("sys").argv:
    raise RuntimeError("Use an isolated factory-startup background process.")

root = Path(__file__).resolve().parent
out = root.parents[1] / "frontend/public/architecture"
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.unit_settings.system = 'METRIC'
s.unit_settings.scale_length = 1


def finish(name, rgb, rough=.55, metal=0, alpha=1):
    mat = bpy.data.materials.new(name)
    shader = mat.node_tree.nodes.get('Principled BSDF')
    mat.diffuse_color = (*rgb, alpha)
    for socket, value in [('Base Color', mat.diffuse_color), ('Metallic', metal),
                          ('Roughness', rough), ('Alpha', alpha)]:
        shader.inputs[socket].default_value = value
    return mat


wood = finish("Oiled teak", (.36, .135, .045), .39)
bronze = finish("Satin brass", (.79, .44, .15), .29, .78)
dark = finish("Graphite aluminium", (.035, .042, .045), .35, .38)
rubber = finish("Gasket", (.009, .008, .007))
glass = finish("Smoked glass", (.25, .49, .55), .12, .1, .24)
paint = finish("Lime plaster", (.82, .765, .65), .9)
stone = finish("Honed limestone", (.48, .42, .34))
white = finish("Ivory ceramic", (.92, .895, .84), .3)

# Small embedded grain map, sampled in physical space along the stiles.
rng = random.Random(12)
image = bpy.data.images.new("Teak grain", width=256, height=512, alpha=False)
pixels = []
for y in range(512):
    a = y*m.tau/512
    for x in range(256):
        u = x + 3*m.sin(a+x*.032) + 1.3*m.sin(3*a+x*.073)
        t = .87 + .075*m.sin(u*.47) + .045*m.sin(u*1.9) + .035*m.sin(2.8*u+.6*m.sin(a*7))
        t += .08*m.sin(u*.12) + rng.uniform(-.038, .038)
        pixels.extend((.77*t, .46*t, .258*t, 1))
image.pixels[:] = pixels
image.pack()
nodes = wood.node_tree.nodes
tex = nodes.new('ShaderNodeTexImage')
tex.image = image
wood.node_tree.links.new(tex.outputs[0], nodes.get('Principled BSDF').inputs['Base Color'])


def group(name, parent=None, loc=(0, 0, 0)):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = .07
    s.collection.objects.link(ob)
    ob.parent, ob.location = parent, loc
    return ob


def box(parent, mat, size, pos, bevel=.002):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.object
    ob.name = mat.name
    ob.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.parent, ob.location = parent, pos
    ob.data.materials.append(mat)
    if mat == wood:
        uv = ob.data.uv_layers.active.data
        for face in ob.data.polygons:
            for i in face.loop_indices:
                x, y, z = ob.data.vertices[ob.data.loops[i].vertex_index].co
                if size[0] > size[2]:
                    x, z = z, x
                uv[i].uv = ((x+y+pos[0])/.57, (z+pos[2])/2.3)
    if bevel:
        mod = ob.modifiers.new("Edge radius", 'BEVEL')
        mod.width, mod.segments = min(bevel, min(size)*.4), 2
        mod.harden_normals = True
    return ob


def casing(parent, w, h, depth, rail, y, z, mat, bottom=True):
    for side in (-1, 1):
        box(parent, mat, (rail, depth, h), (side*(w-rail)/2, y, z+h/2))
    for height in ([rail/2, h-rail/2] if bottom else [h-rail/2]):
        box(parent, mat, (w-2*rail, depth, rail), (0, y, z+height))


def export(ob, pos):
    # Batch by parent and finish; retain a separately pivoted door leaf.
    batches = {}
    for part in ob.children_recursive:
        if part.type == 'MESH':
            batches.setdefault((part.parent, part.active_material), []).append(part)
    for (parent, mat), parts in batches.items():
        bpy.ops.object.select_all(action='DESELECT')
        for p in parts:
            p.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.convert(target='MESH')
        if len(parts) > 1:
            bpy.ops.object.join()
        bpy.context.object.name = parent.name + " | " + mat.name
    bpy.ops.object.select_all(action='DESELECT')
    for part in [ob, *ob.children_recursive]:
        part.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out/(ob.name+'.glb')), use_selection=True,
                             export_format='GLB', export_animations=False, export_yup=True)
    ob.location = pos


ft = .3048
w, h = 3*ft, 7*ft
door = group("teak-entry-3x7")
casing(door, w, h, .1143, .05, 0, 0, wood, False)
for side in (-1, 1):
    casing(door, w+.074, h+.037, .018, .075, side*.06615, 0, wood, False)
leaf_w, leaf_h = w-.108, h-.063
hinge = group("LeafPivot", door, (-leaf_w/2, -.051, .009))
box(hinge, rubber, (leaf_w, .04, leaf_h), (leaf_w/2, .02, leaf_h/2))
for sign in (-1, 1):
    def panel(mat, x, z, width, height, depth, offset=0):
        box(hinge, mat, (width, depth, height), (x, .02+sign*(.02+offset+depth/2), z))
    for i in range(4):
        panel(wood, .31, (i+.5)*leaf_h/4, .62, leaf_h/4-.004, .007)
    panel(bronze, .628, leaf_h/2, .006, leaf_h, .008)
    for i in range(10):
        panel(wood, .643+i*.017, leaf_h/2, .013, leaf_h, .011)
    for z in (.89, 1.42):
        panel(bronze, .708, z, .028, .028, .055, .011)
    panel(dark, .708, 1.155, .032, .66, .024, .066)
    for end in (.84, 1.47):
        panel(bronze, .708, end, .033, .03, .025, .066)
    panel(bronze, .708, .743, .042, .064, .009, .011)
    panel(rubber, .708, .743, .004, .019, .002, .020)
export(door, (-1.12, 0, 0))

win = group("graphite-slider-4x4")
span = 4*ft
casing(win, span, span, .1143, .042, 0, 0, dark)
for sign in (-1, 1):
    sash = group("Sash_L" if sign < 0 else "Sash_R", win, (sign*.273, sign*.021, .042))
    casing(sash, .588, span-.084, .037, .035, 0, 0, dark)
    box(sash, glass, (.518, .005, span-.154), (0, 0, (span-.084)/2), 0)
    box(sash, bronze, (.012, .012, .125), (sign*.272, -.024, .54))
box(win, stone, (span+.09, .19, .026), (0, -.014, -.013))
export(win, (.73, 0, 3*ft))

switch = group("ivory-switch")
box(switch, white, (.143, .009, .087), (0, -.0045, 0), .004)
box(switch, dark, (.119, .004, .06), (0, -.011, 0))
for i in (-1, 0, 1):
    rocker = box(switch, white, (.037, .009, .056), (i*.039, -.018, 0))
    rocker.rotation_euler.x = .08
export(switch, (-.398, -.05715, 1.16))

# 1 m × 1 m unit wall; keep trim independent of height.
wall = group("plaster-wall-unit")
box(wall, paint, (1, .1143, 1), (0, 0, .5), 0)
export(wall, (0, 0, 0))
base = group("limestone-skirting")
box(base, stone, (1, .014, .1), (0, -.007, .05))
export(base, (0, 0, 0))

# Assemble sample wall from linked instances; no boolean cuts required.
def run(left, right, bottom, top, trim=False):
    unit = wall if bottom == 0 and left == -2.2 else group("Wall segment")
    if unit != wall:
        copy = wall.children[0].copy()
        s.collection.objects.link(copy)
        copy.parent = unit
    unit.location = ((left+right)/2, 0, bottom)
    unit.scale = (right-left, 1, top-bottom)
    if trim:
        sk = base if left == -2.2 else group("Skirting run")
        if sk != base:
            copy = base.children[0].copy()
            s.collection.objects.link(copy)
            copy.parent = sk
        start = left + (.037 if left == dr else 0)
        stop = right - (.037 if right == dl else 0)
        sk.location = ((start+stop)/2, -.05715, 0)
        sk.scale.x = stop-start


dl, dr = -1.12-w/2, -1.12+w/2
wl, wr = .73-span/2, .73+span/2
run(-2.2, dl, 0, 2.85, True)
run(dl, dr, h, 2.85)
run(dr, wl, 0, 2.85, True)
run(wl, wr, 0, 3*ft, True)
run(wl, wr, h, 2.85)
run(wr, 2.2, 0, 2.85, True)
box(None, stone, (30, 30, .05), (0, 0, -.025))
s.world = bpy.data.worlds.new("Soft daylight")
s.world.color = (.68, .77, .9)
for pos, energy, size in [((-3, -3, 5), 420, 2.5), ((3, -2, 3), 130, 3)]:
    bpy.ops.object.light_add(type='AREA', location=pos)
    lamp = bpy.context.object
    lamp.data.energy, lamp.data.size = energy, size
    lamp.rotation_euler = (Vector((0, 0, 1))-lamp.location).to_track_quat('-Z', 'Y').to_euler()
bpy.ops.object.camera_add(location=(-1.85, -7.7, 2.25))
s.camera = bpy.context.object
s.camera.rotation_euler = (Vector((0, 0, 1.38))-s.camera.location).to_track_quat('-Z', 'Y').to_euler()
s.camera.data.lens = 55
s.render.engine = 'CYCLES'
s.cycles.samples = 6
s.cycles.use_denoising = True
s.render.resolution_x, s.render.resolution_y = 1024, 680
s.render.resolution_percentage = 100
s.render.filepath = str(root/'preview.png')
bpy.ops.object.select_all(action='DESELECT')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'joinery.blend'))
bpy.ops.render.render(write_still=True)
