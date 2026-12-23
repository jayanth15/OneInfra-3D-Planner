"""Blender 5.3: isolated, metric, original assets. Front is -Y."""
from math import cos, sin, pi, tau, sqrt, exp, copysign
from pathlib import Path
import random
import sys
import bpy
from mathutils import Vector, Euler

if not bpy.app.background or bpy.data.filepath or '--factory-startup' not in sys.argv:
    raise RuntimeError("Run in a factory-startup background session")
root = Path(__file__).resolve().parent
out = root / 'models'
out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1
rng = random.Random(32)


def finish(name, rgb, rough=.5, metal=0, pattern=None):
    mat = bpy.data.materials.new(name)
    tree = mat.node_tree
    bs = tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*rgb, 1)
    bs.inputs['Roughness'].default_value = rough
    bs.inputs['Metallic'].default_value = metal
    if pattern:
        n = 1024 if pattern == 'oak' else 256
        im = bpy.data.images.new(name, width=n, height=n, alpha=False)
        px = []
        for j in range(n):
            v = j*tau/n
            for i in range(n):
                u = i*tau/n
                if pattern == 'oak':
                    a = v + .021*sin(u+3*v)+.009*sin(2*u+11*v)+.005*sin(5*u+19*v)
                    t = .96+.08*sin(8*a)+.06*sin(28*a+2*sin(4*a))+.04*cos(135*a)+.03*sin(290*a+sin(u*6))
                    t -= .12*max(0, cos(43*a+sin(8*v)))**10
                    t += rng.uniform(-.04,.04)
                else:
                    t = .94+.09*sin(61*u)*cos(63*v)+.045*cos(61*u)+.034*sin(63*v)+rng.uniform(-.095,.095)
                px.extend((min(1,rgb[0]*t),min(1,rgb[1]*t),min(1,rgb[2]*t),1))
        im.pixels[:] = px
        im.pack()
        tex = tree.nodes.new('ShaderNodeTexImage')
        tex.image = im
        tree.links.new(tex.outputs[0],bs.inputs['Base Color'])
        mat['repeat'] = 1.35 if pattern == 'oak' else .32
    return mat


oak = finish('Quarter-cut oak',(.69,.46,.264),.37,0,'oak')
sage = finish('Olive twill',(.251,.337,.218),.84,0,'cloth')
flax = finish('Flax basketweave',(.716,.608,.46),.83,0,'cloth')
cream = finish('Porcelain linen',(.94,.895,.793),.86,0,'cloth')
edge = finish('Cord',(.48,.402,.312),.74)
forest = finish('Laurel',(.107,.18,.11),.72)
black = finish('Shadow',(.016,.018,.016),.56)
gold = finish('Champagne',(.79,.51,.24),.29,.87)
chrome = finish('Polished nickel',(.81,.838,.86),.145,.98)
china = finish('Vitreous china',(.89,.89,.85),.19)
stone = finish('Almond stone',(.74,.655,.547),.47)


def start(name):
    global parent
    parent = bpy.data.objects.new(name,None)
    scene.collection.objects.link(parent)


def part(ob,mat,p,rot):
    ob.parent = parent
    ob.location, ob.rotation_euler = p,rot
    ob.data.materials.append(mat)
    if 'repeat' in mat:
        mesh = ob.data
        uv = (mesh.uv_layers.active or mesh.uv_layers.new()).data
        for f in mesh.polygons:
            axis = max(range(3),key=lambda k:abs(f.normal[k]))
            for k in f.loop_indices:
                x,y,z = mesh.vertices[mesh.loops[k].vertex_index].co
                a,b = [(z,y),(x,z),(x,y)][axis]
                uv[k].uv = ((a+p[0])/mat['repeat'],(b+p[1])/mat['repeat'])
    return ob


def box(mat,p,d,r=.004,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1)
    ob = bpy.context.object
    ob.dimensions = d
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    mod = ob.modifiers.new('Edge roll','BEVEL')
    mod.width,mod.segments,mod.harden_normals = min(r,min(d)*.485),5,True
    return part(ob,mat,p,rot)


