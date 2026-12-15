"""Rebuild the two original vinyl pencil troopers with Blender 5 in background mode.
Run blender -b -t 6 --factory-startup -P scripts/art.py -- blue 1000 /path/blue.png
"""
import bpy, sys, os, math, random
from math import sin,cos,pi,radians as rad
from mathutils import Vector
team,size,out=sys.argv[sys.argv.index('--')+1:]
blue=team=='blue'
rng=random.Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=12 if int(size)<800 else 36
scene.cycles.use_denoising=True
scene.render.resolution_x=int(size)
scene.render.resolution_y=int(size)
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - High Contrast'
def hexcolor(h):
    return tuple(((int(h[i:i+2],16)/255+.055)/1.055)**2.4 for i in [0,2,4])+(1,)
def mat(c,rough=.36,metal=.08,grain=0):
    m=bpy.data.materials.new(c); m.use_nodes=True
    n=m.node_tree.nodes; l=m.node_tree.links
    p=n.get('Principled BSDF')
    p.inputs['Base Color'].default_value=hexcolor(c)
    p.inputs['Roughness'].default_value=rough
    p.inputs['Metallic'].default_value=metal
    if grain:
        b=n.new('ShaderNodeBump'); b.inputs['Strength'].default_value=grain;b.inputs['Distance'].default_value=.014
        noise=n.new('ShaderNodeTexNoise');noise.inputs['Scale'].default_value=125
        l.new(noise.outputs[0],b.inputs['Height']);l.new(b.outputs[0],p.inputs['Normal'])
    return m
color=mat('029fea' if blue else 'fc4431',.29,.21,.096)
deep=mat('0051a1' if blue else 'b61a21')
light=mat('47c9ff' if blue else 'ff795f')
boot=mat('17253c',.35,.1,.1)
night=mat('0d1326')
trim=mat('343f54',.27,.36)
glass=mat('10182b',.16,.48)
shine=mat('ffffff',.17,.14)
cream=mat('fff9de',.31)
gold=mat('ffb414',.24,.32)
yellow=mat('ffb606',.28,.15,.12)
metal=mat('b3c8d7',.3,.68)
lead=mat('1e2435',.44,.32)
wood=mat('f9c795',.56,.05,.35)
pink=mat('ff6266',.51,.05,.14)
def parent(pos,rot,par=None):
    o=bpy.data.objects.new('group',None);bpy.context.collection.objects.link(o)
    o.location=pos;o.rotation_euler=rot;o.parent=par
    return o
def finish(o,m,par,bevel=0):
    o.data.materials.append(m)
    o.parent=par
    if bevel:
        b=o.modifiers.new('Rounded edges','BEVEL');b.width=bevel;b.segments=5
        o.modifiers.new('Normals','WEIGHTED_NORMAL')
    for p in o.data.polygons: p.use_smooth=True
    return o
def ell(pos,r,m,par,rot=(0,0,0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=36,location=pos,rotation=rot)
    o=bpy.context.object;o.scale=r
    return finish(o,m,par)
def box(pos,r,m,par,b=.06,rot=(0,0,0)):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pos,rotation=rot)
    o=bpy.context.object
    for v in o.data.vertices:
        v.co.x*=r[0];v.co.y*=r[1];v.co.z*=r[2]
    return finish(o,m,par,b)
def cyl(pos,r,d,m,par,rot=(0,0,0),b=.028,n=64,top=None):
    bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=r,radius2=r if top==None else top,depth=d,location=pos,rotation=rot)
    return finish(bpy.context.object,m,par,b)
def line(path,thick,m,par):
    cu=bpy.data.curves.new('seam','CURVE');cu.dimensions='3D';cu.bevel_depth=thick;cu.bevel_resolution=4
    sp=cu.splines.new('POLY');sp.points.add(len(path)-1)
    for p,co in zip(sp.points,path):p.co=(*co,1)
    o=bpy.data.objects.new('seam',cu);bpy.context.collection.objects.link(o);o.parent=par;o.data.materials.append(m)
def plate(coords,material,par,thick=.03):
    me=bpy.data.meshes.new('badge')
    me.from_pydata(coords,[],[list(range(len(coords)))])
    o=bpy.data.objects.new('badge',me);bpy.context.collection.objects.link(o)
    o.modifiers.new('Enamel','SOLIDIFY').thickness=thick
    return finish(o,material,par,.013)
