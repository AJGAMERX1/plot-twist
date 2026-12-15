"""Floating slate and loose ink fragments, generated alongside art.py."""
from pathlib import Path
exec((Path(__file__).parent/'art.py').read_text().split('root=parent')[0])
from mathutils.noise import noise
rng.seed(121 if blue else 45)
graphite=mat('1c2942',.86,.03,.77)
slate=mat('35455c',.73,.11,.71)
seam=mat('101827',.92,.07,.51)
def chunk(x,y,z,r,d,h,s):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=s,radius=1,location=(x,y,z))
    o=bpy.context.object
    off=rng.random()*200
    for v in o.data.vertices:
        a,b,c=v.co
        f=noise(Vector((a*3,b*3,c*3+off)))*.21+1
        v.co.x*=r*f;v.co.y*=d*f
        v.co.z=h*(min(.42,c*f) if r>.45 else c)
    o.data.materials.append(graphite);o.data.materials.append(slate);o.data.materials.append(seam)
    for p in o.data.polygons:
        p.material_index=1 if rng.random()<.12 else 2 if rng.random()<.12 else 0
    o.rotation_euler[2]=rng.uniform(-.21,.21)
chunk(0,0,-.392,2.59,1.48,.92,4)
for i in range(42):
    u=rng.uniform(0,2*pi)
    r=rng.uniform(.2,.71)
    chunk(2.05*sin(u),1.17*cos(u),-.16-r*.45,r,r*.83,r,2 if i%3 else 3)
for i in range(68):
    x=rng.uniform(-3.1,3.1);r=rng.uniform(.018,.13)
    if abs(x)<1.34:continue
    chunk(x,rng.uniform(-1.3,1.25),-rng.uniform(-.18,.94),r,r,r*rng.uniform(.71,1.28),1 if i%2 else 2)
for i in range(35):
    x=rng.uniform(-2.14,2.14);r=rng.uniform(.01,.206)
    if abs(x)<1:continue
    chunk(x,rng.uniform(-.89,.89),-.019,r,r,r*.92,2)
exec('world='+ (Path(__file__).parent/'art.py').read_text().split('world=bpy.data.worlds.new')[1].split('bpy.ops.object.camera_add')[0].join(['bpy.data.worlds.new','']))
scene.render.resolution_y=round(int(size)*.35)
bpy.ops.object.camera_add(location=(0,-10,1.55))
cam=bpy.context.object; cam.data.type='ORTHO';cam.data.ortho_scale=6.65
cam.rotation_euler=(Vector((0,0,-.65))-cam.location).to_track_quat('-Z','Y').to_euler();scene.camera=cam
scene.render.filepath=os.path.abspath(out)
bpy.ops.render.render(write_still=True)