def grid(mat,rows,p=(0,0,0),rot=(0,0,0),loop=True):
    n = len(rows[0])
    faces = []
    for j in range(len(rows)-1):
        for i in range(n if loop else n-1):
            a,b = j*n+i,j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    mesh = bpy.data.meshes.new(mat.name)
    mesh.from_pydata([v for row in rows for v in row],[],faces,shade_flat=False)
    mesh.update()
    ob = bpy.data.objects.new(mat.name,mesh)
    scene.collection.objects.link(ob)
    return part(ob,mat,p,rot)


def angles(n):
    return [tau*i/n for i in range(n)]


def turn(mat,p,profile,n=64,rot=(0,0,0)):
    return grid(mat,[[(r*cos(a),r*sin(a),z) for a in angles(n)] for r,z in profile],p,rot)


def rod(mat,a,b,r,end=None,n=24):
    v = Vector(b)-Vector(a)
    h,t = v.length,end or r
    k = min(r,t,h)*.09
    return turn(mat,a,[(0,0),(r-k,0),(r,k),(t,h-k),(t-k,h),(0,h)],n,v.to_track_quat('Z','Y').to_euler())


def pipe(mat,points,r,n=8):
    pts = list(map(Vector,points))
    rings = []
    axis = Vector((0,0,1))
    for i,p in enumerate(pts):
        d = (pts[min(i+1,len(pts)-1)]-pts[max(0,i-1)]).normalized()
        if abs(axis.dot(d))>.999:
            axis = Vector((1,0,0))
        axis = (axis-axis.dot(d)*d).normalized()
        side = d.cross(axis)
        rings.append([p+r*(axis*cos(a)+side*sin(a)) for a in angles(n)])
    return grid(mat,rings)


def power(x,e):
    return copysign(abs(x)**e,x)


def pillow(mat,p,d,rot=(0,0,0),soft=.35,trim=edge):
    w,l,h = [v/2 for v in d]
    def point(a,b):
        x,y = power(cos(a),.31)*power(cos(b),soft),power(sin(a),.31)*power(cos(b),soft)
        z = power(sin(b),soft)
        crease = (.006*sin(28*x+4*y)+.004*cos(22*y+6*x))*(x**8+y**8)*max(0,soft-.2)*2
        return (w*x,l*y,h*z*(1-soft*.48*(x*x+y*y))+crease)
    grid(mat,[[point(a,pi*(j/28-.5)) for a in angles(72)] for j in range(29)],p,rot)
    if trim:
        R = Euler(rot).to_matrix()
        pipe(trim,[Vector(p)+R@Vector(point(a,0)) for a in angles(96)+[tau]],.0035)


def export():
    groups = {}
    for ob in parent.children:
        groups.setdefault(ob.active_material,[]).append(ob)
    for mat,items in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for ob in items:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = items[0]
        bpy.ops.object.convert(target='MESH')
        if len(items)>1:
            bpy.ops.object.join()
        bpy.context.object.name = parent.name+' | '+mat.name
    bpy.ops.object.select_all(action='DESELECT')
    for ob in [parent,*parent.children]:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out/(parent.name+'.glb')),use_selection=True,
                              export_format='GLB',export_animations=False,export_yup=True,
                              export_image_format='JPEG',export_jpeg_quality=92)
    parent.location.x = int(parent.name[:2])*3


start('01-King')
box(oak,(0,0,.09),(1.74,1.94,.18),.04)
box(sage,(0,0,.235),(1.99,2.13,.24),.081)
box(forest,(0,1.025,.64),(2.09,.14,1.24),.063)
for i in range(9):
    pillow(sage,((i-4)*.23,.943,.786),(.231,.142,.947),soft=.22,trim=None)
pillow(cream,(0,-.043,.443),(1.94,2.03,.262),soft=.17)
for s in (-1,1):
    pillow(cream,(s*.466,.686,.756),(.914,.52,.225),(1.01,0,s*.035),.63)
    pillow(flax,(s*.43,.47,.698),(.811,.48,.193),(.68,0,-s*.035),.62)
    pillow(sage,(s*.218,.255,.735),(.403,.372,.153),(.97,s*.13,s*.1),.56,forest)


