"""blender -b -t 6 --factory-startup -P design/render-studio.py -- <scratch-dir> [samples] [kind]
Transparent subjects only. Finish with node design/compose-studio.cjs <scratch-dir>.
"""
import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector, Euler

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0]).resolve()
out.mkdir(exist_ok=True, parents=True)
samples = int(args[1]) if len(args) > 1 else 32
pi, cos, sin = math.pi, math.cos, math.sin


def studio():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 8
    s.cycles.sample_clamp_indirect = 6
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y = 1920, 720
    s.render.resolution_percentage = 100 if samples > 6 else 50
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.world = bpy.data.worlds.new('Twilight')
    s.world.color = (.09, .13, .24)
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast'
    return s


def material(name, color, metal=0, rough=.28, glow=0, glas=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF').inputs
    shader['Base Color'].default_value = (*color, 1)
    shader['Metallic'].default_value = metal
    shader['Roughness'].default_value = rough
    shader['Transmission Weight'].default_value = glas
    shader['Emission Color'].default_value = (*color, 1)
    shader['Emission Strength'].default_value = glow
    return mat


def aim(obj, target=(0, 0, 0)):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()


def camera(pos, scale):
    bpy.ops.object.camera_add(location=pos)
    cam = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = scale
    aim(cam)
    bpy.context.scene.camera = cam


def strip(position, color, power, width, height, target=(0, 0, 0)):
    bpy.ops.object.light_add(type='AREA', location=position)
    light = bpy.context.object
    light.data.shape = 'RECTANGLE'
    light.data.size, light.data.size_y = width, height
    light.data.color, light.data.energy = color, power
    aim(light, target)


def finish(obj, mat, bevel=0):
    obj.data.materials.append(mat)
    if bevel:
        edge = obj.modifiers.new('Chamfer', 'BEVEL')
        edge.width, edge.segments, edge.harden_normals = bevel, 3, True
        obj.modifiers.new('Flat highlights', 'WEIGHTED_NORMAL')
    return obj


def plate(z, width, depth, thickness, cut, mat, bevel=.025, x=0, y=0):
    w, d, r = width / 2, depth / 2, cut
    loop = [(w-r, d), (-w+r, d), (-w, d-r), (-w, -d+r),
            (-w+r, -d), (w-r, -d), (w, -d+r), (w, d-r)]
    points = [(x+a, y+b, z+c) for c in (-thickness/2, thickness/2) for a, b in loop]
    faces = [tuple(reversed(range(8))), tuple(range(8, 16))]
    faces.extend((i, (i+1)%8, (i+1)%8+8, i+8) for i in range(8))
    mesh = bpy.data.meshes.new('Cut plate')
    mesh.from_pydata(points, [], faces)
    obj = bpy.data.objects.new(mat.name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, mat, bevel)


def assembly():
    camera((6.5, -12, 5.5), 12.9)
    strip((-4, -4, 7), (.94, .98, 1), 1050, 5, 2)
    strip((3, 4, 4), (.48, .76, 1), 1350, 5, 1)
    strip((5, -2, 1), (.55, .73, 1), 400, 1.2, 4)
    strip((-3, 3, .5), (.22, .54, 1), 320, 4, 1)
    strip((0, 0, -.55), (.015, .46, 1), 65, 2, 2, (0, 0, -1))
    strip((0, 0, .52), (.02, .45, 1), 50, 2, 2, (0, 0, 1))
    silver = material('Frost', (.71, .81, .91), .76, .23)
    edge = material('Polished trim', (.61, .74, .86), .92, .14)
    blue = material('Blued steel', (.065, .12, .2), .82, .23)
    dark = material('Graphite', (.018, .033, .061), .72, .3)
    led = material('Cyan', (.012, .56, 1), .18, .14, 3.5)
    azure = material('Sapphire', (.005, .23, .62), .56, .21, .5, .28)
    # Separated lid, optical cell and heat sink. The recesses are layered inlays.
    plate(-1.23, 3.9, 3, .24, .27, blue, .05)
    plate(-1.094, 3.82, 2.92, .045, .24, edge, .013)
    plate(-1.045, 3.72, 2.82, .065, .23, dark)
    plate(-.991, 2.68, 1.96, .08, .23, blue)
    plate(-.936, 2.43, 1.74, .05, .21, led)
    plate(-.907, 2.34, 1.65, .04, .205, azure)
    for i in range(15):
        plate(-1.235, .063, .036, .118, .009, dark, .006, -1.28+i*.092, -1.50)
    plate(-1.225, .66, .03, .048, .01, led, .007, .88, -1.5)
    for z, w, h, m in [(-.30, 2.59, .1, blue), (-.23, 2.5, .04, silver),
                       (-.17, 2.42, .08, led), (0, 2.4, .26, azure),
                       (.17, 2.42, .08, led), (.23, 2.5, .04, silver),
                       (.31, 2.59, .12, blue), (.383, 2.4, .04, led), (.408, 2.22, .035, azure)]:
        plate(z, w, w*.73, h, .23, m, min(h*.34, .03))
    plate(1.035, 3.66, 2.76, .18, .22, dark, .045)
    plate(1.136, 3.79, 2.89, .09, .235, edge)
    plate(1.236, 3.78, 2.88, .15, .236, silver, .04)
    plate(1.315, 2.35, 1.67, .035, .19, blue, .012)
    plate(1.338, 2.24, 1.56, .03, .16, dark, .012)
    for dx in (-1, 1):
        for dy in (-1, 1):
            x, y = dx*1.493, dy*1.05
            for z in (1.32, -1.009):
                for r, off, mat in [(.131, 0, dark), (.098, .014, edge), (.057, .026, dark)]:
                    bpy.ops.mesh.primitive_cylinder_add(vertices=6 if r < .06 else 48,
                        radius=r, depth=.024, location=(x, y, z+off))
                    finish(bpy.context.object, mat, .006)
            for z, w, h, mat in [(1.371, .89, .63, edge),
                                  (1.4, .84, .58, azure if (dx,dy)==(1,-1) else blue)]:
                plate(z, w, h, .04, .071, mat, .013, dx*.481, dy*.354)
        for i in range(14):
            plate(1.314, .077, .31, .015, .026, dark, .005, (i-6.5)*.153, 1.095*dx)
        plate(1.315, .073, 1.30, .017, .013, blue, .006, dx*1.5)
        plate(1.326, .037, .53, .02, .01, led, .004, dx*1.5, -.18*dx)
    for i in range(3):
        plate(1.222, .04, .03, .076, .01, azure, .006, .95+i*.09, -1.44)


def orbit():
    camera((0, -14, 0), 12.5)
    strip((-4, -3, 5), (.77, .88, 1), 1000, 4, 2)
    strip((3, 2, 4), (.55, .43, 1), 1120, 4, 1.2)
    strip((-3, .5, -2), (.16, .63, 1), 600, 3, 1)
    strip((5, -1, -1), (1, .41, .66), 420, .7, 3)
    ice = material('Iolite', (.23, .24, .72), .42, .135, 0, .52)
    cloud = material('Pearl', (.5, .69, .96), .54, .19, 0, .29)
    dusk = material('Dusk', (.09, .045, .31), .46, .14, .07, .44)
    frost = material('Satellite', (.74, .82, 1), .52, .11, .25)
    hot = material('Beacon', (.42, .75, 1), .1, .11, 4)
    wire = material('Orbital plane', (.56, .6, 1), .8, .18, .45)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1.77)
    gem = bpy.context.object
    gem.scale = (.93, .93, 1.12)
    gem.rotation_euler = (.14, .39, .23)
    finish(gem, ice, .014)
    gem.data.materials.append(cloud)
    gem.data.materials.append(dusk)
    for face in gem.data.polygons:
        face.material_index = [0, 1, 0, 2, 0, 1, 2][face.index % 7]
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.78)
    finish(bpy.context.object, material('Nucleus', (.24, .51, 1), .42, .19, 1.25), .018)
    for k, (r, tilt, spin) in enumerate([(4.53, .218, .268), (3.81, -.24, -.353)]):
        rot = Euler((tilt, spin, 0)).to_matrix()
        bpy.ops.mesh.primitive_torus_add(major_segments=256, minor_segments=10,
            major_radius=r, minor_radius=.017 if not k else .013, rotation=(tilt, spin, 0))
        finish(bpy.context.object, wire)
        for i, angle in enumerate(([.36, 2.87, 5.71] if not k else [1.03, 3.78, 5.91])):
            point = rot @ Vector((cos(angle)*r, sin(angle)*r, 0))
            bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24,
                radius=[.118, .084, .16][i], location=point)
            finish(bpy.context.object, hot if i == k else frost)
            bpy.ops.object.shade_smooth()


for name, build in [('mechanism', assembly), ('orbit', orbit)]:
    if len(args) > 2 and args[2] != name:
        continue
    scene = studio()
    build()
    scene.render.filepath = str(out / (name+'.png'))
    bpy.ops.render.render(write_still=True)
