"""Premium sanitaryware collection. Uses the shared atelier helpers in kitchen.py."""
from math import cos, sin, pi, tau, radians
from pathlib import Path
import sys

import bpy
from mathutils import Vector

folder = Path(__file__).resolve().parent
sys.path.insert(0, str(folder))
import kitchen as k

if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
    raise RuntimeError("Run in a fresh background Blender session with --factory-startup")

renders = folder / "bathroom"
renders.mkdir(exist_ok=True)
box, cyl, rod, sphere, torus, tube = k.box, k.cyl, k.rod, k.sphere, k.torus, k.tube


def ring_mesh(mat, profile, n=48):
    """Sweep oval rings along a vertical profile; first and last rings are capped."""
    verts, faces = [], []
    for z, rx, ry in profile:
        verts.extend((rx * cos(t * tau / n), ry * sin(t * tau / n), z) for t in range(n))
    for r in range(len(profile) - 1):
        for i in range(n):
            a, b = r * n + i, r * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    for ring, z in ((0, profile[0][0]), (len(profile) - 1, profile[-1][0])):
        c = len(verts)
        verts.append((0, 0, z))
        for i in range(n):
            a, b = ring * n + i, ring * n + (i + 1) % n
            faces.append((c, b, a) if ring == 0 else (c, a, b))
    mesh = bpy.data.meshes.new("Swept ceramic")
    mesh.from_pydata(verts, [], faces)
    o = bpy.data.objects.new("Swept ceramic", mesh)
    k.scene.collection.objects.link(o)
    o.data.materials.append(mat)
    return k.add(o)


def knob_cross(mat, loc, axis="y", radius=.06, arm=.09, depth=.035):
    x, y, z = loc
    if axis == "y":
        cyl(mat, loc, radius * .34, depth, rot=(pi / 2, 0, 0), bevel=.004)
        for a in (radians(35), radians(125)):
            rod(mat, (x - arm * cos(a), y - .01, z + arm * sin(a)),
                (x + arm * cos(a), y - .01, z - arm * sin(a)), radius * .22)
    else:
        cyl(mat, loc, radius * .34, depth, bevel=.004)
        for a in (radians(35), radians(125)):
            rod(mat, (x - arm * cos(a), y - arm * sin(a), z),
                (x + arm * cos(a), y + arm * sin(a), z), radius * .22)


def wc():
    ceramic = k.material("Glazed vitreous china", (.82, .805, .756), .12)
    seat = k.material("Soft-close seat", (.86, .85, .81), .25)
    dark = k.material("Gasket", (.035, .038, .037), .6)
    brass = k.material("Brushed brass hinges", (.61, .36, .135), .25, .86)
    # Wall-hung rimless pan with a tapered underside and concealed trap shoulder.
    sphere(ceramic, (0, .05, .255), (.175, .235, .15))
    sphere(ceramic, (0, -.035, .325), (.196, .335, .145))
    sphere(dark, (0, -.035, .405), (.196, .336, .017))
    sphere(seat, (0, -.035, .429), (.197, .337, .024))
    sphere(seat, (0, -.035, .451), (.186, .324, .023))
    for sx in (-1, 1):
        cyl(brass, (sx * .082, .16, .436), .019, .012, bevel=.003)
    # A slim combined bidet spray beside the seat adds an Indian bathroom detail.
    for y in (.26, .105):
        cyl(brass, (.172, y, .345), .016, .012, rot=(pi / 2, 0, 0), bevel=.004)
    tube(brass, [(.172, .232, .345), (.172, .19, .265), (.172, .14, .19), (.172, .07, .16),
                 (.172, .0, .18), (.172, -.055, .245)], .009)
    cyl(brass, (.172, -.055, .245), .025, .075, bevel=.008, rot=(radians(-25), 0, 0))


