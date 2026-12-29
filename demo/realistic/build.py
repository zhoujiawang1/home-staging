
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix, noise
S=os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
import addon_utils; addon_utils.enable("cycles"); addon_utils.enable("io_scene_gltf2")
scene=bpy.context.scene; random.seed(4)

def texture(nt,name,kind,color=True):
    n=nt.nodes.new("ShaderNodeTexImage"); n.image=bpy.data.images.load(f"{S}/tex/{name}_{kind}.jpg",check_existing=True)
    if not color: n.image.colorspace_settings.name="Non-Color"
    return n
def material(name,color=None,tex=None,rough=0.8,metal=0,tint=None,bump=1.0):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value=rough; b.inputs["Metallic"].default_value=metal
    if color: b.inputs["Base Color"].default_value=(*color,1)
    if tex:
        if color is None:
            nt.links.new(texture(nt,tex,"diff").outputs[0],b.inputs["Base Color"])
        nm=nt.nodes.new("ShaderNodeNormalMap"); nm.inputs["Strength"].default_value=bump
        nt.links.new(texture(nt,tex,"nor",False).outputs[0],nm.inputs["Color"]); nt.links.new(nm.outputs[0],b.inputs["Normal"])
        if metal==0: nt.links.new(texture(nt,tex,"rough",False).outputs[0],b.inputs["Roughness"])
    return m
M=dict(
  wall=material("wall",(0.70,0.675,0.63),"white_plaster_02",bump=0.25), trim=material("trim",(0.86,0.85,0.82),rough=0.45),
  linen=material("linen",(0.63,0.59,0.53),"rough_linen",bump=0.6), pillow=material("pillow",(0.70,0.61,0.52),"rough_linen",bump=1.0),
  oak=material("oak",tex="white_oak_veneer"), walnut=material("walnut",tex="natural_walnut_veneer"), floor=material("floor",tex="laminate_floor_02"),
  rug=material("rug",tex="poly_wool_herringbone",bump=1.0), steel=material("steel",(0.035,0.029,0.025),"white_plaster_02",rough=0.42,metal=0.0,bump=0.15),
  black=material("black",(0.012,0.012,0.012),rough=0.45), curtain=material("curtain",(0.47,0.42,0.37),"rough_linen",bump=0.6),
  bark=material("bark",(0.10,0.06,0.035),rough=0.9), bud=material("bud",(0.62,0.55,0.12),rough=0.7), paper=material("paper",(0.80,0.79,0.76),rough=0.6), logs=material("logs",(0.35,0.32,0.29),rough=0.9))