root=parent((0,0,0),(0,0,rad(17)))
# Two chunky boots and separate ribbed soles
for s in [-1,1]:
    foot=parent((s*.415,-.045*s,.03),(0,0,rad(s*12)),root)
    ell((0,0,.58),(.295,.29,.42),deep,foot)
    box((0,-.14,.26),(.652,.92,.46),boot,foot,.20)
    box((0,-.158,.094),(.675,.93,.18),night,foot,.078)
    for j in range(4):box((s*.32,-.43+j*.17,.09),(.04,.047,.11),trim,foot,.018)
    cyl((0,0,.49),.35,.149,trim,foot,b=.05)
# Backpack, body, belt and utility pouches
box((-.22,.48,1.22),(1.36,.72,1.25),boot,root,.22)
box((-.26,.55,1.3),(1.43,.69,.78),deep,root,.14)
for i in [-1,1]:box((i*.34,.78,1.3),(.18,.18,1.1),boot,root,.043)
ell((0,0,1.12),(.717,.56,.719),color,root)
cyl((0,0,.851),.659,.26,boot,root,b=.075).scale.y=.83
box((0,-.568,.85),(.339,.108,.236),gold,root,.047)
box((0,-.631,.85),(.204,.018,.116),boot,root,.008)
for i in [-1,1]:
    box((i*.52,-.367,.85),(.25,.26,.3),trim,root,.054,(0,0,rad(i*28)))
    ell((i*.525,-.49,.89),(.027,.024,.029),metal,root)
# Bandanna tails and collar
scarf=yellow if blue else cream
plate([(-.26,.22,1.53),(-.95,.24,1.61),(-1.38,.27,1.88),(-1.94,.32,1.75),(-1.68,.22,1.6),(-1.77,.2,1.45),(-1.29,.24,1.49),(-.78,.28,1.27)],scarf,root,.087)
plate([(-.45,.29,1.48),(-1.19,.26,1.35),(-1.52,.25,1.09),(-1.12,.23,1.09),(-.5,.28,1.21)],scarf,root,.063)
ell((0,0,1.58),(.79,.643,.24),scarf,root,(0,-.06,0))
# Black smoked visor with inset rim
head=parent((.026,0,2.46),(rad(-5),rad(4),rad(13)),root)
ell((0,0,-.012),(1.1,.93,1.025),deep,head)
box((0,-.428,-.11),(2.096,1.31,1.472),boot,head,.624)
box((0,-.562,-.144),(1.977,1.213,1.315),glass,head,.582)
for s in [-1,1]:
    ell((s*.416,-1.154,-.103),(.116,.068,.266),cream,head,(0,rad(-s*(9 if blue else 17)),0))
    ell((s*.398,-1.215,-.045),(.052,.014,.132),shine,head)
    cyl((s*1.032,-.07,-.14),.373,.151,boot,head,(0,pi/2,0))
    cyl((s*1.11,-.07,-.14),.315,.115,color,head,(0,pi/2,0))
    cyl((s*1.17,-.07,-.14),.156,.043,trim,head,(0,pi/2,0))
    cyl((s*1.2,-.07,-.14),.079,.026,metal,head,(0,pi/2,0))
# Pressed steel helmet with lip, side fasteners and enamel insignia
helm=parent((0,0,.281),(rad(-4),0,0),head)
cap=ell((0,0,-.01),(1.218,1.168,1.073),color,helm)
for v in cap.data.vertices: v.co.z=max(0,v.co.z)
cyl((0,0,.139),1.199,.295,color,helm,b=.06).scale.y=.965
ell((0,-.04,.005),(1.31,1.281,.139),boot,helm)
ell((0,-.051,.064),(1.329,1.292,.13),color,helm)
for sx in [-1,1]:
    for az in [1.06,1.67,2.3]:
        ell((sx*1.177*sin(az),-1.125*cos(az),.233),(.061,.062,.059),trim,helm)
    for off,w in [(0,.051),(.134,.024)]:
        a=sx*(.58+off)
        line([(1.191*sin(a)*cos(i*.022),-1.14*cos(a)*cos(i*.022),1.07*sin(i*.022)) for i in range(8,72)],w,cream,helm)
badge=parent((0,-1.034,.542),(rad(-31),0,0),helm)
if blue:
    plate([(sin(i*pi/5)*(.33 if i%2==0 else .157),-.053,cos(i*pi/5)*(.33 if i%2==0 else .157)) for i in range(10)],cream,badge,.066)
