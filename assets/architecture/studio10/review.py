"""Render the actual exported GLBs, including a second overhead pass."""
from pathlib import Path
import sys
import bpy
from mathutils import Vector

if not bpy.app.background or bpy.data.filepath or '--factory-startup' not in sys.argv:
    raise RuntimeError('Use Blender in an isolated background session')
root = Path(__file__).resolve().parent
preview = root/'preview'
preview.mkdir(exist_ok=True)
args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
for path in sorted((root/'models').glob('*.glb')):
    if args and path.stem[:2] not in args:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(path))
    bpy.context.view_layer.update()
    objects = [o for o in scene.objects if o.type=='MESH']
    points = [o.matrix_world@v.co for o in objects for v in o.data.vertices]
    def limits(axis):
        return min(p[axis] for p in points),max(p[axis] for p in points)
    target = Vector([sum(limits(i))/2 for i in range(3)])
    size = max(b-a for a,b in map(limits,range(3)))
    print(path.stem,len(objects),sum(len(o.data.loop_triangles) for o in objects),size)
    scene.render.engine='CYCLES'
    scene.cycles.samples=9
    scene.cycles.use_denoising=True
    scene.cycles.max_bounces=5
    scene.render.resolution_percentage=100
    scene.render.resolution_x=scene.render.resolution_y=800
    scene.world=bpy.data.worlds.new("Studio")
    scene.world.color=(.39,.39,.39)
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    bpy.ops.mesh.primitive_plane_add(size=size*100,location=(0,0,limits(2)[0]-.0001))
    floor=bpy.data.materials.new('Paper')
    floor.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.66,.633,.586,1)
    bpy.context.object.data.materials.append(floor)
    for loc,w,h,power in [((-1.3,-1,1.8),1.4,2,112),((1,1.3,1.5),1,1.8,84),((1.6,-.8,.8),.38,2,32)]:
        bpy.ops.object.light_add(type='AREA',location=target+Vector(loc)*size)
        lamp=bpy.context.object
        lamp.rotation_euler=(target-lamp.location).to_track_quat('-Z','Y').to_euler()
        lamp.data.shape='RECTANGLE'
        lamp.data.size, lamp.data.size_y, lamp.data.energy=w*size,h*size,power*size**2
    bpy.ops.object.camera_add()
    cam=scene.camera=bpy.context.object
    cam.data.type='ORTHO'
    direction={'05':(1.9,-1,.68),'08':(.39,-2,.38),'06':(1,-1.6,1.47)}.get(path.stem[:2],(1,-1.74,1.12))
    for suffix,view in [('',direction),('-top',(0,-.001,2))]:
        if suffix and path.stem[:2] in ['05','08','10']:
            continue
        q=Vector(view).to_track_quat('Z','Y')
        cam.rotation_euler=q.to_euler()
        proj=[q.inverted()@(p-target) for p in points]
        bounds=[(min(p[i] for p in proj),max(p[i] for p in proj)) for i in range(2)]
        cam.location=target+q@Vector([sum(b)/2 for b in bounds]+[size*4])
        cam.data.ortho_scale=max(b-a for a,b in bounds)*1.18
        scene.render.filepath=str(preview/(path.stem+suffix+'.png'))
        bpy.ops.render.render(write_still=True)