SIZE=dict(linen=.27,pillow=.27,oak=1.0,walnut=1.0,floor=1.7,rug=.28,wall=1.0,steel=1.0,curtain=.27)
groups={}
def finish(ob,mat,group,smooth=True,angle=40):
    """Box-projects the texture at real size and files the object under a group."""
    me=ob.data
    if mat: me.materials.clear(); me.materials.append(M[mat])
    s=SIZE.get(mat,1); uv=(me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    big=max(range(3),key=lambda i:ob.dimensions[i]) if len(me.vertices) else 0
    for p in me.polygons:
        a=max(range(3),key=lambda i:abs(p.normal[i])); u,v=[i for i in range(3) if i!=a]
        if mat in("oak","walnut") and u!=big and v==big: pass
        elif mat in("oak","walnut"): u,v=v,u
        for l in p.loop_indices:
            c=me.vertices[me.loops[l].vertex_index].co; uv[l].uv=(c[u]/s,c[v]/s)
        p.use_smooth=smooth
    if smooth:
        bpy.context.view_layer.objects.active=ob
        for o in bpy.context.selected_objects: o.select_set(False)
        ob.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    groups.setdefault(group,[]).append(ob); return ob
def mesh(name,verts,faces):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.update(); ob=bpy.data.objects.new(name,me); scene.collection.objects.link(ob); return ob
def apply_mods(ob):
    dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data=me
def box(size,at,mat,group,r=0.004,seg=2,rot=0):
    x,y,z=[d/2 for d in size]
    ob=mesh("box",[(sx*x,sy*y,sz*z) for sx in(-1,1) for sy in(-1,1) for sz in(-1,1)],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
    if r: 
        b=ob.modifiers.new("b","BEVEL"); b.width=r; b.segments=seg; apply_mods(ob)
    finish(ob,mat,group); ob.location=at; ob.rotation_euler.z=rot; return ob
def soft(size,mat,group,n=26,puff=.5,square=5,wrinkle=.006,seed=0,box_like=False):
    """A stuffed cushion lying flat: thick in the middle, pinched at its edge seam."""
    w,h,t=size; verts=[];faces=[]
    m=max(8,int(n*h/w))
    for side in(1,-1):
        for j in range(m+1):
            for i in range(n+1):
                u=-math.cos(math.pi*i/n)*.35+(2*i/n-1)*.65; v=-math.cos(math.pi*j/m)*.35+(2*j/m-1)*.65
                k=max(0,(1-abs(u)**square)*(1-abs(v)**square))**puff
                pinch=1-(0 if box_like else .045)*(1-u*u)*abs(v)**3; pinch2=1-(0 if box_like else .045)*(1-v*v)*abs(u)**3
                wr=noise.fractal(Vector((u*2.2+seed,v*2.2*h/w,side*1.7+seed)),1,2,4)*wrinkle*k*3
                verts.append((u*w/2*pinch2,v*h/2*pinch,side*(t/2*k)+wr))
    q=(n+1)*(m+1)
    for s in range(2):
        for j in range(m):
            for i in range(n):
                a=s*q+j*(n+1)+i; f=(a,a+1,a+n+2,a+n+1); faces.append(f if s==0 else f[::-1])
    ob=mesh("soft",verts,faces); bm=bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-4); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.calc_volume(signed=True)<0 and bmesh.ops.reverse_faces(bm,faces=bm.faces); bm.to_mesh(ob.data); bm.free()
    return finish(ob,mat,group,angle=80)
def put(ob,at,rot=(0,0,0),parent=None):
    m=Matrix.LocRotScale(Vector(at),__import__("mathutils").Euler(rot),None); ob.matrix_world=(parent or Matrix())@m; return ob
def lathe(profile,at,mat,group,seg=28):
    v=[];f=[]
    for r,z in profile:
        for i in range(seg): a=2*math.pi*i/seg; v.append((r*math.cos(a),r*math.sin(a),z))
    for j in range(len(profile)-1):
        for i in range(seg): f.append((j*seg+i,j*seg+(i+1)%seg,(j+1)*seg+(i+1)%seg,(j+1)*seg+i))
    f.append(tuple(range((len(profile)-1)*seg,len(profile)*seg))); ob=mesh("lathe",v,f); finish(ob,mat,group,angle=50); ob.location=at; return ob
def tube(points,r0,r1,mat,group,seg=5):
    v=[];f=[]
    for k,p in enumerate(points):
        d=(points[min(k+1,len(points)-1)]-points[max(k-1,0)]).normalized(); a=d.orthogonal().normalized(); b=d.cross(a); r=r0+(r1-r0)*k/(len(points)-1)
        for i in range(seg): t=2*math.pi*i/seg; v.append(tuple(p+a*r*math.cos(t)+b*r*math.sin(t)))
    for k in range(len(points)-1):
        for i in range(seg): f.append((k*seg+i,k*seg+(i+1)%seg,(k+1)*seg+(i+1)%seg,(k+1)*seg+i))
    return finish(mesh("tube",v,f),mat,group,angle=80)
def load(name,at,rot,scale,group):
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{S}/models/{name}/{name}.gltf"); new=[o for o in bpy.data.objects if o not in before]
    T=Matrix.LocRotScale(Vector(at),__import__("mathutils").Euler((0,0,rot)),Vector((scale,)*3))
    for o in new:
        if o.type!="MESH": continue
        o.data=o.data.copy(); w=T@o.matrix_world; o.parent=None; o.matrix_world=w
        for l in o.data.uv_layers: l.name="UVMap"; break
        for i,slot in enumerate(o.data.materials):
            if slot and "legs" in slot.name:
                o.data.materials[i]=M["oak"]
            if slot and "pillow" in slot.name:
                o.data.materials[i]=M["linen"]; uv=o.data.uv_layers[0].data
                for q in o.data.polygons:
                    if q.material_index==i:
                        for li in q.loop_indices: uv[li].uv*=5
        groups.setdefault(group,[]).append(o)

# Room. x is right, y is away from the camera, z is up.
X,Y0,Y1,Hh=3.6,-1.9,5.0,2.65
def wall(axis,at,lo,hi,holes,thick):
    us=sorted({lo,hi,*[h[0] for h in holes],*[h[1] for h in holes]}); zs=sorted({0,Hh,*[h[2] for h in holes],*[h[3] for h in holes]})
    for a,b in zip(us,us[1:]):
        for c,d in zip(zs,zs[1:]):
            if any(h[0]<=a and b<=h[1] and h[2]<=c and d<=h[3] for h in holes): continue
            size=(b-a,.2,d-c) if axis=="x" else (.2,b-a,d-c); mid=((a+b)/2,at+thick,(c+d)/2) if axis=="x" else (at+thick,(a+b)/2,(c+d)/2)
            o=box(size,mid,"wall","room",r=0); 
            for p in o.data.polygons: p.use_smooth=False
def window(axis,at,a,b,c,d,nu,nz):
    def bar(u0,u1,z0,z1,t=.05):
        size=(u1-u0,t,z1-z0) if axis=="x" else (t,u1-u0,z1-z0); mid=((u0+u1)/2,at,(z0+z1)/2) if axis=="x" else (at,(u0+u1)/2,(z0+z1)/2); box(size,mid,"trim","room",r=.004,seg=1)
    w=.05; bar(a,a+w,c,d); bar(b-w,b,c,d); bar(a+w,b-w,c,c+w); bar(a+w,b-w,d-w,d)
    for i in range(1,nu): u=a+(b-a)*i/nu; bar(u-.011,u+.011,c,d,.03)
    for i in range(1,nz): z=c+(d-c)*i/nz; bar(a,b,z-.011,z+.011,.03)
back=[(-2.35,-1.45,.95,2.05),(1.45,2.35,.95,2.05)]; left=[(.9,3.7,.45,2.25)]
wall("x",Y1,-X-.2,X+.2,back,.1); wall("y",-X,Y0,Y1,left,-.1); wall("y",X,Y0,Y1,[],.1); wall("x",Y0,-X-.2,X+.2,[],-.1)
for a,b,c,d in back:
    window("x",Y1+.06,a,b,c,d,2,3)
    for u0,u1,z0,z1 in((a-.07,a,c-.07,d+.07),(b,b+.07,c-.07,d+.07),(a-.07,b+.07,d+.0705,d+.12),(a-.1,b+.1,c-.09,c-.002)): dd=.07 if z1<c else .03; box((u1-u0,dd,z1-z0),((u0+u1)/2,Y1-dd/2+.003,(z0+z1)/2),"trim","room",seg=1)
    box((b-a+.2,.07,.07),((a+b)/2,Y1-.05,d+.12),"trim","room",r=.03,seg=3)
a,b,c,d=left[0]; window("y",-X-.06,a,b,c,d,2,1); box((.2,b-a,.03),(-X-.04,(a+b)/2,c-.0),"trim","room",seg=1); box((.09,b-a+.1,.09),(-X+.05,(a+b)/2,d+.03),"trim","room",r=.04,seg=3)
box((2*X+.4,Y1-Y0+.4,.1),(0,(Y0+Y1)/2,-.05),"floor","floor",r=0); box((2*X+.4,Y1-Y0+.4,.1),(0,(Y0+Y1)/2,Hh+.05),"wall","room",r=0)
box((.16,Y1-Y0,.2),(2.45,(Y0+Y1)/2,Hh-.1),"walnut","room")
for x0,x1,y in((-X,-.95,Y1),(.95,X,Y1)): box((x1-x0,.02,.11),((x0+x1)/2,y-.01,.055),"trim","room",seg=1)
box((.02,Y1-Y0,.11),(X-.01,(Y0+Y1)/2,.055),"trim","room",seg=1); box((.02,Y1-Y0,.11),(-X+.01,(Y0+Y1)/2,.055),"trim","room",seg=1)
# Fireplace with an opening
fx,fy=.95,Y1-.34
for size,at in(((.33,.34,Hh),(-.785,fy+.17,Hh/2)),((.33,.34,Hh),(.785,fy+.17,Hh/2)),((1.24,.34,.38),(0,fy+.17,.19)),((1.24,.34,Hh-.74),(0,fy+.17,.74+(Hh-.74)/2))): box(size,at,"steel","fireplace",r=0)
box((1.24,.02,.36),(0,Y1-.03,.56),"black","fireplace",r=0)
for z in(.39,.73): box((1.24,.02,.02),(0,fy-.005,z),"black","fireplace",r=0)
for x in(-.61,.61): box((.02,.02,.36),(x,fy-.005,.56),"black","fireplace",r=0)
for i in range(16):
    x=-.52+i*.07; tube([Vector((x-.07,fy+.13+random.uniform(-.05,.05),.42)),Vector((x,fy+.14,.45+random.random()*.03)),Vector((x+.08,fy+.13+random.uniform(-.06,.06),.42+random.random()*.05))],.022,.016,"logs","fireplace",7)
# Curtain on the right-hand wall, with a rod
n=120; v=[];f=[]
for i in range(n+1):
    y=3.75+i/n*.8; x=X-.12+.035*math.sin(i/n*math.pi*17)+.01*math.sin(i*.9)
    for z in(.02,1.2,2.28): v.append((x,y+.012*math.sin(z*3+i),z))
for i in range(n):
    for j in range(2): a=i*3+j; f.append((a,a+1,a+4,a+3))
finish(mesh("curtain",v,f),"curtain","decor",angle=80); box((.025,3.0,.025),(X-.12,3.2,2.3),"black","decor",r=.01)

box((3.9,3.7,.014),(0,2.15,.007),"rug","rug",r=.005)

def sofa(P,g,seed):
    L,D=2.35,.95
    def b(size,at,r): o=box(size,(0,0,0),"linen",g,r=r,seg=4); return put(o,at,parent=P)
    b((L-.03,D-.03,.17),(0,0,.27),.02); b((L-.04,.13,.50),(0,-D/2+.066,.439),.03)
    for s in(-1,1): b((.11,D+.016,.508),(s*(L/2-.055),0,.44),.03)
    inner=L-.24
    put(soft((inner,.80,.20),"linen",g,n=60,puff=.22,square=14,wrinkle=.004,seed=seed,box_like=True),(0,.075,.44),parent=P)
    for i in range(2): put(soft((inner/2-.01,.50,.24),"linen",g,n=34,puff=.38,square=7,wrinkle=.009,seed=seed+i+3),((i-.5)*inner/2,-.24,.72),(math.radians(74),0,math.radians(1.5*(-1)**i)),P)
    put(soft((.52,.52,.20),"pillow" if seed>10 else "linen",g,n=30,puff=.5,square=4,wrinkle=.008,seed=seed+8),(L/2-.40 if seed<10 else -L/2+.40,-.02,.76),(math.radians(66),math.radians(9),math.radians(8 if seed>10 else -8)),P)
    if seed>10: put(soft((.50,.32,.16),"pillow",g,n=30,puff=.5,square=4,wrinkle=.006,seed=seed+9),(-L/2+.60,.17,.655),(math.radians(62),0,math.radians(-5)),P)
    for x in(-L/2+.09,L/2-.09):
        for y in(-D/2+.09,D/2-.09): o=lathe([(.009,0),(.018,.19)],(0,0,0),"black",g,10); put(o,(x,y,0),parent=P)
E=__import__("mathutils").Euler
sofa(Matrix.LocRotScale(Vector((-1.95,2.45,.012)),E((0,0,-math.pi/2)),None),"sofa_left",2)
sofa(Matrix.LocRotScale(Vector((1.95,2.45,.012)),E((0,0,math.pi/2)),None),"sofa_right",20)
# Coffee table with books and a vase of branches
box((1.25,1.25,.30),(0,2.35,.225),"oak","table",r=.004); box((1.13,1.13,.07),(0,2.35,.045),"black","table",r=0)
for i,(w,d,h,x,y,r,m) in enumerate(((.33,.25,.03,.30,2.12,.05,"paper"),(.31,.23,.028,.30,2.12,-.02,"black"),(.29,.22,.026,.30,2.12,.09,"paper"),(.12,.10,.05,.29,2.13,.3,"paper"))): box((w,d,h),(x,y,.392+sum((.03,.028,.026,.05)[:i])),m,"table",r=.002,rot=r)
VX,VY=-.12,2.42; load("ceramic_vase_02",(VX,VY,.375),0,1.35,"table")
def twig(p,d,length,r,depth):
    pts=[p.copy()]; k=9
    for i in range(k):
        d=(d+Vector((random.gauss(0,.13),random.gauss(0,.13),random.gauss(.02,.08)))).normalized(); p=p+d*length/k; pts.append(p.copy())
        if depth and i>2 and random.random()<.55: twig(p.copy(),(d+Vector((random.gauss(0,.6),random.gauss(0,.6),random.gauss(.1,.3)))).normalized(),length*random.uniform(.25,.5),r*.55,depth-1)
        if r<.0035 and random.random()<.33:
            q=p+Vector([random.uniform(-.006,.006) for _ in range(3)]); lathe([(.001,0),(.0065,.006),(.007,.012),(.001,.022)],q,"bud","branches",6)
    tube(pts,r,r*.45,"bark","branches")
for i in range(6):
    a=i/6*2*math.pi+random.uniform(-.3,.3); lean=random.uniform(.25,.75); twig(Vector((VX,VY,.70)),Vector((math.cos(a)*lean*1.15,math.sin(a)*lean*.5,1)).normalized(),random.uniform(.65,1.0),.0046,2)
# Consoles, vases, turned wooden totems
for s in(-1,1):
    cx=s*1.95; box((1.35,.32,.02),(cx,Y1-.2,.74),"black","decor",r=.002)
    for x in(-.66,.66):
        for y in(-.15,.15): box((.018,.018,.73),(cx+x,Y1-.2+y,.365),"black","decor",r=0)
load("ceramic_vase_04",(-2.42,Y1-.2,.75),.6,1.25,"decor"); load("ceramic_vase_01",(-2.12,Y1-.17,.75),0,.62,"decor")
for i in range(3): box((.30-.02*i,.21,.03),(-1.5,Y1-.2,.765+.03*i),"paper" if i!=1 else "black","decor",r=.002,rot=.06*i)
def totem(x,y,h,R):
    pr=[];z=0
    while z<h:
        s=random.uniform(.09,.15); r=R*random.uniform(.75,1.1)
        for k in range(9): t=k/8; pr.append((r*(.5+.5*math.sin(math.pi*t)**.5),z+s*t))
        z+=s
    lathe(pr,(x,y,0),"oak","decor",26)
totem(1.18,Y1-.62,1.15,.085); totem(1.02,Y1-.80,.75,.095)
load("modern_arm_chair_01",(-.66,.72,.014),math.pi+.12,1,"chairs"); load("modern_arm_chair_01",(.66,.72,.014),math.pi-.12,1,"chairs")

final=[]
for g,obs in groups.items():
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]; 
    if len(obs)>1: bpy.ops.object.join()
    o=bpy.context.view_layer.objects.active; o.name=o.data.name=g; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    for l in list(o.data.uv_layers):
        if l.name!="UVMap": o.data.uv_layers.remove(l)
    final.append(o)
