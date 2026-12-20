"""Build and render the TEAM S cinematic concept video in Blender.

Run:
  blender -b -noaudio -P video/build_scene.py -- --stills
  blender -b -noaudio -P video/build_scene.py -- --animation
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
FPS = 24
DURATION = 90
FRAMES = FPS * DURATION

COLORS = {
    "D01": (0.02, 0.55, 0.86, 1.0),
    "D02": (0.95, 0.55, 0.04, 1.0),
    "D03": (0.55, 0.22, 0.86, 1.0),
    "FAIL": (0.82, 0.08, 0.10, 1.0),
}


def argv_after_dash() -> list[str]:
    if "--" in sys.argv:
        return sys.argv[sys.argv.index("--") + 1 :]
    return []


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, roughness=0.45, metallic=0.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = emission
    return mat


def look_at(obj, target) -> None:
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def hash2(ix: int, iy: int) -> float:
    n = (ix * 374761393 + iy * 668265263) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return (n & 0xFFFFFF) / 16777215.0


def value_noise(x: float, y: float) -> float:
    x0, y0 = math.floor(x), math.floor(y)
    fx, fy = x - x0, y - y0
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    v00 = hash2(int(x0), int(y0))
    v10 = hash2(int(x0) + 1, int(y0))
    v01 = hash2(int(x0), int(y0) + 1)
    v11 = hash2(int(x0) + 1, int(y0) + 1)
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy


def fbm(x: float, y: float, octaves: int = 5) -> float:
    total = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        total += amp * value_noise(x * freq, y * freq)
        norm += amp
        amp *= 0.5
        freq *= 2.03
    return total / norm


def height(x: float, y: float) -> float:
    warp_x = x + (fbm(x * 0.16, y * 0.16) - 0.5) * 2.8
    warp_y = y + (fbm(x * 0.16 + 8.0, y * 0.16) - 0.5) * 2.8
    ridge = 1.0 - abs(fbm(warp_x * 0.20, warp_y * 0.20, 4) * 2.0 - 1.0)
    ridge = ridge * ridge
    broad = fbm(warp_x * 0.08, warp_y * 0.08, 4)
    detail = fbm(x * 0.62, y * 0.62, 3)
    peak = math.exp(-((x - 3.4) ** 2 + (y - 2.6) ** 2) / 16.0) * 3.1
    peak2 = math.exp(-((x + 5.6) ** 2 + (y + 1.4) ** 2) / 13.0) * 2.4
    valley = -math.exp(-((x + 0.4) ** 2 + (y + 4.6) ** 2) / 8.0) * 0.85
    edge = max(0.0, (abs(x) - 9.2) / 2.6) + max(0.0, (abs(y) - 9.2) / 2.6)
    return broad * 2.6 + ridge * 3.2 + detail * 0.42 + peak + peak2 + valley - edge * 1.1


def slope_at(x: float, y: float) -> float:
    dx = height(x + 0.28, y) - height(x - 0.28, y)
    dy = height(x, y + 0.28) - height(x, y - 0.28)
    return math.sqrt(dx * dx + dy * dy)


def terrain_material(name: str):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.86
    coord = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.2
    noise.inputs["Detail"].default_value = 10.0
    noise.inputs["Roughness"].default_value = 0.58
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.10, 0.24, 0.09, 1)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = (0.38, 0.32, 0.24, 1)
    mid = ramp.color_ramp.elements.new(0.48)
    mid.color = (0.20, 0.36, 0.14, 1)
    links.new(coord.outputs["Object"], noise.inputs["Vector"])
    links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    return mat


def build_terrain(name: str, origin=(0.0, 0.0, 0.0), size=24.0, cuts=128):
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=cuts, y_subdivisions=cuts, size=size, location=origin)
    terrain = bpy.context.object
    terrain.name = name
    mesh = terrain.data
    for vert in mesh.vertices:
        vert.co.z = height(vert.co.x, vert.co.y)
    mesh.update()
    terrain.data.materials.append(terrain_material(name + "-mat"))
    bpy.ops.object.shade_smooth()
    return terrain


def add_mesh(kind: str, **kwargs):
    getattr(bpy.ops.mesh, kind)(**kwargs)
    return bpy.context.object


def build_base(name: str, origin=(0.0, 0.0, 0.0), size=25.4):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(origin[0], origin[1], origin[2] - 1.55))
    base = bpy.context.object
    base.name = name
    base.scale = (size, size, 1.7)
    base.data.materials.append(material(name + "-mat", (0.12, 0.10, 0.08, 1), roughness=0.74))
    return base


def scatter_pines(prefix: str, origin=(0.0, 0.0, 0.0), count=90, span=9.0):
    trunk_mat = material(prefix + "-trunk", (0.20, 0.12, 0.07, 1), roughness=0.82)
    leaf_mat = material(prefix + "-leaf", (0.06, 0.20, 0.08, 1), roughness=0.74)
    made = []
    placed = 0
    seed = 11
    while placed < count and seed < count * 14:
        seed += 1
        x = (hash2(seed, 3) * 2 - 1) * span
        y = (hash2(seed, 9) * 2 - 1) * span
        if slope_at(x, y) > 0.95:
            continue
        z = height(x, y)
        if z < 0.2 or z > 3.6:
            continue
        scale = 1.05 + hash2(seed, 21) * 0.7
        bpy.ops.mesh.primitive_cylinder_add(radius=0.045 * scale, depth=0.42 * scale, location=(origin[0] + x, origin[1] + y, origin[2] + z + 0.2 * scale))
        trunk = bpy.context.object
        trunk.name = f"{prefix}-trunk-{placed}"
        trunk.data.materials.append(trunk_mat)
        bpy.ops.mesh.primitive_cone_add(radius1=0.32 * scale, radius2=0.02, depth=0.7 * scale, location=(origin[0] + x, origin[1] + y, origin[2] + z + 0.62 * scale))
        crown = bpy.context.object
        crown.name = f"{prefix}-crown-{placed}"
        crown.data.materials.append(leaf_mat)
        made.extend((trunk, crown))
        placed += 1
    rock_mat = material(prefix + "-rock", (0.28, 0.26, 0.23, 1), roughness=0.9)
    for i in range(28):
        x = (hash2(i + 40, 2) * 2 - 1) * span
        y = (hash2(i + 40, 7) * 2 - 1) * span
        z = height(x, y)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.18 + hash2(i, 4) * 0.22, location=(origin[0] + x, origin[1] + y, origin[2] + z + 0.05))
        rock = bpy.context.object
        rock.name = f"{prefix}-rock-{i}"
        rock.scale = (1.3, 1.0, 0.55)
        rock.data.materials.append(rock_mat)
        made.append(rock)
    return made


def build_drone(callsign: str, color):
    root = bpy.data.objects.new(callsign, None)
    bpy.context.collection.objects.link(root)
    body_mat = material(callsign + "-body", color, roughness=0.26, metallic=0.28, emission=0.04)
    dark = material(callsign + "-dark", (0.035, 0.04, 0.045, 1), roughness=0.36, metallic=0.6)
    metal = material(callsign + "-metal", (0.78, 0.80, 0.82, 1), roughness=0.2, metallic=0.88)
    glass = material(callsign + "-glass", (0.04, 0.06, 0.08, 1), roughness=0.05, metallic=0.2)
    prop_mat = material(callsign + "-prop", (0.88, 0.90, 0.92, 1), roughness=0.28)

    body = add_mesh("primitive_cube_add", size=1, location=(0, 0, 0.02))
    body.scale = (0.64, 0.42, 0.17)
    body.data.materials.append(body_mat)
    bevel = body.modifiers.new("bevel", "BEVEL")
    bevel.width = 0.045
    bevel.segments = 3
    body.parent = root

    nose = add_mesh("primitive_uv_sphere_add", radius=0.16, location=(0.40, 0, 0.03))
    nose.scale = (1.15, 0.86, 0.74)
    nose.data.materials.append(body_mat)
    nose.parent = root

    canopy = add_mesh("primitive_uv_sphere_add", radius=0.13, location=(0.02, 0, 0.13))
    canopy.scale = (1.35, 0.92, 0.55)
    canopy.data.materials.append(glass)
    canopy.parent = root

    belly = add_mesh("primitive_cube_add", size=1, location=(0.02, 0, -0.13))
    belly.scale = (0.28, 0.22, 0.07)
    belly.data.materials.append(dark)
    belly.parent = root

    gimbal = add_mesh("primitive_uv_sphere_add", radius=0.085, location=(0.17, 0, -0.25))
    gimbal.data.materials.append(glass)
    gimbal.parent = root
    lens = add_mesh("primitive_cylinder_add", radius=0.038, depth=0.045, location=(0.17, 0, -0.32))
    lens.data.materials.append(metal)
    lens.parent = root

    for side in (-1, 1):
        leg = add_mesh("primitive_cube_add", size=1, location=(0.0, side * 0.24, -0.23))
        leg.scale = (0.36, 0.028, 0.022)
        leg.data.materials.append(dark)
        leg.parent = root
        foot = add_mesh("primitive_cube_add", size=1, location=(0.0, side * 0.24, -0.32))
        foot.scale = (0.44, 0.032, 0.02)
        foot.data.materials.append(dark)
        foot.parent = root

    props = []
    for sx, sy in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        arm = add_mesh("primitive_cube_add", size=1, location=(sx * 0.42, sy * 0.42, 0.03))
        arm.scale = (0.54, 0.058, 0.042)
        arm.rotation_euler[2] = math.atan2(sy, sx)
        arm.data.materials.append(dark)
        arm.parent = root
        motor = add_mesh("primitive_cylinder_add", radius=0.08, depth=0.12, location=(sx * 0.76, sy * 0.76, 0.10))
        motor.data.materials.append(metal)
        motor.parent = root
        hub = bpy.data.objects.new(f"{callsign}-prop-{sx}-{sy}", None)
        bpy.context.collection.objects.link(hub)
        hub.location = (sx * 0.76, sy * 0.76, 0.18)
        hub.parent = root
        for angle in (0.0, math.pi / 2):
            blade = add_mesh("primitive_cube_add", size=1, location=(0, 0, 0))
            blade.scale = (0.34, 0.042, 0.01)
            blade.rotation_euler[2] = angle
            blade.data.materials.append(prop_mat)
            blade.parent = hub
        props.append(hub.name)
        lamp = add_mesh("primitive_uv_sphere_add", radius=0.042, location=(sx * 0.76, sy * 0.54, 0.0))
        lamp.data.materials.append(material(f"{callsign}-lamp-{sx}-{sy}", color, emission=3.2))
        lamp.parent = root

    root["props"] = props
    root.scale = (2.35, 2.35, 2.35)
    return root


def drape(name: str, x0: float, x1: float, y0: float, y1: float, color, origin=(0.0, 0.0, 0.0), lift=0.18):
    cuts_x = 48
    cuts_y = 56
    verts = []
    faces = []
    for iy in range(cuts_y + 1):
        y = y0 + (y1 - y0) * iy / cuts_y
        for ix in range(cuts_x + 1):
            x = x0 + (x1 - x0) * ix / cuts_x
            verts.append((origin[0] + x, origin[1] + y, origin[2] + height(x, y) + lift))
    for iy in range(cuts_y):
        for ix in range(cuts_x):
            a = iy * (cuts_x + 1) + ix
            faces.append((a, a + 1, a + cuts_x + 2, a + cuts_x + 1))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name + "-mat")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.7
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 9.0
    noise.inputs["Detail"].default_value = 6.0
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["Factor"].default_value = 0.28
    mix.inputs["A"].default_value = (color[0] * 0.78, color[1] * 0.78, color[2] * 0.78, 1)
    mix.inputs["B"].default_value = (0.16, 0.28, 0.12, 1)
    links.new(noise.outputs["Fac"], mix.inputs["Factor"])
    links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth()
    return obj


def border_mesh(name: str, x: float, color, origin=(0.0, 0.0, 0.0)):
    cuts = 40
    verts = []
    faces = []
    half = 0.11
    for i in range(cuts + 1):
        y = -9.0 + 18.0 * i / cuts
        z = height(x, y) + 0.16
        verts.append((origin[0] + x - half, origin[1] + y, origin[2] + z))
        verts.append((origin[0] + x + half, origin[1] + y, origin[2] + z))
    for i in range(cuts):
        a = i * 2
        faces.append((a, a + 1, a + 3, a + 2))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material(name + "-mat", color, roughness=0.4, emission=0.35))
    return obj


def key_loc(obj, frame: int, loc, target=None) -> None:
    obj.location = loc
    obj.keyframe_insert("location", frame=frame)
    if target is not None:
        look_at(obj, target)
        obj.keyframe_insert("rotation_euler", frame=frame)


def key_lens(camera, frame: int, lens: float) -> None:
    camera.data.lens = lens
    camera.data.keyframe_insert("lens", frame=frame)


def setup_world(scene) -> None:
    world = bpy.data.worlds.new("day")
    scene.world = world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputWorld")
    bg = nodes.new("ShaderNodeBackground")
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "NISHITA"
    sky.sun_elevation = math.radians(32)
    sky.sun_rotation = math.radians(125)
    sky.altitude = 400
    sky.air_density = 1.1
    sky.dust_density = 1.2
    bg.inputs["Strength"].default_value = 0.42
    links.new(sky.outputs["Color"], bg.inputs["Color"])
    links.new(bg.outputs["Background"], output.inputs["Surface"])

    bpy.ops.object.light_add(type="SUN", location=(8, -7, 16))
    sun = bpy.context.object
    sun.data.energy = 4.6
    sun.data.angle = math.radians(3.2)
    sun.rotation_euler = (math.radians(46), math.radians(10), math.radians(28))

    bpy.ops.object.light_add(type="AREA", location=(-9, -8, 7))
    fill = bpy.context.object
    fill.data.energy = 180
    fill.data.size = 12
    fill.rotation_euler = (math.radians(58), 0, math.radians(-28))


def setup_render(scene, animation: bool) -> None:
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.eevee.taa_render_samples = 6
    scene.eevee.use_shadows = True
    scene.eevee.use_gtao = True
    scene.eevee.gtao_distance = 1.4
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.fps = FPS
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(OUT / "frames" / "frame_")
    scene.render.use_persistent_data = True
    scene.frame_start = 1
    scene.frame_end = FRAMES if animation else 1
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.35


def descendants(obj):
    found = []
    stack = list(obj.children)
    while stack:
        child = stack.pop()
        found.append(child)
        stack.extend(child.children)
    return found


def set_visible(obj, frame, visible):
    obj.hide_render = not visible
    obj.keyframe_insert("hide_render", frame=frame)
    for child in descendants(obj):
        child.hide_render = not visible
        child.keyframe_insert("hide_render", frame=frame)


def build(animation: bool) -> None:
    clear_scene()
    scene = bpy.context.scene
    setup_world(scene)
    setup_render(scene, animation)

    terrain = build_terrain("terrain")
    base = build_base("base")
    trees = scatter_pines("pine")

    borders = [
        border_mesh("border-d01", -6.0, COLORS["D01"]),
        border_mesh("border-a", -3.0, (0.96, 0.96, 0.93, 1)),
        border_mesh("border-b", 3.0, (0.96, 0.96, 0.93, 1)),
        border_mesh("border-d03", 6.0, COLORS["D03"]),
    ]
    # colored edge markers so each assigned zone reads before it is filled
    zone_marks = [
        border_mesh("mark-d01", -8.7, COLORS["D01"]),
        border_mesh("mark-d02", 0.0, COLORS["D02"]),
        border_mesh("mark-d03", 8.7, COLORS["D03"]),
    ]

    spans = {"D01": (-8.85, -3.15), "D02": (-2.85, 2.85), "D03": (3.15, 8.85)}
    strips = {"D01": [], "D02": [], "D03": []}
    for name, (x0, x1) in spans.items():
        for i in range(6):
            y0 = -8.7 + i * 2.9
            strips[name].append(drape(f"strip-{name}-{i}", x0, x1, y0, y0 + 2.9, COLORS[name]))

    red_strips = []
    amber_strips = []
    for i in range(3, 6):
        y0 = -8.7 + i * 2.9
        red_strips.append(drape(f"red-{i}", -8.85, -3.15, y0, y0 + 2.9, COLORS["FAIL"], lift=0.24))
        amber_strips.append(drape(f"amber-{i}", -8.85, -3.15, y0, y0 + 2.9, COLORS["D02"], lift=0.28))

    drones = {name: build_drone(name, COLORS[name]) for name in ("D01", "D02", "D03")}

    compare_left = build_terrain("compare-left", origin=(-8.0, 0.0, 0.0), size=12.0, cuts=72)
    compare_right = build_terrain("compare-right", origin=(8.0, 0.0, 0.0), size=12.0, cuts=72)
    compare_left_base = build_base("compare-left-base", origin=(-8.0, 0.0, 0.0), size=12.6)
    compare_right_base = build_base("compare-right-base", origin=(8.0, 0.0, 0.0), size=12.6)
    left_done = drape("cmp-left-done", -4.4, 0.2, -4.4, 4.4, COLORS["D01"], origin=(-8.0, 0.0, 0.0))
    left_gap = drape("cmp-left-gap", 0.3, 4.4, -4.4, 4.4, COLORS["FAIL"], origin=(-8.0, 0.0, 0.0), lift=0.24)
    right_done = drape("cmp-right-done", -4.4, 4.4, -4.4, 4.4, COLORS["D02"], origin=(8.0, 0.0, 0.0))
    cmp_left_drone = build_drone("CMP-L", COLORS["FAIL"])
    cmp_right_drone = build_drone("CMP-R", COLORS["D02"])
    cmp_left_drone.location = (-6.4, 1.6, height(1.6, 1.6) + 0.7)
    cmp_right_drone.location = (9.6, -1.4, height(1.6, -1.4) + 2.0)

    path_objs = []
    path_pts = [(-1.4, -2.6), (-2.4, -2.0), (-3.4, -1.4), (-4.4, -0.8), (-5.3, -0.1), (-6.0, 0.7)]
    for i, (x, y) in enumerate(path_pts):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.28, location=(x, y, height(x, y) + 1.55))
        marker = bpy.context.object
        marker.name = f"path-{i}"
        marker.data.materials.append(material(f"path-{i}-mat", COLORS["D02"], emission=2.4))
        path_objs.append(marker)
        if i:
            px, py = path_pts[i - 1]
            mx, my = (px + x) / 2, (py + y) / 2
            length = math.dist((px, py), (x, y))
            bpy.ops.mesh.primitive_cylinder_add(radius=0.07, depth=length, location=(mx, my, (height(px, py) + height(x, y)) / 2 + 1.55))
            link = bpy.context.object
            link.name = f"path-link-{i}"
            direction = Vector((x - px, y - py, height(x, y) - height(px, py)))
            link.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
            link.data.materials.append(material(f"path-link-{i}-mat", COLORS["D02"], emission=1.6))
            path_objs.append(link)

    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 45
    camera = bpy.data.objects.new("cam", cam_data)
    bpy.context.collection.objects.link(camera)
    scene.camera = camera

    hidden = [
        *borders,
        *zone_marks,
        *[s for group in strips.values() for s in group],
        *red_strips,
        *amber_strips,
        drones["D01"],
        drones["D03"],
        *path_objs,
        compare_left,
        compare_right,
        compare_left_base,
        compare_right_base,
        left_done,
        left_gap,
        right_done,
        cmp_left_drone,
        cmp_right_drone,
    ]
    for obj in hidden:
        set_visible(obj, 1, False)
    set_visible(drones["D02"], 1, True)
    set_visible(terrain, 1, True)
    set_visible(base, 1, True)
    for tree in trees:
        set_visible(tree, 1, True)

    # Scene 1, frames 1-192. Close, drone fully visible, mountains behind.
    drone_z = height(-0.8, -1.6) + 1.7
    key_loc(drones["D02"], 1, (-0.8, -1.6, drone_z))
    key_loc(drones["D02"], 192, (-0.45, -1.25, drone_z + 0.06))
    key_lens(camera, 1, 42)
    key_loc(camera, 1, (4.2, -8.0, drone_z + 1.25), (-0.8, -1.6, drone_z - 0.02))
    key_loc(camera, 192, (3.2, -7.2, drone_z + 1.05), (-0.5, -1.3, drone_z))

    # Scene 2, frames 193-432. One drone, then three. Whole diorama in frame.
    set_visible(drones["D02"], 200, False)
    set_visible(drones["D01"], 200, True)
    key_lens(camera, 210, 32)
    key_loc(camera, 210, (0.0, -20.8, 12.8), (0.0, 0.2, 1.7))
    key_loc(drones["D01"], 200, (-6.4, -5.6, height(-6.4, -5.6) + 2.15))
    key_loc(drones["D01"], 320, (5.8, 4.8, height(5.8, 4.8) + 2.2))
    set_visible(drones["D01"], 328, True)
    set_visible(drones["D02"], 328, True)
    set_visible(drones["D03"], 328, True)
    key_loc(drones["D01"], 340, (-6.2, -3.4, height(-6.2, -3.4) + 2.15))
    key_loc(drones["D02"], 340, (0.0, -4.2, height(0.0, -4.2) + 2.15))
    key_loc(drones["D03"], 340, (6.0, -3.6, height(6.0, -3.6) + 2.15))
    key_loc(drones["D01"], 432, (-6.0, 3.6, height(-6.0, 3.6) + 2.15))
    key_loc(drones["D02"], 432, (0.1, 3.8, height(0.1, 3.8) + 2.15))
    key_loc(drones["D03"], 432, (6.1, 3.4, height(6.1, 3.4) + 2.15))
    key_loc(camera, 432, (0.4, -21.4, 12.8), (0.0, 0.6, 1.7))

    # Scene 3, frames 433-840. Zones marked, scanned ground fills in.
    for border in borders + zone_marks:
        set_visible(border, 433, True)
    key_lens(camera, 450, 30)
    key_loc(camera, 450, (0.0, -22.4, 15.0), (0.0, 0.2, 1.6))
    paths = {
        "D01": [(-7.2, -7.0), (-7.0, -1.6), (-6.8, 3.4)],
        "D02": [(-1.7, -7.0), (-1.5, 6.6), (1.6, 6.4), (1.5, -6.8)],
        "D03": [(4.2, -7.0), (4.3, 6.6), (7.2, 6.2), (7.1, -6.6)],
    }
    for name, points in paths.items():
        for index, (x, y) in enumerate(points):
            frame = 433 + int(390 * index / max(1, len(points) - 1))
            key_loc(drones[name], frame, (x, y, height(x, y) + 2.05))
    for i in range(3):
        set_visible(strips["D01"][i], 500 + i * 90, True)
    for name in ("D02", "D03"):
        for i, strip in enumerate(strips[name]):
            set_visible(strip, 480 + i * 55, True)
    key_loc(camera, 840, (-0.3, -21.6, 14.2), (0.0, 0.4, 1.6))

    # Scene 4, frames 841-1080. Close on the failed drone, then the red unfinished zone.
    fail_at = 860
    key_loc(drones["D01"], fail_at, (-6.2, -1.8, height(-6.2, -1.8) + 2.2))
    key_lens(camera, 872, 38)
    key_loc(camera, 872, (-6.2, -7.4, height(-6.2, -1.8) + 5.6), (-6.2, -1.8, height(-6.2, -1.8) + 1.6))
    key_loc(camera, 930, (-6.0, -6.8, height(-6.2, -1.8) + 5.0), (-6.2, -1.8, height(-6.2, -1.8) + 1.45))
    for strip in red_strips:
        set_visible(strip, 980, True)
    key_lens(camera, 1000, 30)
    key_loc(camera, 1000, (-1.4, -21.6, 13.6), (-2.4, 1.0, 1.6))
    key_loc(camera, 1080, (-1.2, -20.8, 13.0), (-2.2, 0.9, 1.6))
    key_loc(drones["D02"], 980, (0.2, -1.4, height(0.2, -1.4) + 2.05))
    key_loc(drones["D03"], 980, (6.2, -0.8, height(6.2, -0.8) + 2.05))

    # Scene 5, frames 1081-1440. Healthy drones and the unfinished zone together.
    key_lens(camera, 1120, 32)
    key_loc(camera, 1120, (-1.0, -21.0, 13.2), (-2.0, 0.6, 1.55))
    key_loc(drones["D02"], 1120, (-1.2, -3.2, height(-1.2, -3.2) + 2.1))
    key_loc(drones["D03"], 1120, (4.8, -2.8, height(4.8, -2.8) + 2.1))
    key_loc(camera, 1440, (-0.8, -20.2, 12.6), (-1.8, 0.6, 1.55))

    # Scene 6, frames 1441-1800. Reassignment highlight.
    # Keep the whole unfinished zone, the new route, and D02 in one readable frame.
    key_lens(camera, 1480, 30)
    key_loc(camera, 1480, (-1.8, -20.8, 13.8), (-3.4, 0.1, 2.0))
    key_loc(camera, 1640, (-2.6, -19.4, 13.0), (-4.6, 0.0, 2.1))
    path_marks = [obj for obj in path_objs if obj.name.startswith("path-") and "link" not in obj.name]
    path_links = [obj for obj in path_objs if "link" in obj.name]
    for i, marker in enumerate(path_marks):
        set_visible(marker, 1468 + i * 12, True)
    for i, link in enumerate(path_links):
        set_visible(link, 1474 + i * 12, True)
    key_loc(drones["D02"], 1500, (-1.3, -2.2, height(-1.3, -2.2) + 2.55))
    key_loc(drones["D02"], 1600, (-3.4, -1.4, height(-3.4, -1.4) + 2.6))
    key_loc(drones["D02"], 1700, (-5.0, -0.4, height(-5.0, -0.4) + 2.6))
    key_loc(drones["D02"], 1800, (-6.0, 0.8, height(-6.0, 0.8) + 2.55))
    for i, (red, amber) in enumerate(zip(red_strips, amber_strips)):
        set_visible(red, 1580 + i * 60, False)
        set_visible(amber, 1580 + i * 60, True)
    key_loc(camera, 1800, (-3.0, -18.6, 12.6), (-5.2, 0.3, 2.1))

    # Scene 7, frames 1801-2040. Both comparison dioramas fully in frame.
    hide_now = [
        terrain,
        base,
        *trees,
        *drones.values(),
        *borders,
        *zone_marks,
        *[s for g in strips.values() for s in g],
        *red_strips,
        *amber_strips,
        *path_objs,
    ]
    for obj in hide_now:
        set_visible(obj, 1801, False)
    for obj in (compare_left, compare_right, compare_left_base, compare_right_base, left_done, left_gap, right_done, cmp_left_drone, cmp_right_drone):
        set_visible(obj, 1801, True)
    key_lens(camera, 1820, 26)
    key_loc(camera, 1820, (0.0, -30.5, 14.2), (0.0, 0.1, 0.6))
    key_loc(camera, 2040, (0.0, -29.2, 13.4), (0.0, 0.2, 0.7))

    # Scene 8, frames 2041-2160. Finished search from an aerial three-quarter view.
    for obj in (compare_left, compare_right, compare_left_base, compare_right_base, left_done, left_gap, right_done, cmp_left_drone, cmp_right_drone):
        set_visible(obj, 2041, False)
    set_visible(terrain, 2041, True)
    set_visible(base, 2041, True)
    for tree in trees:
        set_visible(tree, 2041, True)
    for border in borders + zone_marks:
        set_visible(border, 2041, True)
    for name in ("D02", "D03"):
        for strip in strips[name]:
            set_visible(strip, 2041, True)
    for strip in strips["D01"][:3]:
        set_visible(strip, 2041, True)
    for strip in amber_strips:
        set_visible(strip, 2041, True)
    set_visible(drones["D02"], 2041, True)
    set_visible(drones["D03"], 2041, True)
    key_loc(drones["D02"], 2041, (-5.6, 0.6, height(-5.6, 0.6) + 2.15))
    key_loc(drones["D03"], 2041, (6.3, 3.4, height(6.3, 3.4) + 2.05))
    key_lens(camera, 2050, 30)
    key_loc(camera, 2050, (0.0, -23.0, 14.6), (0.0, 0.2, 1.4))
    key_loc(camera, 2160, (1.4, -21.6, 13.4), (0.0, 0.5, 1.45))

    failed = build_drone("D01-fail", COLORS["FAIL"])
    set_visible(failed, 1, False)
    set_visible(failed, fail_at, True)
    set_visible(drones["D01"], fail_at, False)
    key_loc(failed, fail_at, (-6.2, -1.8, height(-6.2, -1.8) + 2.2))
    key_loc(failed, 930, (-6.2, -1.8, height(-6.2, -1.8) + 1.35))
    key_loc(failed, 1800, (-6.2, -1.8, height(-6.2, -1.8) + 1.35))
    set_visible(failed, 1801, False)
    set_visible(failed, 2041, True)
    key_loc(failed, 2041, (-6.2, -1.8, height(-6.2, -1.8) + 1.35))

    for drone in list(drones.values()) + [cmp_right_drone]:
        for prop_name in drone.get("props", []):
            prop = bpy.data.objects.get(prop_name)
            if not prop:
                continue
            prop.rotation_euler = (0, 0, 0)
            prop.keyframe_insert("rotation_euler", frame=1)
            prop.rotation_euler = (0, 0, math.radians(360 * 120))
            prop.keyframe_insert("rotation_euler", frame=FRAMES)
            if prop.animation_data and prop.animation_data.action:
                for fcurve in prop.animation_data.action.fcurves:
                    for point in fcurve.keyframe_points:
                        point.interpolation = "LINEAR"

    for obj in bpy.data.objects:
        action = obj.animation_data.action if obj.animation_data else None
        if not action:
            continue
        for fcurve in action.fcurves:
            if fcurve.data_path == "hide_render":
                for point in fcurve.keyframe_points:
                    point.interpolation = "CONSTANT"

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "frames").mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "teams_intro.blend"))


def render_stills() -> None:
    scene = bpy.context.scene
    stills = {
        "s1": 80,
        "s2a": 260,
        "s2b": 390,
        "s3": 700,
        "s4": 900,
        "s4wide": 1030,
        "s5": 1240,
        "s6": 1680,
        "s6a": 1500,
        "s6b": 1760,
        "s7": 1920,
        "s8": 2100,
    }
    folder = OUT / "stills"
    folder.mkdir(parents=True, exist_ok=True)
    for name, frame in stills.items():
        scene.frame_set(frame)
        scene.render.filepath = str(folder / f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print("STILL", name, frame, flush=True)


def main() -> None:
    args = argv_after_dash()
    animation = "--animation" in args
    build(animation=animation)
    if "--stills" in args or not animation:
        render_stills()
    if animation:
        bpy.ops.render.render(animation=True)


if __name__ == "__main__":
    main()
