"""Build the living/dining library and render a contact sheet of the exported geometry."""
from pathlib import Path
from math import sin, cos, pi, tau, sqrt
import random
import sys
import bpy
import numpy as np
from mathutils import Vector

folder = Path(__file__).resolve().parent
sys.path.insert(0, str(folder))
import seating as kit

out = folder.parents[1] / "frontend/public/architecture"
out.mkdir(exist_ok=True, parents=True)
renders = folder / "living"
renders.mkdir(exist_ok=True)
scene = kit.scene
cream, bronze, dark = kit.cream, kit.gold, kit.walnut
paper = kit.finish("Porcelain", (.85,.794,.687))
rust = kit.finish("Red earth", (.415,.104,.045))
sage = kit.finish("Celadon", (.205,.294,.218))
charcoal = kit.finish("Graphite", (.023,.027,.03))
screen = kit.finish("Black glass", (.008,.011,.016), metal=.38)
screen.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .13


def grain(name, base, stone=False):
    """Bake a small repeating timber or stone tile into each self-contained GLB."""
    mat = kit.finish(name,base)
    y,x = np.indices((128,128)) * tau/128
    noise = np.random.default_rng(91).normal(0,1,x.shape)
    if stone:
        q = 2*x+y+.55*np.sin(3*y)+.24*np.sin(6*x-y)+.14*noise
        dye = .985+.022*noise-.225*np.exp(-48*np.sin(q)**2)-.06*np.cos(q)
    else:
        u = x+.028*np.sin(2*y+2*x)+.024*np.sin(y-x)
        dye = 1+.12*np.sin(u*29)+.105*np.sin(u*8)+.08*np.cos(19*u)+.047*noise
    image = bpy.data.images.new(name, width=128, height=128, alpha=False)
    tile = np.ones((128,128,4),dtype=np.float32)
    tile[:,:,:3] = np.minimum(1,dye[:,:,None]*base)**(1/2.2)
    image.pixels.foreach_set(tile.ravel())
    image.pack()
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    mat.node_tree.links.new(tex.outputs[0],mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    return mat


wood = grain("Honey teak", (.315,.144,.066))
stone = grain("Ivory marble", (.823,.766,.673),True)
carpet = kit.finish("Oatmeal dhurrie", (.418,.335,.246),True)


def mesh(name, mat, vertices, faces, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces, shade_flat=not smooth)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = kit.parent
    data.materials.append(mat)
    return obj


def block(mat, pos, size, radius=.003, angle=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pos)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    obj.parent = kit.parent
    obj.rotation_euler.z = angle
    obj.data.materials.append(mat)
    obj.name = mat.name
    uv = obj.data.uv_layers.active.data
    for poly in obj.data.polygons:
        for i in poly.loop_indices:
            x,y,z = obj.data.vertices[obj.data.loops[i].vertex_index].co
            if abs(poly.normal.z) > .5:
                u,v = y,x
            else:
                u,v = x+y,z
            scale = .16 if mat == carpet else .72
            uv[i].uv = ((u+pos[0])/scale,(v+pos[2])/scale)
    if radius:
        bevel = obj.modifiers.new("Edge","BEVEL")
        bevel.width,bevel.segments,bevel.harden_normals = min(min(size)*.45,radius),1,True
        bpy.ops.object.modifier_apply(modifier=bevel.name)
    return obj


def spindle(mat, pos, profile, n=28, flutes=0, oval=1):
    # A closed lathe profile. Profile points go from the underside to the top.
    pts, faces = [], []
    for j,(r,z) in enumerate(profile):
        for i in range(n):
            a = i*tau/n
            radius = r*(1+.045*cos(flutes*a)) if flutes else r
            pts.append((pos[0]+radius*cos(a),pos[1]+radius*sin(a)*oval,pos[2]+z))
            if j:
                p,q = (j-1)*n+i,(j-1)*n+(i+1)%n
                faces.append((p,q,q+n,p+n))
    faces.extend([tuple(reversed(range(n))),tuple(range(len(pts)-n,len(pts)))])
    obj = mesh(mat.name,mat,pts,faces,not flutes)
    data = obj.data
    uv = data.uv_layers.new().data
    for poly in data.polygons:
        if len(poly.vertices)>4:
            poly.use_smooth = False
        for k in poly.loop_indices:
            x,y,z = pts[data.loops[k].vertex_index]
            uv[k].uv = ((x+y*.2)/.78, (y if len(poly.vertices)>4 else z)/.78)


def stem(mat, start, end, r, tip=None):
    v = Vector(end)-Vector(start)
    bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=r,radius2=tip or r,
                                    depth=v.length, location=Vector(start)+v/2)
    ob = bpy.context.object
    ob.rotation_euler = v.to_track_quat("Z","Y").to_euler()
    ob.parent = kit.parent
    ob.data.materials.append(mat)


