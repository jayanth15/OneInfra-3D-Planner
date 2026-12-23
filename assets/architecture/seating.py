"""Two standalone lounge pieces. Run only in a fresh, background Blender."""
from math import sin, cos, pi, tau, exp, sqrt
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector, Euler

if not bpy.app.background or bpy.data.filepath or "--factory-startup" not in sys.argv:
    raise RuntimeError("Use blender -b --factory-startup --python-exit-code 1 --python seating.py")

bpy.ops.wm.read_factory_settings(use_empty=True)
folder = Path(__file__).resolve().parent / "seating"
folder.mkdir(exist_ok=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.scale_length = 1
scene.render.engine = "CYCLES"
scene.cycles.use_denoising = True
scene.render.resolution_percentage = 100
bpy.context.preferences.filepaths.save_version = 0


def weave():
    """Seamless fine basket weave with irregular yarn heights, in tangent space."""
    rng = np.random.default_rng(42)
    y, x = np.indices((128, 128)) * (tau / 8)
    fuzz = rng.normal(0, .18, x.shape)
    height = .43 * (np.cos(2*x) + np.cos(2*y)) + .75*np.sin(x)*np.sin(y) + fuzz
    slopes = [np.roll(height, 1, axis) - np.roll(height, -1, axis) for axis in (1, 0)]
    normal = np.stack([*slopes, np.full_like(x, 4)], axis=2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    pixels = np.ones((128, 128, 4), dtype=np.float32)
    pixels[:, :, :3] = .5 + .5*normal
    image = bpy.data.images.new("Basket weave", width=128, height=128, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    flecks = rng.normal(0, .085, x.shape)
    yarn = rng.normal(0,.05,(128,1)) + rng.normal(0,.035,(1,128))
    return image, np.clip(.94 + flecks + yarn + .135*height, .47, 1.32)


thread, dye = weave()


def finish(name, rgb, textile=False, metal=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = mat.diffuse_color
    shader.inputs["Roughness"].default_value = .83 if textile else .38
    shader.inputs["Metallic"].default_value = metal
    if textile:
        shader.inputs["Sheen Weight"].default_value = .115
        yarn = bpy.data.images.new(name+" weave", width=128, height=128, alpha=False)
        pixels = np.ones((128,128,4), dtype=np.float32)
        pixels[:,:,:3] = np.power(np.minimum(1, dye[:,:,None]*rgb), 1/2.2)
        yarn.pixels.foreach_set(pixels.ravel())
        yarn.pack()
        color = nodes.new("ShaderNodeTexImage")
        color.image = yarn
        mat.node_tree.links.new(color.outputs["Color"], shader.inputs["Base Color"])
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = thread
        normal = nodes.new("ShaderNodeNormalMap")
        normal.inputs["Strength"].default_value = .78
        mat.node_tree.links.new(tex.outputs["Color"], normal.inputs["Color"])
        mat.node_tree.links.new(normal.outputs["Normal"], shader.inputs["Normal"])
    return mat


cream = finish("Oat linen", (.77, .674, .535), True)
clay = finish("Terracotta chenille", (.51, .117, .053), True)
olive = finish("Olive linen", (.147, .168, .082), True)
walnut = finish("Dark walnut", (.077, .031, .014))
gold = finish("Champagne bronze", (.56, .285, .103), metal=.8)
floor_mat = finish("Limestone", (.55, .50, .432))


class Surface:
    """Weld patch borders for smooth normals. UVs remain separate at fabric seams."""
    def __init__(self):
        self.vertices, self.faces, self.uvs = [], [], []
        self.ids = {}

    def patch(self, u, v, fn):
        prev = None
        for b in v:
            row = []
            for a in u:
                p, uv = fn(a, b)
                key = tuple(round(c, 6) for c in p)
                if key not in self.ids:
                    self.ids[key] = len(self.vertices)
                    self.vertices.append(tuple(p))
                row.append((self.ids[key], uv))
            if prev:
                for j in range(len(row)-1):
                    quad = [prev[j], prev[j+1], row[j+1], row[j]]
                    if len(set(i for i, _ in quad)) == 4:
                        self.faces.append([i for i, _ in quad])
                        self.uvs.extend(uv for _, uv in quad)
            prev = row

    def object(self, name, mat, parent):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces, shade_flat=False)
        uv = mesh.uv_layers.new(name="Upholstery")
        uv.data.foreach_set("uv", np.asarray(self.uvs, dtype=np.float32).ravel())
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        scene.collection.objects.link(obj)
        obj.parent = parent
        mesh.materials.append(mat)


def shell(name, mat, center, size, radius, puff=0, rot=(0,0,0), seams=(), bend=None, seed=0):
    """Soft box with controlled crown, creases near the edges and sewn welts."""
    half = [v/2 for v in size]
    matrix = Euler(rot).to_matrix()
    r = min(radius, min(half)*.98)

    def point(raw):
        core = [max(-h+r, min(h-r, c)) for h, c in zip(half, raw)]
        n = Vector(raw) - Vector(core)
        n.normalize()
        p = Vector(core) + r*n
        for i in range(3):
            if abs(n[i]) < .0001:
                continue
            j, k = (i+1)%3, (i+2)%3
            a, b = p[j]/half[j], p[k]/half[k]
            crown = (1-a*a)*(1-b*b)
            # Uneven pressure along the perimeter, fading towards the cushion centre.
            ripple = 0
            for u, v in [(a,b),(b,a)]:
                phase = 18*u + 3*v + seed + 2*sin(6*u+seed)
                ripple += exp(-((abs(v)-.82)/.18)**2) * (sin(phase)+.38*sin(phase*2.5))
            p[i] += n[i]*puff*(crown + .11*ripple)
        if bend:
            p = Vector(bend(*p))
        return matrix @ p + Vector(center)

    def axis(h):
        segments = max(2, round((h-r)*2*detail))
        end = [h-r+i*r/roundness for i in range(1, roundness+1)]
        return [-x for x in reversed(end)] + list(np.linspace(-h+r,h-r,segments+1)) + end

    coords = [axis(h) for h in half]
    surf = Surface()
    for i in range(3):
        for sign in (-1,1):
            j, k = (i+sign)%3, (i-sign)%3

            def face(u,v):
                raw = [0,0,0]
                raw[i],raw[j],raw[k] = sign*half[i],u,v
                return point(raw), (u/.164,v/.164)

            surf.patch(coords[j],coords[k],face)
    surf.object(name, mat, parent)

    for height in seams:
        path = []
        for sign in (1,-1):
            path.extend(point((sign*x, -sign*half[1], height)) for x in coords[0][:-1])
            path.extend(point((sign*half[0], sign*y, height)) for y in coords[1][:-1])
        tube = Surface()

        def welt(i, a):
            i %= len(path)
            t = (path[(i+1)%len(path)]-path[i-1]).normalized()
            side = t.cross(matrix @ Vector((0,0,1))).normalized()
            up = t.cross(side)
            return path[i]+.0033*(cos(a)*side+sin(a)*up), (i*.08,a/tau)

        tube.patch(range(len(path)+1), np.linspace(0,tau,ring), welt)
        tube.object(name+" piping", mat, parent)


def turned(name, mat, x, y, profile):
    surf = Surface()

    def sample(a, i):
        radius, z = profile[i]
        return (x+radius*cos(a), y+radius*sin(a), z), (16*a/tau,z/.164)

    surf.patch(np.linspace(0,tau,49), range(len(profile)), sample)
    surf.object(name, mat, parent)


def sofa():
    for x in (-.87,.87):
        for y in (-.34,.34):
            turned("Foot", walnut, x, y, [(.032,0),(.046,.109)])
            turned("Foot cap", gold, x,y,[(.032,0),(.034,.014)])
    shell("Recessed rail", walnut, (0,0,.111), (1.98,.81,.055), .014)
    shell("Apron", cream, (0,0,.196), (2.10,.949,.15), .043,.006)
    shell("Back rail", cream, (0,.40,.51), (2.078,.176,.564), .069,.008)
    for sign in (-1,1):
        shell("Roll arm", cream, (sign*.958,-.068,.462), (.196,.833,.422), .081,.012,
              seams=(.154,))
        shell("Seat", cream, (sign*.43,-.084,.353), (.856,.806,.173), .059,.018,
              seams=(-.048,.048), seed=sign)
        shell("Loose back", cream, (sign*.426,.193,.649), (.846,.496,.211), .099,.055,
              rot=(1.34+.015*sign, .017*sign, -.017*sign), seams=(0,), seed=sign*4)
    def pinch(x, y, z):
        corner = (x/.22)**2 * (y/.22)**2
        return (x*(1+.17*corner),y*(1+.16*corner),z*(1-.83*corner))
    shell("Olive scatter", olive, (-.607,-.056,.664), (.426,.431,.136), .06,.065,
          rot=(1.19,-.19,-.37), seams=(0,), seed=3,bend=pinch)
    shell("Lumbar", clay, (.514,-.086,.582), (.528,.274,.127), .052,.045,
          rot=(1.24,.045,.27), seams=(0,), seed=8,bend=pinch)


def chair():
    turned("Swivel plinth", walnut, 0,0,[(.31,0),(.315,.008),(.315,.085)])
    turned("Plinth inlay", gold, 0,0,[(.316,.048),(.316,.057)])
    turned("Seat support", clay, 0,0,[(.001,.064),(.36,.064),(.395,.08),(.412,.113),
                                      (.417,.206),(.405,.254),(.386,.262),(.001,.262)])

    def arc(x,y,z):
        angle = x/.374
        radius = .374+y+.026*z
        end = (abs(x)/.823)**2
        return (radius*sin(angle), radius*cos(angle), z*(1-.37*end)-.113*end)

    shell("Sculpted wrap", clay, (0,0,.474), (1.646,.155,.686), .075,.009, bend=arc,
          seams=(.295,))
    # Map a soft square into an oval cushion with a fuller front.
    def oval(x,y,z):
        return (x*sqrt(1-.49*(y/.36)**2), y*sqrt(1-.49*(x/.344)**2), z)

    shell("Barrel seat", clay, (0,-.082,.335), (.688,.72,.18), .062,.022,
          seams=(.049,),bend=oval)
    shell("Kidney pillow", clay, (0,.139,.531), (.525,.273,.144), .068,.037,
          rot=(1.16,.02,-.04), seams=(0,), seed=1)


def create(name, build, mobile, destination=folder, keep=False):
    global parent, detail, roundness, ring
    detail, roundness, ring = (9,2,5) if mobile else (54,6,9)
    parent = bpy.data.objects.new(name, None)
    parent.empty_display_size = .05
    scene.collection.objects.link(parent)
    build()
    if mobile:
        grouped = {}
        for obj in parent.children:
            grouped.setdefault(obj.active_material, []).append(obj)
        for mat, objects in grouped.items():
            bpy.ops.object.select_all(action="DESELECT")
            for obj in objects:
                obj.select_set(True)
            bpy.context.view_layer.objects.active = objects[0]
            if len(objects) > 1:
                bpy.ops.object.join()
            bpy.context.object.name = name+" "+mat.name
        bpy.ops.object.select_all(action="DESELECT")
        for obj in [parent, *parent.children]:
            obj.select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(destination/(name+".glb")), use_selection=True,
                                  export_format="GLB", export_animations=False)
        if not keep:
            for obj in [*parent.children,parent]:
                bpy.data.objects.remove(obj, do_unlink=True)
    return parent


if __name__ == "__main__":
    for label, fn in [("marina-sofa",sofa),("madras-chair",chair)]:
        create(label, fn, True)

    couch = create("Marina",sofa,False)
    seat = create("Madras",chair,False)
    couch.location = (-.605,.13,0)
    couch.rotation_euler.z = -.09
    seat.location = (1.206,-.155,0)
    seat.rotation_euler.z = -.57
bpy.ops.mesh.primitive_plane_add(size=100)
bpy.context.object.data.materials.append(floor_mat)
scene.world = bpy.data.worlds.new("Studio")
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value = (.105,.117,.14,1)
scene.view_settings.look = "AgX - Medium High Contrast"
for pos, size, energy, tint in [
    ((-3.4,-1.2,4),1.65,520,(1,.899,.78)),
    ((1,3,3.5),3.5,255,(1,.9,.78)),
    ((3,-3,2),4,66,(.83,.9,1)),
]:
    bpy.ops.object.light_add(type="AREA",location=pos)
    lamp = bpy.context.object
    lamp.data.energy, lamp.data.size, lamp.data.color = energy,size,tint
    lamp.rotation_euler = (Vector((0,0,.32))-lamp.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
camera = bpy.context.object
scene.camera = camera
camera.data.lens = 57


def photo(name, pos, target, width, height):
    camera.location = pos
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat('-Z','Y').to_euler()
    scene.render.resolution_x, scene.render.resolution_y = width,height
    scene.cycles.samples = 24
    scene.render.filepath = str(folder/(name+".png"))
    if name == "pair":
        bpy.ops.wm.save_as_mainfile(filepath=str(folder/"seating.blend"))
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    photo("pair",(-1.52,-5.52,3.08),(-.03,0,.425),1440,830)
    for obj in couch.children:
        obj.hide_render = True
    photo("chair",(1.65,-2.21,1.6),(1.215,-.15,.394),960,960)
    for obj in couch.children:
        obj.hide_render = False
    for obj in seat.children:
        obj.hide_render = True
    photo("sofa",(-2.1,-3.18,1.72),(-.61,.13,.45),1200,820)