def vanity():
    ceramic = k.material("Glazed ivory ceramic", (.82, .805, .756), .11)
    quartz = k.image_material("Honed quartz top", k.quartz_pixels, .21, .02)
    walnut = k.material("Smoked walnut", (.115, .052, .024), .4)
    walnut2 = k.material("Walnut reed", (.142, .065, .03), .43)
    brass = k.material("Brushed brass", (.61, .36, .135), .24, .86)
    mirror = k.material("Silvered mirror", (.58, .65, .65), .04, 1)
    halo = k.material("Warm halo", (1, .76, .45), .4, emission=(1, .61, .3), strength=2.4)
    dark = k.material("Recess", (.025, .027, .026), .5)
    # Floating two-door vanity with vertical walnut reeding.
    w, d = .80, .45
    box(walnut, (0, .015, .615), (w, d, .32), .028)
    box(walnut, (0, .015, .447), (w * .95, d * .92, .038), .014)
    for side in (-1, 1):
        for i in range(10):
            x = side * (.035 + i * .036)
            cyl(walnut2, (x, -.217, .615), .0175, .296, bevel=.008, vertices=20)
        rod(brass, (side * .075, -.265, .635), (side * .075, -.265, .70), .009)
        for z in (.635, .70):
            rod(brass, (side * .075, -.238, z), (side * .075, -.265, z), .007)
    box(quartz, (0, 0, .895), (.87, .50, .04), .012)
    # Countertop vessel basin, with an open bowl and fine rolled rim.
    ring_mesh(ceramic, [(.915, .12, .10), (.925, .195, .155), (.965, .235, .19),
                        (1.015, .228, .184), (1.05, .224, .18), (1.054, .205, .16),
                        (1.052, .197, .152), (1.01, .201, .156), (.952, .15, .113),
                        (.918, .06, .046)])
    cyl(dark, (0, 0, .919), .028, .004, bevel=.001)
    # Tall deck-mounted brass mixer with a gentle swan neck.
    yb = .155
    cyl(brass, (0, yb, .923), .028, .026, bevel=.006)
    rod(brass, (0, yb, .926), (0, yb, 1.18), .014)
    tube(brass, [(0, yb, 1.16), (0, yb, 1.205), (0, yb - .03, 1.245), (0, yb - .09, 1.26),
                 (0, yb - .145, 1.24), (0, yb - .165, 1.19)], .012)
    rod(brass, (.027, yb, .953), (.098, yb - .03, .987), .008)
    # Round backlit mirror floating above the stone top.
    my = .195
    cyl(walnut, (0, my + .018, 1.49), .342, .032, rot=(pi / 2, 0, 0), bevel=.01)
    cyl(halo, (0, my - .011, 1.49), .35, .016, rot=(pi / 2, 0, 0), bevel=.006)
    cyl(walnut, (0, my - .027, 1.49), .326, .022, rot=(pi / 2, 0, 0), bevel=.008)
    cyl(mirror, (0, my - .042, 1.49), .304, .009, rot=(pi / 2, 0, 0), bevel=.002)
    torus(brass, (0, my - .04, 1.49), .31, .008, (pi / 2, 0, 0))
    # Amber hand wash and a small ceramic tray complete the counter styling.
    amber = k.material("Amber apothecary", (.14, .05, .013), .17, .14)
    x = .275
    cyl(amber, (x, -.075, 1.0), .044, .16, bevel=.012)
    cyl(brass, (x, -.075, 1.089), .015, .036, bevel=.004)
    rod(brass, (x, -.075, 1.105), (x, -.075, 1.14), .008)
    rod(brass, (x, -.075, 1.138), (x, -.115, 1.13), .008)
    box(quartz, (-.27, -.10, .928), (.20, .125, .022), .008, (0, 0, radians(-12)))
    sphere(ceramic, (-.27, -.10, .958), (.058, .047, .022))


