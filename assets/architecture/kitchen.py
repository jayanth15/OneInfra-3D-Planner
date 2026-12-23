"""Premium modular kitchen and carved pooja mandir. Run in fresh background Blender."""
from math import cos, sin, pi, tau, radians
from pathlib import Path
import random
import sys

import bpy
import numpy as np
from mathutils import Vector

if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
    raise RuntimeError("Run blender -b --factory-startup --python-exit-code 1 --python assets/architecture/kitchen.py")

folder = Path(__file__).resolve().parent
out = folder.parents[1] / "frontend/public/architecture"
renders = folder / "kitchen"
out.mkdir(exist_ok=True, parents=True)
renders.mkdir(exist_ok=True)
scene = None
parts = []
bpy.context.preferences.filepaths.save_version = 0


def reset():
    global scene, parts
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.render.engine = "CYCLES"
    scene.cycles.use_denoising = True
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.75
    parts = []


def material(name, rgb, rough=.45, metal=0, emission=None, strength=0):
    m = bpy.data.materials.new(name)
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*rgb, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emission:
        p.inputs["Emission Color"].default_value = (*emission, 1)
        p.inputs["Emission Strength"].default_value = strength
    return m


def image_material(name, pixel_fn, rough=.45, metal=0):
    m = material(name, (.5, .5, .5), rough, metal)
    pixels = pixel_fn()
    image = bpy.data.images.new(name, width=pixels.shape[1], height=pixels.shape[0], alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    m.node_tree.links.new(tex.outputs["Color"], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    return m


def encode(rgb):
    return np.clip(rgb, 0, 1) ** (1 / 2.2)


def quartz_pixels():
    y, x = np.indices((256, 256))
    u, v = x / 256, y / 256
    rng = np.random.default_rng(8)
    warp = .09 * np.sin(2.8 * v + .6 * np.sin(3 * u))
    vein = np.exp(-((np.sin((u * 3.2 + v * 1.7 + warp) * pi)) / .055) ** 2)
    vein2 = np.exp(-((np.sin((u * 6.3 - v * 2.1 + .2)) * 1.0) / .035) ** 2)
    grain = rng.normal(0, .012, x.shape)
    rgb = np.array([.86, .824, .751])[None, None, :] + grain[..., None]
    rgb = rgb * (1 - .29 * vein[..., None]) + np.array([.54, .49, .43])[None, None] * .29 * vein[..., None]
    rgb = rgb * (1 - .16 * vein2[..., None])
    return np.dstack((encode(rgb), np.ones(x.shape))).astype(np.float32)


def steel_pixels():
    rng = np.random.default_rng(13)
    fine = rng.normal(0, .045, (128, 128))
    band = rng.normal(0, .055, (128, 1))
    rgb = np.array([.49, .52, .53])[None, None, :] * (1 + fine[..., None] + band[..., None])
    return np.dstack((encode(rgb), np.ones((128, 128)))).astype(np.float32)


def teak_pixels():
    y, x = np.indices((256, 256))
    u, v = x / 256, y / 256
    rng = np.random.default_rng(93)
    wave = u + .032 * np.sin(3 * v + 2 * u) + .027 * np.sin(2 * v - u)
    shade = 1 + .13 * np.sin(wave * 33) + .10 * np.sin(wave * 9) + .07 * np.cos(wave * 19) + rng.normal(0, .032, x.shape)
    rgb = np.array([.31, .137, .058])[None, None, :] * shade[..., None]
    return np.dstack((encode(rgb), np.ones(x.shape))).astype(np.float32)


def add(obj):
    parts.append(obj)
    return obj


def box(mat, loc, size, bevel=.01, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = o.modifiers.new("Soft edge", "BEVEL")
        mod.width = min(bevel, min(size) * .42)
        mod.segments = 3
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(mat)
    return add(o)


def cyl(mat, loc, radius, depth, rot=(0, 0, 0), bevel=.006, vertices=32, scale=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    if scale:
        o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = o.modifiers.new("Soft edge", "BEVEL")
        mod.width = min(bevel, radius * .28, depth * .32)
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(mat)
    return add(o)


def rod(mat, a, b, radius, vertices=16):
    a, b = Vector(a), Vector(b)
    v = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=v.length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    o.data.materials.append(mat)
    return add(o)


def sphere(mat, loc, scale, bevel=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=1, location=loc)
    o = bpy.context.object
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return add(o)


def torus(mat, loc, major, minor, rot=(0, 0, 0), scale=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=32, minor_segments=10, location=loc, rotation=rot)
    o = bpy.context.object
    if scale:
        o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return add(o)


def tube(mat, points, radius):
    curve = bpy.data.curves.new("Sweep", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    curve.resolution_u = 6
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for p, co in zip(spline.points, points):
        p.co = (*co, 1)
    o = bpy.data.objects.new("Sweep", curve)
    scene.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    o.data.materials.append(mat)
    return add(o)


def arch_panel(mat, base_z, spring_z, width, y, depth=.02, n=24):
    outline = [(-width / 2, base_z), (width / 2, base_z)]
    for i in range(n + 1):
        a = i * pi / n
        outline.append((width / 2 * cos(a), spring_z + (spring_z - base_z) * .72 * sin(a)))
    verts = [(x, y - depth / 2, z) for x, z in outline] + [(x, y + depth / 2, z) for x, z in outline]
    m = len(outline)
    faces = [list(range(m)), list(range(2 * m - 1, m - 1, -1))]
    faces += [[i, (i + 1) % m, (i + 1) % m + m, i + m] for i in range(m)]
    mesh = bpy.data.meshes.new("Inlay")
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("Inlay", mesh)
    scene.collection.objects.link(o)
    o.data.materials.append(mat)
    return add(o)


def export(name, builder):
    reset()
    builder()
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = name
    obj.data.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    for poly in obj.data.polygons:
        poly.use_smooth = True
    bpy.ops.object.shade_auto_smooth(angle=radians(34))
    bpy.ops.export_scene.gltf(filepath=str(out / (name + ".glb")), use_selection=True,
                              export_format="GLB", export_apply=True, export_animations=False)
    return obj


def drawer_handle(mat, x, z, y=-.316, width=.18, vertical=False):
    if vertical:
        rod(mat, (x, y - .022, z - width / 2), (x, y - .022, z + width / 2), .007)
        for dz in (-width / 2, width / 2):
            rod(mat, (x, y, z + dz), (x, y - .022, z + dz), .006)
    else:
        rod(mat, (x - width / 2, y - .022, z), (x + width / 2, y - .022, z), .007)
        for dx in (-width / 2, width / 2):
            rod(mat, (x + dx, y, z), (x + dx, y - .022, z), .006)


def counter():
    quartz = image_material("Ivory quartz", quartz_pixels, .22, .02)
    sage = material("Sage lacquer", (.142, .223, .182), .33)
    sage2 = material("Sage door", (.158, .242, .199), .35)
    ink = material("Shadow plinth", (.033, .039, .036), .5)
    brass = material("Brushed brass", (.61, .36, .135), .25, .86)
    glow = material("Warm LED", (1, .69, .38), .5, emission=(1, .61, .29), strength=2.5)
    box(ink, (0, .048, .06), (2.52, .50, .12), .01)
    box(sage, (0, .022, .475), (2.6, .59, .80), .008)
    box(quartz, (0, 0, .90), (2.64, .65, .04), .01)
    box(quartz, (0, .306, .955), (2.64, .024, .075), .006)
    box(glow, (0, -.235, .872), (2.48, .016, .008), .003)
    # Door and drawer fronts, with shadow reveals.
    box(sage2, (-1.0025, -.298, .495), (.582, .028, .732), .014)
    drawer_handle(brass, -1.25, .79, vertical=True, width=.22)
    drawer_handle(brass, -.755, .79, vertical=True, width=.22)
    for x in (-.5305, -.1775):
        box(sage2, (x, -.298, .495), (.346, .028, .732), .014)
        drawer_handle(brass, x, .79, vertical=True, width=.17)
    box(sage2, (.279, -.298, .495), (.548, .028, .732), .014)
    drawer_handle(brass, .279, .79, vertical=False, width=.20)
    x = (.565 + 1.289) / 2
    for lo, hi in ((.125, .377), (.391, .639), (.653, .861)):
        box(sage2, (x, -.298, (lo + hi) / 2), (.716, .028, hi - lo), .013)
        drawer_handle(brass, x, hi - .06, y=-.328, width=.17)


def hob():
    glass = material("Black ceramic glass", (.008, .011, .014), .09, .38)
    brass = material("Aged brass burner", (.54, .307, .11), .3, .85)
    iron = material("Cast iron", (.026, .028, .031), .55, .68)
    steel = material("Trim", (.32, .35, .36), .22, .84)
    box(glass, (0, 0, -.017), (.76, .46, .034), .008)
    box(steel, (0, 0, -.035), (.775, .475, .006), .002)
    for x in (-.195, .195):
        for y in (-.108, .108):
            cyl(brass, (x, y, .006), .082, .02, bevel=.005)
            torus(iron, (x, y, .024), .058, .011)
            cyl(iron, (x, y, .021), .043, .022, bevel=.004)
            cyl(brass, (x, y, .034), .019, .012, bevel=.003)
            for a in (0, pi / 2, pi / 4, 3 * pi / 4):
                box(iron, (x, y, .044), (.205, .015, .014), .004, (0, 0, a))
    for i, x in enumerate((-.26, -.09, .09, .26)):
        cyl(steel, (x, -.19, .014), .021, .026, bevel=.004)
        box(brass, (x, -.19, .029), (.005, .018, .004), .001, (0, 0, radians(35 + i * 28)))


def basin():
    stone = image_material("Honed quartz", quartz_pixels, .23, .02)
    steel = image_material("Brushed stainless", steel_pixels, .24, .82)
    brass = material("Unlacquered brass", (.61, .35, .12), .23, .9)
    amber = material("Amber glass", (.15, .053, .015), .17, .15)
    ink = material("Drain", (.025, .029, .03), .28, .65)
    w, d = .72, .42
    # Four honed stone rim pieces around a real recessed bowl.
    box(stone, (0, -d / 2 + .033, -.017), (w, .066, .034), .008)
    box(stone, (0, d / 2 - .033, -.017), (w, .066, .034), .008)
    for sx in (-1, 1):
        box(stone, (sx * (w / 2 - .033), 0, -.017), (.066, d - .132, .034), .006)
    box(steel, (0, 0, -.215), (.59, .29, .018), .018)
    for sx in (-1, 1):
        box(steel, (sx * .295, 0, -.104), (.016, .29, .21), .01)
    for sy in (-1, 1):
        box(steel, (0, sy * .145, -.104), (.574, .016, .21), .01)
    cyl(ink, (0, 0, -.198), .026, .006, bevel=.001)
    # Slim brass mixer with a swan neck and lever.
    yb = .166
    cyl(brass, (0, yb, .006), .032, .026, bevel=.006)
    rod(brass, (0, yb, .015), (0, yb, .32), .015)
    tube(brass, [(0, yb, .30), (0, yb, .355), (0, yb - .03, .398), (0, yb - .09, .415),
                 (0, yb - .145, .395), (0, yb - .165, .355), (0, yb - .165, .325)], .013)
    rod(brass, (.026, yb, .04), (.105, yb - .03, .085), .008)
    sphere(brass, (.107, yb - .031, .087), (.012, .012, .012))
    # Amber soap dispenser, a small everyday accessory.
    x = .272
    cyl(amber, (x, .115, .058), .038, .116, bevel=.012)
    cyl(brass, (x, .115, .123), .013, .038, bevel=.003)
    rod(brass, (x, .115, .137), (x, .115, .169), .008)
    rod(brass, (x, .115, .166), (x, .074, .158), .008)


def chimney():
    steel = image_material("Brushed body", steel_pixels, .25, .82)
    glass = material("Smoked glass", (.012, .015, .018), .08, .45)
    ink = material("Filter", (.036, .039, .039), .5, .55)
    brass = material("Bronze trim", (.56, .34, .13), .27, .85)
    warm = material("Hood light", (1, .72, .42), .4, emission=(1, .66, .33), strength=3)
    cyan = material("Touch display", (.42, .79, .86), .4, emission=(.33, .75, .88), strength=1.2)
    # Canopy and slim duct rising to the ceiling.
    box(steel, (0, 0, .065), (.80, .50, .13), .012)
    box(glass, (0, -.252, .068), (.70, .018, .092), .012)
    box(steel, (0, .012, .78), (.34, .28, 1.32), .008)
    box(brass, (0, .012, .174), (.36, .30, .032), .006)
    box(brass, (0, .012, 1.40), (.36, .30, .028), .006)
    for x in (-.186, .186):
        box(steel, (x, .012, .78), (.012, .27, 1.30), .004)
    # Control strip and touch keys.
    box(glass, (0, -.246, .083), (.155, .006, .042), .003)
    for x, m in ((-.04, cyan), (-.01, cyan), (.018, cyan), (.045, warm)):
        cyl(m, (x, -.251, .087), .006, .004, rot=(pi / 2, 0, 0), bevel=0, vertices=12)
    # Baffle filters and LED strip underneath.
    for x in (-.175, .175):
        box(ink, (x, 0, .002), (.33, .36, .018), .006)
        for j in range(7):
            box(steel, (x - .132 + j * .044, 0, -.009), (.018, .34, .014), .003, (0, 0, 0))
    box(warm, (0, -.202, -.001), (.54, .016, .012), .004)


def island():
    quartz = image_material("Waterfall quartz", quartz_pixels, .22, .02)
    sage = material("Sage cabinet", (.158, .242, .199), .35)
    ink = material("Plinth", (.033, .039, .036), .5)
    brass = material("Brushed brass", (.61, .36, .135), .25, .86)
    clay = material("Terracotta linen", (.38, .155, .092), .86)
    top = material("Walnut board", (.17, .076, .033), .43)
    ceramic = material("Sand ceramic", (.72, .63, .49), .32)
    leaf = material("Citrus", (.78, .39, .035), .34)
    box(ink, (0, .07, .06), (1.76, .47, .12), .01)
    box(sage, (0, .077, .47), (1.78, .55, .79), .01)
    for sx in (-1, 1):
        box(quartz, (sx * .917, -.028, .465), (.046, .79, .89), .008)
    box(quartz, (0, -.008, .918), (1.88, .86, .044), .012)
    # Three bays of wide drawers, facing the seating side.
    for x in (-.595, 0, .595):
        for lo, hi in ((.115, .371), (.379, .634), (.642, .855)):
            box(sage, (x, -.211, (lo + hi) / 2), (.57, .026, hi - lo), .013)
            drawer_handle(brass, x, hi - .065, y=-.225, width=.19)
    # Backless stools tucked beneath the breakfast overhang.
    for x in (-.46, .46):
        cyl(brass, (x, -.255, .026), .167, .052, bevel=.012)
        cyl(brass, (x, -.255, .325), .028, .60, bevel=.004)
        cyl(brass, (x, -.255, .626), .175, .036, bevel=.011)
        cyl(clay, (x, -.255, .668), .188, .065, bevel=.028)
        torus(brass, (x, -.255, .215), .108, .012)
    # Styling: walnut serving board with a brass handle, ceramic bowl of citrus.
    box(top, (-.28, .055, .963), (.48, .28, .03), .012, (0, 0, radians(-11)))
    cyl(brass, (-.508, .013, .966), .029, .03, bevel=.006)
    cyl(ceramic, (.34, .035, .969), .115, .038, bevel=.012)
    for x, y, z in ((.30, .015, 1.012), (.38, .075, 1.04), (.377, -.006, 1.049)):
        sphere(leaf, (x, y, z), (.051, .051, .047))
    cyl(brass, (-.61, .01, .947), .078, .012, bevel=.002)


def fridge():
    steel = image_material("Brushed steel", steel_pixels, .26, .8)
    dark = material("Graphite gasket", (.034, .038, .039), .55)
    nickel = material("Satin nickel", (.44, .45, .43), .23, .88)
    glass = material("Display black", (.012, .014, .017), .12)
    cyan = material("Display", (.45, .82, .88), .3, emission=(.35, .76, .87), strength=1.5)
    box(material("Refrigerator shell", (.26, .29, .3), .36, .6), (0, .025, .94), (.89, .67, 1.78), .035)
    box(dark, (0, -.10, .05), (.82, .48, .10), .01)
    for x in (-.36, .36):
        cyl(dark, (x, .20, .025), .035, .05, bevel=.006)
    # Two French doors, slim continuous reveal, lower pull-out freezer.
    for sx in (-1, 1):
        box(steel, (sx * .222, -.325, 1.287), (.434, .065, 1.03), .032)
        rod(nickel, (sx * .06, -.362, 1.04), (sx * .06, -.362, 1.42), .012)
        for z in (1.076, 1.384):
            rod(nickel, (sx * .06, -.352, z), (sx * .06, -.362, z), .009)
    box(steel, (0, -.322, .432), (.89, .07, .64), .035)
    rod(nickel, (-.27, -.367, .713), (.27, -.367, .713), .013)
    for x in (-.25, .25):
        rod(nickel, (x, -.355, .713), (x, -.367, .713), .01)
    # Flush water and ice dispenser on the left door.
    box(dark, (-.226, -.360, 1.295), (.205, .012, .27), .018)
    box(glass, (-.226, -.369, 1.35), (.155, .006, .085), .006)
    for x in (-.278, -.251, -.226, -.201):
        cyl(cyan, (x, -.374, 1.352), .007, .004, rot=(pi / 2, 0, 0), bevel=0, vertices=12)
    box(material("Dispenser metal", (.11, .12, .125), .24, .65), (-.226, -.373, 1.215), (.13, .02, .08), .006)
    box(dark, (-.226, -.382, 1.19), (.145, .012, .016), .004)
    # Crisper badge detail on the freezer drawer.
    box(nickel, (.26, -.361, .52), (.14, .006, .014), .004)


def washer():
    enamel = material("Warm white enamel", (.77, .78, .75), .31)
    dark = material("Graphite fascia", (.025, .031, .035), .28)
    steel = image_material("Brushed rim", steel_pixels, .22, .82)
    glass = material("Blue black glass", (.009, .016, .024), .06, .4)
    inner = material("Inner drum", (.13, .17, .19), .31, .55)
    cyan = material("Washer display", (.38, .79, .9), .3, emission=(.27, .69, .86), strength=1.7)
    box(enamel, (0, .01, .43), (.595, .62, .83), .028)
    box(dark, (0, -.305, .755), (.57, .015, .145), .018)
    box(dark, (-.195, -.312, .783), (.155, .008, .045), .008)
    cyl(steel, (-.16, -.319, .753), .034, .022, rot=(pi / 2, 0, 0), bevel=.006)
    box(glass, (.055, -.316, .763), (.16, .006, .064), .006)
    for x in (-.015, .04, .095):
        cyl(cyan if x != .095 else material("Warm indicator", (1, .6, .3), .4, emission=(1, .37, .18), strength=1.3), (x, -.321, .764), .006, .004, rot=(pi / 2, 0, 0), bevel=0, vertices=12)
    # Door and drum gasket.
    cyl(dark, (0, -.318, .445), .25, .028, rot=(pi / 2, 0, 0), bevel=.012)
    torus(steel, (0, -.34, .445), .22, .023, (pi / 2, 0, 0))
    cyl(glass, (0, -.339, .445), .197, .014, rot=(pi / 2, 0, 0), bevel=.008)
    torus(glass, (0, -.355, .445), .15, .021, (pi / 2, 0, 0))
    cyl(inner, (0, -.348, .445), .095, .008, rot=(pi / 2, 0, 0), bevel=.004)
    box(steel, (.241, -.328, .475), (.032, .065, .11), .012)
    box(material("Detergent pull", (.7, .714, .694), .28), (-.24, -.251, .813), (.10, .014, .018), .004)


def mandir():
    teak = image_material("Carved teak", teak_pixels, .37)
    deep = material("Dark recess", (.041, .02, .012), .5)
    mid = material("Warm teak", (.302, .132, .054), .43)
    brass = material("Antique temple brass", (.64, .39, .13), .26, .86)
    quartz = image_material("Marble threshold", quartz_pixels, .25, .02)
    glow = material("Warm sanctum", (.93, .59, .25), .55, emission=(1, .51, .18), strength=1.1)
    flame = material("Ghee flame", (1, .62, .17), .3, emission=(1, .47, .08), strength=4.2)
    saffron = material("Marigold", (.88, .37, .025), .68)
    gold = material("Yellow marigold", (.93, .61, .055), .7)
    green = material("Leaf", (.047, .15, .027), .61)
    red = material("Kumkum", (.45, .027, .012), .45)
    # Cabinet base with two framed drawers and an inlaid threshold.
    box(deep, (0, 0, .04), (1.0, .52, .08), .012)
    box(teak, (0, .02, .22), (1.08, .58, .29), .02)
    for sx in (-1, 1):
        x = sx * .258
        box(mid, (x, -.276, .222), (.466, .026, .202), .014)
        box(teak, (x, -.293, .222), (.394, .014, .136), .012)
        box(mid, (x, -.302, .222), (.332, .012, .084), .009)
        sphere(brass, (x, -.318, .222), (.025, .016, .025))
        for z in (.145, .299):
            box(brass, (x, -.300, z), (.43, .008, .007), .002)
    box(quartz, (0, -.005, .383), (1.15, .65, .046), .014)
    box(brass, (0, -.327, .385), (1.145, .01, .02), .003)
    # Carved back wall and glowing arched sanctum inlay.
    box(teak, (0, .245, .92), (1.05, .06, .99), .014)
    arch_panel(glow, .565, 1.10, .64, .20, .014)
    # Outer and inner brass arch tracery.
    for width, base, spring, rad, y in ((.83, .49, 1.10, .02, .17), (.68, .555, 1.105, .012, .157)):
        pts = [(-width / 2, y, base)]
        for i in range(25):
            a = pi - i * pi / 24
            pts.append((width / 2 * cos(a), y, spring + (spring - base) * .72 * sin(a)))
        pts.append((width / 2, y, base))
        tube(brass, pts, rad)
    tube(brass, [(0, .155, .495), (0, .155, 1.10), (0, .155, 1.345)], .009)
    for x in (-.24, -.12, .12, .24):
        z = 1.10 + (1.10 - .555) * .72 * (1 - (abs(x) / .34) ** 2) ** .5
        sphere(brass, (x, .153, z), (.026, .018, .026))
    # Pilasters and stepped brackets.
    for sx in (-1, 1):
        for y in (-.238, .212):
            box(mid, (sx * .49, y, .89), (.072, .072, .99), .01)
            for z in (.44, .91, 1.36):
                box(brass, (sx * .49, y, z), (.079, .079, .032), .006)
        for y in (-.236, .215):
            box(teak, (sx * .475, y, 1.385), (.12, .10, .06), .012)
            box(teak, (sx * .424, y, 1.345), (.105, .075, .036), .008)
    # Side jaali panels with carved teak frames.
    for sx in (-1, 1):
        x = sx * .51
        box(mid, (x, 0, .885), (.036, .40, .87), .006)
        for y in (-.19, -.07, .07, .19):
            box(teak, (x, y, .885), (.023, .042, .80), .005)
        for z in (.56, .76, .96, 1.16, 1.34):
            box(teak, (x, 0, z), (.024, .40, .038), .005)
    # Frieze, brass diamonds, and layered temple roof.
    box(teak, (0, -.265, 1.387), (1.13, .08, .112), .014)
    box(brass, (0, -.310, 1.402), (1.12, .008, .012), .002)
    box(brass, (0, -.310, 1.37), (1.12, .008, .007), .002)
    for i in range(9):
        x = (i - 4) * .112
        box(brass, (x, -.311, 1.386), (.038, .009, .038), .003, (0, radians(45), 0))
    for w, d, z, h in ((1.2, .68, 1.465, .052), (1.07, .61, 1.535, .05),
                       (.94, .54, 1.605, .052), (.79, .47, 1.68, .052),
                       (.63, .39, 1.755, .055), (.47, .31, 1.83, .06)):
        box(mid if w > .5 else teak, (0, 0, z), (w, d, h), .016)
        box(brass, (0, -d / 2 - .003, z), (w, .009, .012), .002)
        for sx in (-1, 1):
            box(brass, (sx * (w / 2 - .02), 0, z), (.014, d, .01), .002)
    # Kalash finial and a small hanging brass bell.
    cyl(brass, (0, 0, 1.877), .07, .038, bevel=.008)
    sphere(brass, (0, 0, 1.935), (.078, .078, .082))
    cyl(brass, (0, 0, 2.005), .028, .07, bevel=.004)
    cyl(brass, (0, 0, 2.047), .034, .034, bevel=.012, vertices=24)
    sphere(brass, (0, 0, 2.079), (.022, .022, .03))
    x, y = 0, -.277
    for z in (1.385, 1.35, 1.315):
        torus(brass, (x, y, z), .017, .005, (pi / 2, 0, 0))
    sphere(brass, (x, y, 1.272), (.034, .034, .034))
    cyl(brass, (x, y, 1.223), .058, .083, bevel=.012)
    torus(brass, (x, y, 1.184), .059, .007)
    sphere(brass, (x, y, 1.156), (.023, .023, .025))
    # Marigold toran with leaf pairs.
    for i in range(13):
        x = (i - 6) * .057
        z = 1.46 - .018 * abs(i - 6) / 6 + .022 * sin(i * 1.9)
        sphere(saffron if i % 2 else gold, (x, -.352 - .009 * abs(i - 6) / 6, z), (.029, .028, .03))
        if i % 3 == 0:
            sphere(green, (x + .026, -.349, z + .034), (.034, .017, .015))
    # Paired brass diyas with ghee flames on the threshold.
    for sx in (-1, 1):
        x, y = sx * .40, -.253
        cyl(brass, (x, y, .416), .058, .02, bevel=.006)
        cyl(brass, (x, y, .48), .013, .12, bevel=.003)
        cyl(brass, (x, y, .54), .049, .014, bevel=.005)
        sphere(brass, (x, y, .565), (.057, .057, .033))
        sphere(flame, (x, y, .604), (.014, .014, .038))
        sphere(brass, (x, y, .635), (.007, .007, .017))
    # Small offering bowls and a kalash on the sanctum step.
    cyl(quartz, (0, -.04, .416), .42, .022, bevel=.006)
    for x, m in ((-.17, red), (.17, gold)):
        cyl(brass, (x, .015, .452), .052, .04, bevel=.008)
        sphere(m, (x, .015, .467), (.037, .037, .023))
    cyl(brass, (.0, .10, .495), .05, .12, bevel=.006)
    sphere(mid, (0, .10, .532), (.068, .068, .056))


assets = [
    ("sage-counter", counter), ("brass-hob", hob), ("stone-basin", basin),
    ("graphite-chimney", chimney), ("quartz-island", island),
    ("steel-fridge", fridge), ("linen-washer", washer), ("backlit-mandir", mandir),
]


def import_asset(name, loc=(0, 0, 0), angle=0, metric=True):
    bpy.ops.import_scene.gltf(filepath=str(out / (name + ".glb")))
    anchor = bpy.data.objects.new(name, None)
    scene.collection.objects.link(anchor)
    for o in bpy.context.selected_objects:
        if not o.parent:
            o.parent = anchor
    anchor.location = loc
    anchor.rotation_euler.z = radians(angle)
    return anchor


def studio(width, depth, wall_y, floor_mat, wall_mat):
    box(floor_mat, (0, 0, -.035), (width, depth, .07), .02)
    box(wall_mat, (0, wall_y, 1.5), (width, .12, 3.0), .01)
    box(floor_mat, (0, wall_y - .065, .045), (width, .016, .09), .004)
    scene.world = bpy.data.worlds.new("Soft studio")
    scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.24, .29, .36, 1)
    scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value = .32
    for loc, target, energy, size, color in [
        ((-2.9, -2.8, 2.7), (0, .3, .8), 245, 2.3, (1, .86, .70)),
        ((2.8, -1.7, 2.35), (0, .3, .8), 110, 2.3, (.84, .91, 1)),
        ((.4, .8, 2.75), (0, .1, .9), 65, 1.4, (1, .77, .54)),
    ]:
        bpy.ops.object.light_add(type="AREA", location=loc)
        light = bpy.context.object
        light.data.energy, light.data.size, light.data.color = energy, size, color
        light.rotation_euler = (Vector(target) - light.location).to_track_quat("-Z", "Y").to_euler()


def render(name, path, target, loc, lens=38, res=(1400, 920), samples=28):
    bpy.ops.object.camera_add(location=loc)
    cam = scene.camera = bpy.context.object
    cam.data.lens = lens
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.filepath = str(path)
    if name == "kitchen":
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(renders / "kitchen.blend"))
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    for name, builder in assets:
        export(name, builder)

    # Render the exported GLBs in a sage-and-brass kitchen vignette.
    reset()
    limestone = material("Warm limestone floor", (.38, .34, .28), .58)
    plaster = material("Warm lime plaster", (.49, .45, .38), .82)
    studio(7.0, 5.4, 1.04, limestone, plaster)
    # A thin honed backsplash band and floating shelf behind the counter.
    quartz = image_material("Honed backsplash", quartz_pixels, .26, 0)
    box(quartz, (-.44, .972, 1.03), (3.0, .018, .58), .006)
    box(material("Shelf oak", (.24, .122, .058), .43), (-.44, .89, 1.38), (2.55, .22, .04), .012)
    brass = material("Stage brass", (.61, .36, .135), .25, .86)
    for x in (-1.22, .34):
        rod(brass, (x, .93, 1.28), (x, .93, 1.36), .008)
    import_asset("sage-counter", (-.44, .65, 0))
    import_asset("brass-hob", (-.79, .65, .902))
    import_asset("stone-basin", (-.03, .65, .902))
    import_asset("graphite-chimney", (-.79, .65, 1.57))
    import_asset("quartz-island", (.25, -.68, 0))
    import_asset("steel-fridge", (1.63, .655, 0))
    import_asset("linen-washer", (2.60, .60, 0))
    # Small shelf objects: ceramic bowls, spice jars and a bottle.
    ceramic = material("Cream stoneware", (.68, .61, .49), .32)
    dark = material("Stoneware glaze", (.09, .14, .12), .29)
    for x, mat, r in ((-1.42, ceramic, .085), (-1.17, dark, .064), (-.93, ceramic, .055), (.12, dark, .075)):
        sphere(mat, (x, .88, 1.46 + r * .7), (r, r, r * .86))
    box(material("Recipe book", (.29, .12, .07), .62), (.45, .90, 1.435), (.20, .15, .035), .01, (0, 0, radians(8)))
    render("kitchen", renders / "kitchen.png", (.43, .12, 1.02), (.43, -5.55, 2.28), 35)

    # Warm, intimate pooja niche.
    reset()
    plaster = material("Saffron limewash", (.37, .225, .128), .83)
    stone = material("Temple stone", (.34, .295, .235), .5)
    studio(4.6, 4.0, .78, stone, plaster)
    box(material("Niche back", (.195, .095, .045), .79), (0, .707, 1.27), (1.65, .04, 1.86), .02)
    box(material("Niche shadow", (.17, .085, .04), .8), (0, .68, .47), (1.82, .09, .16), .015)
    scene.view_settings.exposure = -0.55
    import_asset("backlit-mandir", (0, .19, 0))
    for x in (-1.02, 1.02):
        box(plaster, (x, .696, 1.27), (.19, .11, 1.8), .025)
        cyl(brass := material("Sconce brass", (.63, .37, .12), .26, .86), (x, .59, 1.37), .055, .04, rot=(pi / 2, 0, 0), bevel=.012)
        sphere(material("Opal sconce", (1, .76, .43), .4, emission=(1, .55, .23), strength=1.8), (x, .565, 1.37), (.07, .07, .11))
    render("pooja", renders / "pooja.png", (0, .19, .99), (-.92, -3.38, 1.47), 49, (1120, 1120), 32)