def vase(x,y,z,mat=paper,scale=1):
    profile = [(.047,0),(.062,.018),(.077,.062),(.076,.095),(.06,.126),
               (.032,.149),(.029,.183),(.032,.198),(.025,.198),(.023,.168)]
    spindle(mat,(x,y,z),[(r*scale,h*scale) for r,h in profile])


def books(x,y,z):
    for i,mat in enumerate((sage,rust)):
        a = .19-i*.32
        for offset,thickness,color in ((.002,.004,mat),(.016,.024,paper),(.030,.004,mat)):
            block(color,(x,y,z+i*.032+offset),(.263-i*.039,.175-i*.02,thickness),0,a)


def chaise():
    for x in (-.325,.325):
        for y in (-.34,.34):
            spindle(dark,(x,y,0),[(.031,0),(.043,.116)],12)
    block(dark,(0,0,.112),(.778,.789,.05))
    kit.shell("Apron",cream,(0,0,.196),(.85,.85,.15),.043,.006)
    kit.shell("Pouf",cream,(0,0,.353),(.854,.857,.173),.059,.018,seams=(-.048,.048))


def coffee():
    for x in (-.276,.276):
        spindle(bronze,(x,0,0),[(.131,0),(.131,.027)])
        spindle(wood,(x,0,0),[(.138,.024),(.138,.359)],64,32)
    spindle(dark,(0,0,0),[(.54,.35),(.54,.37)],48,oval=.54)
    spindle(stone,(0,0,0),[(.565,.366),(.577,.379),(.577,.411),(.569,.42)],56,oval=.565)
    books(-.191,-.012,.42)
    vase(.196,.058,.42, rust,.87)
    spindle(paper,(.285,-.081,.42),[(.04,0),(.071,.047),(.066,.047),(.033,.009)])


def rug():
    block(carpet,(0,0,.006),(2.36,1.70,.012))
    for sign in (-1,1):
        for gap,line in ((.035,.009),(.071,.018),(.095,.004)):
            block(dark,(0,sign*(.85-gap),.0124),(2.36-2*gap,line,.0008),0)
            block(dark,(sign*(1.18-gap),0,.0124),(line,1.70-2*gap,.0008),0)
        for n in range(60):
            block(paper,(sign*1.199,(n-29.5)*.027,.004),(.038,.014,.003),0,.059*sin(n))


def plant():
    rng = random.Random(12)
    spindle(paper,(0,0,0),[(.126,0),(.14,.009),(.181,.273),(.177,.285),(.157,.285),(.152,.26)])
    spindle(dark,(0,0,0),[(.153,.254),(.154,.267)])
    spindle(bronze,(0,0,0),[(.142,.024),(.144,.036)])
    leaves = [kit.finish("Ficus "+str(i),col) for i,col in enumerate(
        [(.038,.104,.026),(.084,.177,.037),(.168,.259,.057)])]
    for j in range(5):
        a = j*2.4
        start = Vector((.036*cos(a),.036*sin(a),.26))
        top = Vector((.15*cos(a),.15*sin(a),1.34-j*.126))
        stem(dark,start,top,.009,.003)
        for k in range(13):
            b = a+k*2.399
            p = start.lerp(top,.29+.059*k)
            f = Vector((cos(b),sin(b),0))
            side = Vector((-sin(b),cos(b),0))
            base = p+f*.039+Vector((0,0,.05))
            stem(dark,p,base,.002)
            length = rng.uniform(.135,.205)
            rise = rng.uniform(-.061,.087)
            verts,faces = [],[]
            for n in range(7):
                t = n/6
                for h in (-1,0,1):
                    arc = sin(pi*t)
                    pos = base+length*t*f+side*(h*.045*(.01+arc))
                    pos.z += rise*t+.039*arc+.014*abs(h)*arc
                    verts.append(pos)
                if n:
                    for v in (3*n,3*n+1):
                        faces.append((v-3,v,v+1,v-2))
            mesh("Ficus leaf",rng.choice(leaves),verts,faces,True)


def console():
    block(dark,(0,.174,.80),(1.8,.052,1.6))
    for i in range(45):
        block(wood,((i-22)*.04,.136,.8),(.029,.025,1.59),.002)
    block(dark,(0,-.012,.323),(1.798,.351,.296))
    for i in (-1,0,1):
        block(wood,(i*.598,-.197,.323),(.59,.02,.28))
        block(bronze,(i*.598,-.21,.41),(.112,.009,.009))
    block(stone,(0,-.015,.486),(1.82,.4,.032))
    block(charcoal,(0,.083,1.024),(1.297,.058,.738))
    block(screen,(0,.051,1.024),(1.275,.011,.715))
    block(charcoal,(0,-.077,.537),(.892,.092,.07))
    vase(.727,-.04,.502)
    books(-.672,-.047,.502)


