"""Generate the suite in a fresh Blender process. Dimensions in metres."""
from math import cos, sin, pi, tau
from pathlib import Path
import sys

import bpy
from mathutils import Vector

if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
    raise RuntimeError("Run in background with --factory-startup")

folder = Path(__file__).resolve().parent
out = folder.parents[1] / "frontend/public/architecture"
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1


def material(name, color, rough=.75, metal=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = mat.diffuse_color
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    return mat


oak = material("Smoked oak", (.151, .068, .031), .42)
ink = material("Espresso", (.031, .022, .019), .47)
brass = material("Antique gold", (.71, .39, .13), .28, .78)
ivory = material("Percale", (.94, .89, .8))
linen = material("Flax", (.54, .416, .301))
moss = material("Forest velvet", (.047, .125, .099))
clay = material("Cinnamon", (.47, .145, .062))
mirror = material("Bronze glass", (.24, .19, .15), .18, .7)
glow = material("Lit opal", (1, .8, .48))
bulb = glow.node_tree.nodes.get("Principled BSDF")
bulb.inputs["Emission Color"].default_value = (1, .61, .24, 1)
bulb.inputs["Emission Strength"].default_value = 2.8


def assembly(name):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = .06
    scene.collection.objects.link(obj)
    return obj


def assign(obj, mat, loc, rot=(0, 0, 0)):
    obj.parent = current
    obj.location, obj.rotation_euler = loc, rot
    obj.data.materials.append(mat)
    return obj


def box(mat, loc, size, radius=.005, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.object
    ob.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if radius:
        bevel = ob.modifiers.new("Soft edges", "BEVEL")
        bevel.width = min(min(size)*.47, radius)
        bevel.segments = 3 if radius > .025 else 1
        bevel.harden_normals = True
    return assign(ob, mat, loc, rot)


def cylinder(mat, loc, radius, height, top=None):
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=radius, radius2=top or radius,
                                    depth=height)
    obj = assign(bpy.context.object, mat, loc)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    return obj


def fabric(mat, loc, cols, rows, point, rot=(0, 0, 0)):
    verts = [point(i/cols, j/rows) for j in range(rows+1) for i in range(cols+1)]
    faces = [(k, k+1, k+cols+2, k+cols+1)
             for j in range(rows) for k in range(j*(cols+1), j*(cols+1)+cols)]
    mesh = bpy.data.meshes.new(mat.name)
    mesh.from_pydata(verts, [], faces, shade_flat=False)
    mesh.update()
    obj = bpy.data.objects.new(mat.name, mesh)
    scene.collection.objects.link(obj)
    return assign(obj, mat, loc, rot)


def cushion(mat, loc, w, d, h, tilt):
    # Superellipsoid with pinched ends and small fabric creases.
    def power(x, n):
        return abs(x)**n * (-1 if x < 0 else 1)

    def surface(u, v):
        a, b = tau*u, pi*(v-.5)
        x = power(cos(a)*cos(b), .52)
        y = power(sin(a)*cos(b), .55)
        z = power(sin(b), .7)
        crease = .012*sin(21*x + 3*y)*y**6
        return (x*w/2, y*d/2, z*h/2*(1-.28*x*x)+crease)
    fabric(mat, loc, 24, 12, surface, (tilt, 0, 0))


def publish(pos, rotation=0):
    # Each static finish becomes one draw, even across many slats.
    batches = {}
    for ob in current.children:
        batches.setdefault(ob.active_material, []).append(ob)
    for mat, parts in batches.items():
        bpy.ops.object.select_all(action="DESELECT")
        for ob in parts:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.convert(target="MESH")
        if len(parts) > 1:
            bpy.ops.object.join()
        bpy.context.object.name = current.name + " " + mat.name
    bpy.ops.object.select_all(action="DESELECT")
    for ob in [current, *current.children]:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out/(current.name+".glb")), use_selection=True,
                              export_format="GLB", export_animations=False, export_yup=True)
    current.location = pos
    current.rotation_euler.z = rotation


def repeat(source, pos):
    parent = assembly(source.name)
    parent.location = pos
    for child in source.children:
        ob = child.copy()
        scene.collection.objects.link(ob)
        ob.parent = parent


current = assembly("malabar-king")
box(ink, (0, 0, .09), (1.69, 1.86, .18))
box(oak, (0, 0, .208), (1.94, 2.04, .17), .032)
box(brass, (0, 0, .15), (1.943, 2.043, .006))
box(ink, (0, .985, .60), (1.96, .07, 1.2), .03)
for n in range(8):
    box(linen, ((n-3.5)*.243, .915, .755), (.242, .112, .89), .052)
box(ivory, (0, -.07, .416), (1.84, 1.87, .25), .09)
for sign in [-1, 1]:
    cushion(ivory, (sign*.448, .645, .731), .87, .59, .21, .94)
    cushion(moss, (sign*.406, .443, .675), .74, .48, .20, .82)
cushion(clay, (0, .249, .665), .707, .28, .19, .63)


def blanket(u, v, throw=False):
    x, y = (u-.5)*2, v*1.275-1.065
    z = .608-.235*abs(x)**16-.19*(1-v)**32
    z += .008*sin(17*x+7*v)+.004*cos(43*x-3*v)+.006*cos(17*v+x*8)
    z += .046*v**12
    return (x, y, z + (.021+.004*sin(85*x) if throw else 0))


fabric(ivory, (0, 0, 0), 38, 24, blanket)
fabric(moss, (0, 0, 0), 48, 7, lambda u, v: blanket(u, .106+.31*v+.042*u, True))
for v in (.13, .39):
    fabric(linen, (0, 0, .002), 48, 1, lambda u, t: blanket(u, v+.006*t+.042*u, True))