else:
    for dz in [-.09,.125]:
        plate([(-.29,-.065,dz+.02),(0,-.065,dz+.169),(.29,-.065,dz+.02),(.29,-.065,dz-.11),(0,-.065,dz+.035),(-.29,-.065,dz-.11)],cream,badge,.054)
# Giant sharpened pencil, with inset graphite and crimped eraser ferrule
arm=parent((.351,-.963,1.25),(0,rad(64 if blue else 59),0),root)
cyl((0,0,.209),.204,2.31,yellow if blue else color,arm,b=.01,n=6)
cyl((0,0,1.612),.204,.50,wood,arm,b=.005,n=6,top=.061)
cyl((0,0,1.94),.064,.173,lead,arm,b=.007,top=.011)
cyl((0,0,-1.104),.201,.336,metal,arm,b=.012)
for i in [-1.232,-1.171,-1.046,-.987]:cyl((0,0,i),.212,.03,trim,arm,b=.007)
cyl((0,0,-1.38),.188,.249,pink,arm,b=.034)
# Low-profile stitched gloves with flat palm pads, separate phalanges and folded thumbs.
fabric=mat('26344a',.68,.07,.21)
sewn=mat('46536a',.54,.1,.23)
for side in [-1,1]:
    box((side*.697,-.322,1.286),(.523,.56,.52),color,root,.157,(.38,.09*side,.24*side))
box((-.558,-.66,1.157),(.415,.57,.366),deep,root,.119,(rad(20),0,rad(18)))
box((-.443,-.752,1.083),(.364,.211,.267),fabric,root,.058,(rad(22),0,rad(24)))
box((-.405,-.791,1.056),(.364,.13,.262),trim,root,.048,(rad(24),0,rad(25)))
box((.852,-.594,1.406),(.36,.63,.334),fabric,root,.089,(-.29,0,.06))
for index,z in enumerate([-.542,.622]):
    handed=1 if index==0 else -1
    box((.019,.152,z),(.451,.187,.455),fabric,arm,.062)
    box((.189,.025,z),(.16,.32,.448),night,arm,.056)
    for j in range(4):
        dz=z+(j-1.5)*.113*handed
        x=.088+[.048,.006,0,.009][j]
        box((.19,-.119,dz),(.127,.185,.108),fabric,arm,.036,(0,0,-.38))
        box((x,-.214,dz),(.224,.113,.106),trim,arm,.035,(0,0,.19))
        box((x-.117,-.213,dz+.005*handed),(.105,.107,.103),fabric,arm,.037,(0,-.05*handed,-.21))
        box((x+.042,-.265,dz),(.069,.019,.077),sewn,arm,.009,(0,0,.16))
    box((-.19,.009,z+.087*handed),(.132,.319,.212),fabric,arm,.047,(0,-.037,.05))
    box((-.161,-.166,z+.108*handed),(.137,.16,.176),trim,arm,.045,(0,-.18*handed,.43))
    box((-.113,-.248,z+.055*handed),(.133,.109,.188),fabric,arm,.042,(0,-.63*handed,.18))
world=bpy.data.worlds.new('Studio')
world.use_nodes=True;world.node_tree.nodes.get('Background').inputs[0].default_value=(.67,.77,1.,1.)
world.node_tree.nodes.get('Background').inputs[1].default_value=.45;scene.world=world
def lightbox(loc,energy,scale,col):
    bpy.ops.object.light_add(type='AREA',location=loc)
    l=bpy.context.object;l.data.energy=energy;l.data.shape='DISK';l.data.size=scale
    l.data.color=col;l.rotation_euler=(Vector((0,0,1.8))-l.location).to_track_quat('-Z','Y').to_euler()
lightbox((-4,-5,8),810,4.5,(1,.945,.88))
lightbox((5,-3,4),265,3,(.79,.87,1))
lightbox((1,3,6),1160,3,(1,.99,.93))
lightbox((-5,2,2),530,2,(.65,.85,1))
bpy.ops.object.camera_add(location=(.31,-10,3.62))
cam=bpy.context.object; cam.data.type='ORTHO';cam.data.ortho_scale=4.74
cam.rotation_euler=(Vector((.31,0,1.87))-cam.location).to_track_quat('-Z','Y').to_euler();scene.camera=cam
scene.render.filepath=os.path.abspath(out)
bpy.ops.render.render(write_still=True)