def shower():
    stone = k.image_material("Veined travertine", k.quartz_pixels, .33, .02)
    tray = k.material("Honed stone tray", (.42, .38, .33), .55)
    brass = k.material("PVD brushed brass", (.63, .385, .14), .23, .87)
    ink = k.material("Matte bronze frame", (.033, .027, .021), .34, .78)
    glass = k.material("Low-iron glass", (.55, .73, .76), .045, .05)
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = .19
    glass.surface_render_method = "DITHERED" if hasattr(glass, "surface_render_method") else "BLEND"
    amber = k.material("Shampoo amber", (.125, .045, .01), .18, .13)
    ivory = k.material("Soap ivory", (.71, .66, .55), .3)
    w = .96
    box(tray, (0, 0, .045), (w, w, .09), .032)
    box(k.material("Tray inlay", (.27, .235, .195), .42), (0, -.06, .094), (w - .13, w - .22, .012), .012)
    cyl(brass, (0, -.03, .10), .045, .006, bevel=.002)
    # Two fully tiled walls form the corner; glass screens complete the enclosure.
    box(stone, (0, w / 2 - .035, 1.085), (w, .07, 2.13), .014)
    box(stone, (w / 2 - .035, 0, 1.085), (.07, w, 2.13), .014)
    # Recessed shelf niche in the back wall with a brass lip.
    box(k.material("Niche shadow", (.19, .165, .14), .56), (0, w / 2 - .076, 1.32), (.43, .022, .46), .018)
    for z in (1.17, 1.37, 1.57):
        box(stone, (0, w / 2 - .088, z), (.45, .085, .026), .008)
    box(brass, (0, w / 2 - .136, 1.555), (.36, .012, .008), .003)
    for x, h, mat in ((-.075, .17, amber), (.04, .135, ivory), (.145, .195, amber)):
        cyl(mat, (x, w / 2 - .145, 1.596 + h / 2), .035, h, bevel=.01)
        cyl(brass, (x, w / 2 - .145, 1.596 + h + .022), .017, .044, bevel=.004)
    # Frameless glass front and left return.
    gy = -w / 2 + .025
    gx = -w / 2 + .025
    box(glass, (0, gy, 1.115), (w - .045, .014, 2.02), .003)
    box(glass, (gx, .0, 1.115), (.014, w - .045, 2.02), .003)
    for x in (gx, -gx, .0, -w / 2 + .06, w / 2 - .06):
        box(ink, (x, gy, 1.12), (.022, .028, 2.04), .005)
    for y in (gy, 0, gy + w - .06):
        box(ink, (gx, y, 1.12), (.028, .022, 2.04), .005)
    for x in (gx, -gx):
        box(ink, (x, gy, 2.13), (.032, .032, 2.13), .004)
    rod(brass, (.18, gy - .036, .94), (.18, gy - .036, 1.32), .013)
    for z in (.965, 1.295):
        rod(brass, (.18, gy - .016, z), (.18, gy - .036, z), .01)
    # Brass rain arm, slim overhead rain head, wall mixer and hand shower.
    yb = w / 2 - .085
    tube(brass, [(0, yb, 2.02), (0, .21, 2.075), (0, .04, 2.08), (0, .015, 2.035)], .022)
    cyl(brass, (0, .0, 2.018), .163, .024, bevel=.012)
    cyl(ink, (0, 0, 2.003), .139, .008, bevel=.002)
    for x in [i * .035 - .14 for i in range(9)]:
        for y in [j * .035 - .14 for j in range(9)]:
            if x * x + y * y < .133 ** 2:
                cyl(brass, (x, y, 1.994), .006, .012, bevel=0, vertices=10)
    cyl(brass, (0, yb - .01, 1.11), .072, .028, rot=(pi / 2, 0, 0), bevel=.009)
    for x in (-.05, .05):
        knob_cross(brass, (x, yb - .038, 1.11), "y", arm=.035)
    rod(brass, (.29, yb - .035, .96), (.29, yb - .035, 1.7), .012)
    rod(brass, (.29, yb - .035, 1.35), (.29, yb - .08, 1.48), .015)
    cyl(brass, (.29, yb - .078, 1.505), .045, .046, rot=(radians(22), 0, 0), bevel=.011)
    rod(brass, (.29, yb - .035, .96), (.29, yb - .075, .96), .01)
    # Slim teak bath mat in front of the tray.
    teak = k.image_material("Bath mat teak", k.teak_pixels, .45)
    for i in range(11):
        box(teak, (-.25 + i * .05, -.595, .017), (.028, .26, .032), .007)