def quilt(i,j,throw):
    x = i/48-1
    y = j/52
    w = x*(1.19 if throw else 1.136)
    v = (-.886+.499*y+.09*x if throw else -1.304+1.52*y+.022*sin(7*x))
    fall = max(0,abs(w)-.92)
    foot = max(0,-v-1.01)
    z = .663 - sqrt((fall*1.22)**2+foot**2) + .009*sin(17*x+5*y)+.005*sin(41*x+7*y)
    z += (.068+.018*sin(14*y+5*x+sin(8*x))+.009*sin(26*y+x*7)*cos(5*x) if throw else .044*exp(-((y-.94)*24)**2))
    z -= .005*(max(0,cos(8*pi*x))**12 + max(0,cos(10*pi*y))**12)
    return copysign(min(abs(w),.92)+(.18 if throw else .134)*(1-exp(-fall*18)),w),v+foot-.137*(1-exp(-foot*15)),z


for throw,mat in [(False,cream),(True,sage)]:
    cloth = grid(mat,[[quilt(i,j,throw) for i in range(97)] for j in range(53)],loop=False)
    cloth.modifiers.new('Loft','SOLIDIFY').thickness = .014 if throw else .038
    for j in (0,52):
        pipe(forest if throw else edge,[quilt(i,j,throw) for i in range(97)],.004)
export()

start('02-Sofa')
for x in (-.94,.94):
    for y in (-.35,.35):
        rod(oak,(x,y,0),(x,y,.166),.032,.046)
box(oak,(0,0,.154),(2.155,.91,.067),.025)
pillow(flax,(0,0,.248),(2.216,.949,.17),soft=.19,trim=None)
pillow(flax,(0,.39,.493),(2.21,.211,.609),soft=.22,trim=None)
for x in (-.618,0,.618):
    pillow(cream,(x,-.079,.398),(.617,.817,.21),soft=.31)
    pillow(flax,(x,.23,.703),(.624,.526,.239),(1.36,0,x*.032),.45)
for s in (-1,1):
    pillow(flax,(s*1.024,-.05,.461),(.203,.866,.493),soft=.27)
    pillow(sage,(s*.725,-.073,.68),(.432,.448,.165),(1.17,s*.28,-s*.49),.61,forest)
pillow(cream,(-.409,-.129,.612),(.49,.24,.16),(1.091,.12,-.1),.56)
export()

start('03-Round-table')
turn(oak,(0,0,0),[(0,0),(.313,0),(.325,.009),(.325,.041),(.29,.058),(.19,.59),(.236,.691),(.43,.707),(.43,.722),(0,.722)],96)
for a in angles(64):
    rod(oak,(.288*cos(a),.288*sin(a),.048),(.182*cos(a),.182*sin(a),.646),.016,.011,12)
turn(gold,(0,0,0),[(.322,.015),(.326,.017),(.326,.027),(.322,.029)],96)
turn(oak,(0,0,0),[(0,.714),(.601,.714),(.623,.717),(.644,.732),(.649,.742),(.65,.751),(.648,.757),(.64,.76),(0,.76)],144)
export()

start('04-Dining-chair')
for s in (-1,1):
    for t in (-1,1):
        rod(oak,(s*.212,t*.224,0),(s*.176,t*.167,.419),.015,.026)
    rod(oak,(s*.18,.159,.395),(s*.212,.186,.782),.022,.018)
    rod(oak,(s*.176,-.17,.385),(s*.176,.172,.385),.023)
    rod(oak,(-.174,s*.165,.385),(.174,s*.165,.385),.023)
pillow(sage,(0,-.014,.455),(.485,.457,.108),soft=.36,trim=forest)
for mat,r,h,z in [(oak,.027,.108,.76),(sage,.034,.092,.76)]:
    rings=[]
    for i in range(65):
        a=(i/32-1)*(1.36 if mat==oak else 1.17)
        rings.append([((.28+r*power(cos(b),.42))*sin(a),
                       (.247+r*power(cos(b),.42))*cos(a)-(.049 if mat==sage else 0),
                       z+h*power(sin(b),.46)+.034*cos(a)) for b in angles(32)])
    def cap(ring):
        mid = sum(map(Vector,ring),Vector())/len(ring)
        return [[mid]*len(ring),[mid.lerp(Vector(v),.94) for v in ring]]
    grid(mat,cap(rings[0])+rings+cap(rings[-1])[::-1])
export()

start('05-Gooseneck')
turn(chrome,(0,0,0),[(0,0),(.028,0),(.029,.002),(.028,.006),(.022,.009),(.021,.013),
                    (.021,.124),(.02,.13),(.015,.136),(.013,.14),(.013,.268)])
