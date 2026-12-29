# Realistic room example

Published at `/realistic/`. `build.py` makes the room in Blender (`pip install bpy==5.3.1`, Python 3.13),
`bake.py` bakes its light into textures, `denoise.py` cleans them, `render.py` makes an offline still.
Copy `out/room.glb` and `view/assets/*.hdr` into `site/realistic/assets/`.

Models, textures and sky are from Poly Haven (CC0): modern_arm_chair_01, ceramic_vase_01/02/04, rough_linen,
white_oak_veneer, natural_walnut_veneer, laminate_floor_02, poly_wool_herringbone, white_plaster_02, garden_nook.
They go in `models/`, `tex/` and `sky.hdr` beside the scripts. Everything else is original.