def bookcase():
    for x in (-.58,0,.58):
        for y in (-.138,.138):
            block(charcoal,(x,y,1.035),(.023,.022,2.07))
    for i in range(6):
        z = .104+i*.377
        block(wood,(0,0,z),(1.21,.33,.031))
        if i==5:
            continue
        sign = (-1)**i
        for k in range(7):
            h = .174+.086*sin(i*2+k)**2
            x = sign*(.208+.047*k)
            block((paper,sage,dark,rust)[(i+k)%4],(x,0,z+.016+h/2),(.045,.177,h),.001)
            block(bronze,(x,-.09,z+.062),(.038,.004,.006),0)
        if i%2:
            books(-.302*sign,0,z+.016)
        else:
            vase(-.22*sign,0,z+.016,paper,1.23)
            vase(-.408*sign,-.03,z+.016,sage,.72)


def bench():
    block(dark,(0,0,.013),(1.04,.36,.026))
    block(dark,(0,0,.216),(1.12,.41,.39))
    for i in range(27):
        block(wood,((i-13)*.041,-.218,.213),(.032,.027,.362))
    kit.shell("Bench pad",cream,(0,0,.465),(1.14,.45,.116),.044,.005,seams=(.029,))
    for mat,r,y in [(bronze,.321,.204),(screen,.307,.196)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=r,depth=.014,location=(0,y,1.032),
                                          rotation=(pi/2,0,0))
        bpy.context.object.parent = kit.parent
        bpy.context.object.data.materials.append(mat)


def dining():
    block(stone,(0,0,.739),(1.8,1,.046),.012)
    for sign in (-1,1):
        spindle(wood,(sign*.49,0,0),[(.155,.014),(.122,.717)],56,28)
        spindle(bronze,(sign*.49,0,0),[(.159,0),(.159,.023)])
    spindle(sage,(0,0,.762),[(.087,0),(.142,.048),(.17,.093),(.16,.093),(.077,.017)])


def dining_chair():
    for sign in (-1,1):
        stem(wood,(sign*.206,-.202,0),(sign*.163,-.162,.427),.015,.025)
        stem(wood,(sign*.206,.207,0),(sign*.177,.164,.43),.015,.026)
        stem(wood,(sign*.177,.164,.43),(sign*.183,.23,.78),.026,.017)
    block(wood,(0,0,.403),(.416,.414,.049))
    kit.shell("Seat",cream,(0,0,.46),(.454,.442,.082),.032,.006,seams=(.018,))
    kit.shell("Curved back",cream,(0,.221,.753),(.475,.083,.24),.04,.012,
              bend=lambda x,y,z:(x,y-.91*x*x+.14*z,z))


assets = {}
for name, fn in [
    ("marina-sofa",kit.sofa),("madras-chair",kit.chair),("marina-chaise",chaise),
    ("adyar-coffee",coffee),("korai-rug",rug),("ficus",plant),("teak-console",console),
    ("teak-shelf",bookcase),("entry-bench",bench),("cove-dining",dining),("cove-chair",dining_chair)
]:
    assets[name] = kit.create(name,fn,True,destination=out,keep=True)


def place(name, x, y, angle=0):
    obj = assets[name]
    obj.location = (x,y,0)
    obj.rotation_euler.z = angle
    return obj


place("marina-sofa",-.35,.68)
place("marina-chaise",-1,-.256)
place("madras-chair",1.46,-.35,-1.13)
place("adyar-coffee",.212,-.50)
place("korai-rug",0,-.55)
place("ficus",-1.83,.81)
place("teak-shelf",1.49,1.07)
place("teak-console",5,1.07)
place("entry-bench",6.65,1.07)
place("cove-dining",5,-.66)
chair = place("cove-chair",5,-.02)
for i,j in [(-1,1),(1,1),(-1,-1),(0,-1),(1,-1)]:
    copy = chair.copy()
    scene.collection.objects.link(copy)
    copy.location = (5+i*.57,-.66+j*.64,0)
    copy.rotation_euler.z = 0 if j>0 else pi
    for child in chair.children:
        ob = child.copy()
        scene.collection.objects.link(ob)
        ob.parent = copy


def photo(name,pos,target):
    camera = scene.camera
    camera.location = pos
    camera.rotation_euler = (Vector(target)-camera.location).to_track_quat("-Z","Y").to_euler()
    camera.data.lens = 48
    scene.render.resolution_x,scene.render.resolution_y = 1280,850
    scene.cycles.samples = 16
    scene.render.filepath = str(renders/(name+".png"))
    if name == "lounge":
        bpy.ops.wm.save_as_mainfile(filepath=str(renders/"living.blend"))
    bpy.ops.render.render(write_still=True)


photo("lounge",(-1.49,-6.66,3.58),(0,0,.785))
for name in ("marina-sofa","marina-chaise","madras-chair","adyar-coffee","korai-rug","ficus","teak-shelf"):
    for child in assets[name].children:
        child.hide_render = True
for light in [o for o in scene.objects if o.type=="LIGHT"]:
    light.location.x += 5
photo("dining",(7.40,-6.02,3.12),(5.42,-.2,.65))