for z,r in [(.009,.022),(.114,.0213),(.142,.0133)]:
    rod(black,(0,0,z),(0,0,z+.0014),r,n=64)
pipe(chrome,[(0,-.107+.107*cos(a*pi/64),.268+.107*sin(a*pi/64)) for a in range(65)],.013,40)
turn(chrome,(0,-.214,0),[(.009,.182),(.015,.182),(.016,.186),(.016,.247),(.015,.25),(.013,.251),(.013,.268)])
rod(black,(0,-.214,.181),(0,-.214,.183),.012,n=48)
for i in range(3):
    for a in angles(8+6*i):
        x,y = (.004+i*.003)*cos(a),-.214+(.004+i*.003)*sin(a)
        rod(chrome,(x,y,.1806),(x,y,.1812),.00048,n=8)
for a,b,r,mat in [(0,.034,.018,chrome),(.034,.036,.016,black),(.036,.061,.019,chrome)]:
    rod(mat,(a,0,.077),(b,0,.077),r,n=48)
rod(chrome,(.052,0,.091),(.052,-.027,.194),.005,.004,32)
rod(gold,(.052,-.027,.194),(.052,-.028,.198),.004)
export()


def ceramic(profile,e=.62):
    grid(china,[[(w*power(cos(a),e),y+d*power(sin(a),e),z) for a in angles(96)]
                for w,d,y,z in profile])


start('06-Vessel')
ceramic([(0,0,0,0),(.208,.122,0,0),(.219,.133,0,.003),(.231,.145,0,.016),
         (.284,.193,0,.111),(.289,.198,0,.136),(.288,.197,0,.143),(.284,.193,0,.146),
         (.279,.188,0,.146),(.275,.184,0,.143),(.272,.181,0,.136),(.26,.17,0,.102),
         (.234,.15,0,.067),(.192,.117,0,.041),(.135,.087,0,.026),(.049,.046,0,.017),
         (.026,.026,0,.016),(.022,.022,0,.012),(0,0,0,.012)])
turn(chrome,(0,0,.015),[(0,0),(.033,0),(.034,.002),(.031,.004),(.023,.004),(.02,.001),(0,.001)])
rod(black,(0,0,.017),(0,0,.02),.026)
turn(chrome,(0,0,.019),[(0,0),(.023,0),(.025,.002),(.024,.005),(.021,.006),(0,.007)])
rod(chrome,(0,.168,.105),(0,.157,.111),.012,n=48)
rod(black,(0,.158,.111),(0,.156,.112),.009,n=48)
export()

start('07-Wall-WC')
ceramic([(0,0,.108,.111),(.106,.14,.108,.111),(.128,.15,.103,.119),
         (.146,.206,.051,.168),(.172,.245,.012,.244),(.18,.258,0,.352),
         (.18,.258,0,.383),(.178,.256,0,.392),(.17,.25,0,.397),
         (.141,.194,-.027,.397),(.135,.186,-.027,.387),(.114,.149,-.028,.294),
         (.065,.083,.021,.21),(0,0,.021,.21)],.77)
box(china,(0,.194,.26),(.328,.15,.278),.036)
for x in (-.082,.082):
    rod(chrome,(x,.175,.395),(x,.175,.428),.019)
    rod(chrome,(x-.026,.175,.429),(x+.026,.175,.429),.012)
    for y in (-.119,.035):
        rod(edge,(x*1.78,y,.396),(x*1.78,y,.405),.009)
ceramic([(.12,.159,-.042,.41),(.121,.162,-.042,.404),(.162,.205,-.042,.404),
         (.173,.214,-.042,.411),(.172,.214,-.042,.424),(.167,.207,-.042,.43),
         (.122,.164,-.042,.428),(.117,.159,-.042,.421),(.12,.159,-.042,.41)],.85)
grid(china,[[(w*power(cos(a),.84),d*power(sin(a),.84),z) for a in angles(96)]
            for w,d,z in [(0,0,-.012),(.166,.21,-.012),(.172,.216,-.01),(.175,.219,-.005),
                          (.175,.219,.006),(.17,.214,.011),(.161,.205,.012),(0,0,.012)]],
     (0,.211,.644),(1.41,0,0))