def mirror_cabinet():
    walnut = k.material("Smoked oak cabinet", (.123, .057, .026), .42)
    walnut2 = k.material("Oak trim", (.175, .083, .036), .4)
    mirror = k.material("Silvered mirror", (.58, .65, .65), .04, 1)
    brass = k.material("Brushed brass", (.61, .36, .135), .24, .86)
    halo = k.material("Backlit opal", (1, .77, .47), .4, emission=(1, .61, .3), strength=2.0)
    w, d, h = .74, .17, .83
    box(walnut, (0, 0, h / 2), (w, d, h), .025)
    box(walnut2, (0, -d / 2 - .004, h / 2), (w + .018, .018, h + .018), .012)
    for sx in (-1, 1):
        box(mirror, (sx * (w / 4 - .006), -d / 2 - .017, h / 2), (w / 2 - .022, .012, h - .06), .008)
        box(halo, (sx * (w / 4 - .006), -d / 2 - .025, h - .028), (w / 2 - .10, .01, .012), .004)
        box(halo, (sx * (w / 4 - .006), -d / 2 - .025, .028), (w / 2 - .10, .01, .012), .004)
        rod(brass, (sx * .032, -d / 2 - .026, h / 2 - .08), (sx * .032, -d / 2 - .026, h / 2 + .08), .007)
    box(mirror, (0, -d / 2 - .017, h / 2), (.012, .014, h - .06), .004)
    # Interior shelf edge visible through the lower mirror gap.
    box(walnut2, (0, -d / 2 - .024, .012), (w - .08, .02, .024), .006)


def pedestal():
    ceramic = k.material("Glazed ivory ceramic", (.82, .805, .756), .11)
    brass = k.material("PVD brass tap", (.63, .385, .14), .23, .87)
    dark = k.material("Waste", (.04, .04, .04), .25, .55)
    ring_mesh(ceramic, [(0, .145, .125), (.03, .145, .125), (.09, .135, .115),
                        (.42, .095, .085), (.625, .105, .092), (.68, .16, .13),
                        (.75, .255, .19), (.805, .275, .208), (.82, .265, .20)])
    # Sculpted shallow basin bowl on top of the pedestal.
    ring_mesh(ceramic, [(.80, .257, .193), (.816, .282, .214), (.855, .287, .218),
                        (.872, .273, .206), (.855, .262, .195), (.825, .225, .16),
                        (.802, .10, .065)])
    cyl(dark, (0, 0, .804), .026, .004, bevel=.001)
    yb = .158
    cyl(brass, (0, yb, .84), .024, .024, bevel=.006)
    rod(brass, (0, yb, .845), (0, yb, 1.015), .012)
    tube(brass, [(0, yb, .998), (0, yb, 1.035), (0, yb - .025, 1.065),
                 (0, yb - .075, 1.076), (0, yb - .12, 1.05)], .011)
    rod(brass, (.022, yb, .865), (.077, yb - .02, .89), .007)
    for x in (-.085, .085):
        cyl(brass, (x, -.05, .854), .015, .014, bevel=.004)


def bathtub():
    ceramic = k.material("Satin white acrylic", (.81, .81, .785), .17)
    brass = k.material("PVD brass filler", (.63, .385, .14), .23, .87)
    dark = k.material("Overflow ring", (.12, .125, .125), .22, .75)
    # Oval freestanding soak tub; the swept profile folds over the lip into the bowl.
    outer = [(0, .55, .25), (.025, .73, .32), (.10, .80, .365), (.28, .845, .395),
             (.46, .84, .39), (.555, .824, .382), (.58, .816, .377)]
    inner = [(.576, .77, .345), (.55, .758, .337), (.42, .748, .325),
             (.25, .678, .282), (.13, .54, .215), (.09, .36, .14), (.078, .16, .07)]
    ring_mesh(ceramic, outer + inner, n=64)
    # Brushed brass floor-standing filler with hand shower and cross handles.
    x, y = .71, .06
    cyl(brass, (x, y, .025), .09, .05, bevel=.012)
    rod(brass, (x, y, .04), (x, y, .84), .023)
    tube(brass, [(x, y, .82), (x, y, .88), (x - .02, y, .93), (x - .11, y, .955),
                 (x - .21, y, .94), (x - .255, y, .90)], .023)
    for z in (.44, .66):
        knob_cross(brass, (x - .11, y, z), "y", radius=.075, arm=.088, depth=.04)
        rod(brass, (x, y, z), (x - .11, y, z), .018)
    box(brass, (x + .015, y - .02, .50), (.045, .045, .15), .012)
    tube(brass, [(x, y, .71), (x, y, .78), (x + .065, y, .813),
                 (x + .085, y, .865)], .012)
    cyl(brass, (x + .086, y, .90), .027, .07, bevel=.01, rot=(radians(-28), 0, 0))
    # A walnut bath tray resting across the rim with soap and folded cloth.
    walnut = k.material("Oiled walnut tray", (.16, .072, .031), .4)
    box(walnut, (-.11, .02, .601), (.70, .15, .024), .012)
    box(k.material("Linen cloth", (.74, .72, .67), .86), (.06, .02, .634), (.19, .115, .042), .02)
    sphere(k.material("Olive soap", (.155, .185, .105), .48), (-.27, .02, .633), (.047, .062, .022))