publish((0, .94, 0))

current = assembly("malabar-nightstand")
box(ink, (0, 0, .09), (.36, .32, .18))
box(oak, (0, 0, .316), (.46, .4, .355), .014)
for z in (.231, .397):
    box(ink, (0, -.203, z), (.432, .011, .158))
    box(brass, (0, -.22, z), (.132, .023, .01))
box(ivory, (0, 0, .51), (.47, .41, .032))
publish((-1.29, 1.70, 0))
repeat(current, (1.29, 1.70, 0))

current = assembly("opal-lamp")
cylinder(brass, (0, 0, .012), .105, .024)
cylinder(moss, (0, 0, .097), .083, .154, .041)
cylinder(brass, (0, 0, .184), .05, .023)
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=.121)
orb = assign(bpy.context.object, glow, (0, 0, .301))
for poly in orb.data.polygons:
    poly.use_smooth = True
publish((-1.29, 1.70, .526))
repeat(current, (1.29, 1.70, .526))

current = assembly("malabar-wardrobe")
box(ink, (0, .023, 1.15), (1.8, .554, 2.3))
for i in (-1, 0, 1):
    x = i*.592
    box(mirror if not i else oak, (x, -.269, 1.15), (.585, .03, 2.2))
    if i:
        for k in range(12):
            box(oak, (x+i*(.27-k*.024), -.29, 1.15), (.014, .012, 2.19), .002)
        box(brass, (x-i*.249, -.302, 1.17), (.013, .036, .86))
    else:
        for z in (.64, 1.66):
            box(brass, (0, -.287, z), (.586, .005, .008))
publish((2.015, .86, 0), -pi/2)

current = assembly("breeze-fan")
for z, radius, height, mat in [(.065,.118,.11,ink), (.021,.119,.012,brass),
                               (.22,.015,.22,brass), (.34,.07,.08,ink)]:
    cylinder(mat, (0, 0, z), radius, height)
for n in range(3):
    a = n*tau/3
    box(oak, (.358*cos(a), .358*sin(a), .071), (.56, .134, .021), .01, (.11, 0, a))
publish((0, .26, 2.42))

current = assembly("flax-curtains")
box(brass, (0, 0, 2.46), (2.16, .025, .025))
for side in (-1, 1):
    def pleat(u, v):
        x = .986*side + (u-.5)*(.43-.09*v) - .112*side
        y = .046*cos(6*tau*u+.38*sin(4*v)) + .013*sin(5*v+2*u)
        return (x, y, .018+2.43*v+.009*cos(6*tau*u)*(1-v))
    fabric(linen, (0, 0, 0), 60, 10, pleat)
publish((-2.16, .23, 0), pi/2)

# Presentation room: the shell, accent wall, rug and lighting stay out of the GLBs.
current = assembly("Room")
box(linen, (0, 2.04, 1.4), (4.72, .08, 2.8))
box(moss, (0, 1.99, 1.14), (3.21, .02, 2.28))
for side in (-1, 1):
    for n in range(20):
        box(oak, (side*(1.63+.035*n), 1.975, 1.4), (.023, .048, 2.8))
    box(brass, (side*1.597, 1.969, 1.14), (.014, .016, 2.28))
box(brass, (0, 1.965, 2.28), (3.21, .015, .015))
for x in (-.442, .442):
    box(oak, (x, 1.944, 1.72), (.733, .04, .79))
    box(ivory, (x, 1.916, 1.72), (.698, .018, .755))
    for i, mat in enumerate((clay, moss, linen)):
        disc = cylinder(mat, (x+(i-1)*.078, 1.90-.004*i, 1.84-i*.125), .167, .004)
        disc.rotation_euler.x = pi/2
box(ivory, (0, 0, 2.84), (4.72, 5, .08))
box(ivory, (2.36, 0, 1.4), (.08, 5, 2.8))
for y, width in ((1.51, .98), (-1.54, 1.92)):
    box(ivory, (-2.36, y, 1.4), (.08, width, 2.8))
for z, height in ((.32,.64),(2.57,.46)):
    box(ivory, (-2.36, .22, z), (.08, 1.60, height))
for y in (-.56,.22,1):
    box(ink, (-2.37, y, 1.49), (.05, .033, 1.7))
box(linen, (0, 0, -.04), (6, 7, .08))
box(ivory, (0, .05, .006), (2.94, 2.41, .012))
for n in (0,1,2):
    box(linen, (0, -1.06+n*.032, .013), (2.81,.013,.002), 0)
scene.world = bpy.data.worlds.new("Daylight")
scene.world.color = (.65, .735, .88)
scene.world.node_tree.nodes.get("Background").inputs["Color"].default_value = (.65,.735,.88,1)
for loc, target, power, size, color in [
    ((-3.25,.22,2), (0,.4,.7), 340, 1.8, (.93,.97,1)),
    ((.4,-2,2.3), (0,1,1), 100, 3, (1,.82,.63)),
    *(( (x,1.76,.84), (x,2,.9), 11,.23,(1,.55,.22)) for x in (-1.29,1.29)),
]:
    bpy.ops.object.light_add(type="AREA", location=loc)
    light = bpy.context.object
    light.data.energy, light.data.size, light.data.color = power, size, color
    light.rotation_euler = (Vector(target)-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add(location=(-.65,-3.31,1.48))
scene.camera = bpy.context.object
scene.camera.rotation_euler = (Vector((.06,.91,1.28))-scene.camera.location).to_track_quat('-Z','Y').to_euler()
scene.camera.data.lens = 23
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1100, 760
scene.render.resolution_percentage = 100
scene.render.filepath = str(folder/'bedroom.png')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(folder/'bedroom.blend'))
bpy.ops.render.render(write_still=True)