export()

start('08-Drapery')
rod(gold,(-1.29,0,2.61),(1.29,0,2.61),.017)
for s in (-1,1):
    rod(gold,(1.28*s,0,2.61),(1.325*s,0,2.61),.028)
    for i in range(9):
        x = s*(.421+.095*i)
        pipe(gold,[(x,.028*cos(a),2.607+.028*sin(a)) for a in angles(32)+[tau]],.003)
    def pleat(i,j):
        u,v = i/144,j/42
        a = 16*pi*u+.36*sin(17*u+v*3)*(1-v)
        x = .421+.76*u+(.228*u-.2)*(1-v)**2+.083*sin(v*pi)*(1-u)
        y = .061*sin(a)+.016*sin(a*2+.4)+.014*sin(u*18+v*5)+.04*(1-v)**7*sin(u*23)
        z = .026+2.562*v+.023*cos(a+.48)*(1-v)**8-.012*sin(pi*8*u)**2*v**6
        return s*x,y,z
    sheet = grid(flax,[[pleat(i,j) for i in range(145)] for j in range(43)],loop=False)
    sheet.modifiers.new('Lining','SOLIDIFY').thickness=.002
    for j in (1,41):
        pipe(edge,[pleat(i,j) for i in range(145)],.002)
export()

start('09-Rubber-tree')
turn(stone,(0,0,0),[(0,0),(.13,0),(.135,.009),(.142,.052),(.17,.254),(.17,.298),
                    (.168,.31),(.162,.314),(.154,.31),(.152,.278),(0,.278)])
for z in [.04,.055,.07,.085,.1,.115,.13,.145,.16,.175,.19,.205,.22,.235,.25]:
    r=.142+(z-.04)*.132
    turn(stone,(0,0,z),[(r-.003,-.005),(r+.002,0),(r-.003,.005)])
rod(black,(0,0,.278),(0,0,.283),.154,n=64)
leaves=[finish('Leaf '+str(i),rgb,.36) for i,rgb in enumerate([(.032,.112,.032),(.08,.193,.047),(.154,.254,.069)])]
for k in range(3):
    angle=k*tau/3
    def stem(v):
        return Vector(((.043+.119*v)*cos(angle)+.022*sin(v*7),(.043+.127*v)*sin(angle),.28+v*(1.055-.215*k)))
    pipe(forest,[stem(i/24) for i in range(25)],.008)
    for j in range(14):
        v=.175+.061*j
        a=angle+j*2.4
        direction,side=Vector((cos(a),sin(a),0)),Vector((-sin(a),cos(a),0))
        tip=stem(v)+.068*direction+Vector((0,0,.045))
        rod(forest,stem(v),tip,.003,n=10)
        length=rng.uniform(.192,.31)
        def blade(i,b):
            t=i/20
            w=.067*sin(pi*t)**.76
            z=t*(.117+.103*v)-.206*t*t+.029*sin(t*pi)*abs(b)+.015*b*sin(6*t+a)
            return tip+length*t*direction+w*b*side+Vector((0,0,z))
        grid(leaves[2 if j>11 else j%2],[[blade(i,b/4) for i in range(21)] for b in range(-4,5)],loop=False)
        pipe(sage,[blade(i,0) for i in range(20)],.0013,5)
export()

start('10-Base-cabinet')
box(forest,(0,.022,.059),(.832,.519,.118),.008)
box(black,(0,0,.487),(.882,.57,.752))
box(stone,(0,0,.881),(.924,.635,.038),.007)
for s in (-1,1):
    box(oak,(s*.439,0,.485),(.021,.579,.75))
for z,h in [(.258,.289),(.551,.286),(.78,.157)]:
    box(oak,(0,-.294,z),(.869,.022,h),.005)
    for s in (-1,1):
        rod(gold,(s*.133,-.307,z+.031),(s*.133,-.337,z+.031),.006)
    rod(gold,(-.158,-.337,z+.031),(.158,-.337,z+.031),.008)
    if z<.7:
        for s in (-1,1):
            box(oak,(s*.413,-.31,z),(.036,.012,h-.008))
            box(oak,(0,-.31,z+s*(h/2-.022)),(.79,.012,.036))
export()
bpy.ops.wm.save_as_mainfile(filepath=str(root/'Studio10.blend'))
