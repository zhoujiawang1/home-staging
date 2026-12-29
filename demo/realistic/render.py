
import bpy,sys,os
S=os.path.dirname(os.path.abspath(__file__)); out,w,spp=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
bpy.ops.wm.open_mainfile(filepath=S+"/room.blend"); s=bpy.context.scene
p=bpy.context.preferences.addons["cycles"].preferences; p.compute_device_type="METAL"; p.get_devices()
for d in p.devices: d.use=True
s.cycles.samples=spp; s.cycles.use_denoising=True; s.render.resolution_x=w; s.render.resolution_y=w*2//3
s.render.filepath=out; s.render.image_settings.file_format="PNG"; bpy.ops.render.render(write_still=True)