for o in list(bpy.data.objects):
    if o.type=="EMPTY": bpy.data.objects.remove(o)

# Light: sky through the windows, and sun from the left
w=bpy.data.worlds.new("w"); scene.world=w; w.use_nodes=True; nt=w.node_tree; e=nt.nodes.new("ShaderNodeTexEnvironment"); e.image=bpy.data.images.load(f"{S}/sky.hdr")
mp=nt.nodes.new("ShaderNodeMapping"); tc=nt.nodes.new("ShaderNodeTexCoord"); nt.links.new(tc.outputs["Generated"],mp.inputs[0]); nt.links.new(mp.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],nt.nodes["Background"].inputs[0]); nt.nodes["Background"].inputs[1].default_value=7
def area(at,rot,sx,sy):
    l=bpy.data.lights.new("portal","AREA"); l.shape="RECTANGLE"; l.size=sx; l.size_y=sy; l.cycles.is_portal=True; o=bpy.data.objects.new("portal",l); o.location=at; o.rotation_euler=rot; scene.collection.objects.link(o)
area((-X-.15,2.3,1.35),(0,-math.pi/2,0),1.8,2.8)
for s in(-1.9,1.9): area((s,Y1+.15,1.5),(-math.pi/2,0,0),.9,1.1)
l=bpy.data.lights.new("sun","SUN"); l.energy=26; l.angle=.02; l.color=(1,.94,.85); o=bpy.data.objects.new("sun",l); o.rotation_euler=Vector((-1,.18,.95)).to_track_quat("Z","Y").to_euler(); scene.collection.objects.link(o)
l=bpy.data.lights.new("fill","AREA"); l.shape="RECTANGLE"; l.size=5; l.size_y=2.2; l.energy=75; l.color=(1,.97,.93); l.cycles.is_portal=False
o=bpy.data.objects.new("fill",l); o.location=(1.2,Y0+.05,1.5); o.rotation_euler=(math.pi/2,0,0); o.visible_camera=False; o.visible_glossy=False; scene.collection.objects.link(o)
cam=bpy.data.cameras.new("cam"); cam.lens=22; cam.sensor_width=36; co=bpy.data.objects.new("cam",cam); co.location=(0,-1.65,1.5); co.rotation_euler=(math.radians(86.5),0,0); scene.collection.objects.link(co); scene.camera=co
scene.render.engine="CYCLES"; p=bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type="METAL"; p.get_devices()
for d in p.devices: d.use=True
scene.cycles.device="GPU"; scene.view_settings.view_transform="AgX"; scene.view_settings.look="AgX - High Contrast"; scene.view_settings.exposure=.25
scene.cycles.max_bounces=12; scene.cycles.diffuse_bounces=8
print("TRIS",{o.name:sum(len(p.vertices)-2 for p in o.data.polygons) for o in final})
bpy.ops.wm.save_as_mainfile(filepath=S+"/room.blend",compress=True)