k.assets.extend([
    ("floating-wc", wc), ("petal-vanity", vanity), ("rain-shower", shower),
    ("halo-mirror", mirror_cabinet), ("fluted-pedestal", pedestal), ("still-water-tub", bathtub),
])

if __name__ == "__main__":
    for name, builder in k.assets[-6:]:
        k.export(name, builder)

    # Wet-room vignette: vanity, WC and brass rain enclosure.
    k.reset()
    travertine = k.material("Travertine stage", (.47, .42, .36), .5)
    plaster = k.material("Mineral plaster", (.54, .52, .46), .82)
    k.studio(5.8, 4.5, 1.16, travertine, plaster)
    k.scene.view_settings.exposure = -0.42
    # Accent stone slab and warm slatted wall above the vanity.
    box(k.material("Accent limestone", (.37, .35, .315), .44), (-.87, 1.086, 1.38), (1.45, .022, 2.22), .018)
    k.import_asset("rain-shower", (.97, .64, 0))
    k.import_asset("petal-vanity", (-.87, .83, 0))
    k.import_asset("floating-wc", (-1.60, .80, 0))
    k.import_asset("halo-mirror", (-1.61, 1.075, 1.12), 0)
    # A small terracotta pot with broad leaves by the light.
    terra = k.material("Terracotta pot", (.36, .14, .068), .68)
    soil = k.material("Potting soil", (.035, .024, .017), .9)
    leaf = k.material("Rubber plant leaf", (.045, .135, .038), .47)
    k.cyl(terra, (-2.14, .43, .19), .15, .38, bevel=.035)
    k.torus(terra, (-2.14, .43, .375), .14, .028)
    k.cyl(soil, (-2.14, .43, .378), .12, .012, bevel=.002)
    for i in range(8):
        a = i * 2.399
        reach = .16 + .055 * (i % 3)
        end = (-2.14 + reach * cos(a), .43 + reach * sin(a), .67 + .115 * (i % 4))
        k.rod(leaf, (-2.14, .43, .375), end, .008)
        k.sphere(leaf, end, (.13, .07, .016))
    k.render("bathroom", renders / "bathroom.png", (-.19, .18, 1.0), (-.19, -4.17, 1.78), 35, (1460, 900), 28)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(renders / "bathroom.blend"))

    # Spa corner: freestanding soak tub and halo-lit cabinet.
    k.reset()
    stone = k.material("Spa limestone", (.38, .34, .29), .52)
    plaster = k.material("Clay limewash", (.36, .26, .185), .84)
    k.studio(5.8, 4.6, 1.0, stone, plaster)
    k.scene.view_settings.exposure = -0.38
    box(k.material("Limewash inset", (.30, .20, .13), .82), (-.52, .926, 1.32), (1.8, .022, 2.1), .014)
    k.import_asset("still-water-tub", (.10, -.02, 0))
    k.import_asset("fluted-pedestal", (-1.42, .74, 0))
    k.import_asset("halo-mirror", (-1.42, .902, 1.05), 0)
    # Brass floor lantern to frame the tub.
    brass = k.material("Bronze lantern", (.44, .26, .10), .26, .86)
    opal = k.material("Opal lamp", (1, .78, .49), .4, emission=(1, .58, .26), strength=2.3)
    x, y = 1.59, .53
    k.cyl(brass, (x, y, .02), .12, .04, bevel=.012)
    k.rod(brass, (x, y, .04), (x, y, .86), .014)
    k.cyl(brass, (x, y, .89), .105, .025, bevel=.008)
    k.sphere(opal, (x, y, 1.01), (.11, .11, .15))
    k.cyl(brass, (x, y, 1.16), .085, .02, bevel=.007)
    k.render("spa", renders / "spa.png", (-.05, .25, .72), (0, -4.64, 1.52), 35, (1460, 900), 28)
