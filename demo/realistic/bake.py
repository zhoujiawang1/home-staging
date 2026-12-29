
import bpy,sys,os,time,math
S=os.path.dirname(os.path.abspath(__file__)); O=S+"/out"; os.makedirs(O,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=S+"/room.blend"); s=bpy.context.scene
p=bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type="METAL"; p.get_devices()
for d in p.devices: d.use=True
objs=[o for o in s.objects if o.type=="MESH"]; R=dict(room=1536,floor=1024,rug=512,branches=256,fireplace=512)
for o in objs:
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active=o; me=o.data
    lm=me.uv_layers.new(name="Light"); me.uv_layers.active=lm
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.002,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode="OBJECT")
    img=bpy.data.images.new("LM_"+o.name,R.get(o.name,768),R.get(o.name,768),float_buffer=True,is_data=True)
    for m in me.materials:
        n=m.node_tree.nodes.new("ShaderNodeTexImage"); n.name="BAKE"; n.image=img; u=m.node_tree.nodes.new("ShaderNodeUVMap"); u.uv_map="Light"; m.node_tree.links.new(u.outputs[0],n.inputs[0]); m.node_tree.nodes.active=n
    for l in me.uv_layers: l.active_render=(l.name=="UVMap")
    s.cycles.samples=int(sys.argv[1])*(2 if o.name in('room','fireplace') else 1); s.render.bake.margin=6; a=time.time()
    bpy.ops.object.bake(type="DIFFUSE",pass_filter={"DIRECT","INDIRECT"},uv_layer="Light",margin=6)
    img.filepath_raw=f"{O}/{o.name}.hdr"; img.file_format="HDR"; img.save(); print("BAKED",o.name,round(time.time()-a),flush=True)
    for m in me.materials:
        nt=m.node_tree; nt.nodes.remove(nt.nodes["BAKE"])
        for n in [n for n in nt.nodes if n.type=="UVMAP" and n.uv_map=="Light"]: nt.nodes.remove(n)
bpy.ops.object.select_all(action="DESELECT")
for o in objs: o.select_set(True); o.data.uv_layers.active_index=0
bpy.ops.export_scene.gltf(filepath=O+"/room.glb",use_selection=True,export_format="GLB",export_image_format="JPEG",export_jpeg_quality=85,export_lights=False,export_cameras=False)
c=s.camera; c.data.type="PANO"; c.data.panorama_type="EQUIRECTANGULAR"; c.location=(0,1.2,1.35); c.rotation_euler=(math.pi/2,0,-math.pi/2)
s.render.resolution_x=1024; s.render.resolution_y=512; s.cycles.samples=128; s.cycles.use_denoising=True; s.render.image_settings.file_format="HDR"; s.render.filepath=O+"/reflections.hdr"; bpy.ops.render.render(write_still=True); print("PANO",flush=True)
