"""Builds the Blender models of the shop (#266) and writes them as raw .glb.

    ~/.cache/coffee-models/venv/bin/python -I scripts/models/build.py <out.glb>

Runs Blender as a Python package (bpy, pinned in requirements.txt); nobody
opens Blender. scripts/models/pack.mjs then makes the small file the game
loads. `npm run models` runs both (docs/media.md, "Mẫu Blender").

The measures of the chair come from CHAIR in src/render/scene/shop.ts and
CHAIR_SIZE in src/sim/nav/footprints.ts, those of the head from HEAD_HALF,
HEAD_R and HEAD_MID in src/render/actors/rig.ts: the only places that have them.

Every vertex carries a colour: red is the part number / 32 (the game paints
the part from palette.ts), green the baked shade, 1 in the open.

Code here uses the axes of the game (x right, y up, z to the front, metres);
to_blender() turns them when a mesh is made, and the exporter turns them back.
"""

import math
import re
import sys
from pathlib import Path

import bpy  # First: it brings bmesh and mathutils.

import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]

# Part numbers; the same as PART in src/render/scene/models.ts.
SEAT, LEGS, CUSHION, HAIR = 1, 2, 3, 4
BODY, TRIM, STEEL, DARK, KNOB, HANDLE, CUP, COFFEE, FOOT, HOPPER, NEEDLE, STAR = 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16
PARTS = 32

AO_RAYS = 72
AO_DISTANCE = 0.35
AO_DISTANCE_MACHINE = 0.25


def measures():
    """CHAIR and CHAIR_SIZE, read from the game's source. Stops when one is missing."""
    shop = (ROOT / "src/render/scene/shop.ts").read_text(encoding="utf-8")
    block = re.search(r"export const CHAIR = \{(.*?)\} as const;", shop, re.S)
    if not block:
        sys.exit("build.py: no CHAIR in src/render/scene/shop.ts")
    out = {k: float(v) for k, v in re.findall(r"^\s*(\w+): (-?[\d.]+),", block.group(1), re.M)}
    size = re.search(r"export const CHAIR_SIZE = ([\d.]+);", (ROOT / "src/sim/nav/footprints.ts").read_text(encoding="utf-8"))
    if not size:
        sys.exit("build.py: no CHAIR_SIZE in src/sim/nav/footprints.ts")
    out["size"] = float(size.group(1))
    for key in ("seatBottom", "seatTop", "cushion", "backFront"):
        if key not in out:
            sys.exit(f"build.py: CHAIR has no {key}")
    return out


def head_measures():
    """The rounded box of the head in rig.ts: half size without the round, radius, height of its middle over the head bone."""
    rig = (ROOT / "src/render/actors/rig.ts").read_text(encoding="utf-8")
    half = re.search(r"const HEAD_HALF: Vec3 = \[([\d., ]+)\];", rig)
    radius = re.search(r"const HEAD_R = ([\d.]+);", rig)
    middle = re.search(r"const HEAD_MID = ([\d.]+);", rig)
    if not (half and radius and middle):
        sys.exit("build.py: no HEAD_HALF, HEAD_R or HEAD_MID in src/render/actors/rig.ts")
    r = float(radius.group(1))
    return [float(v) - r for v in half.group(1).split(",")], r, float(middle.group(1))


def to_blender(x, y, z):
    return Vector((x, -z, y))


def to_game(v):
    return v.x, v.z, -v.y


def new_object(name, mesh, part, smooth=True):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.attributes.new("part", "INT", "FACE").data.foreach_set("value", [part] * len(mesh.polygons))
    mesh.shade_smooth() if smooth else mesh.shade_flat()
    return obj


def slab(name, part, centre, size, corner, edge, steps, shape=None):
    """Board with round corners (radius `corner`, seen from above) and soft edges. `shape` moves each vertex (game axes)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = to_blender(centre[0] + v.co.x * size[0], centre[1] + v.co.z * size[1], centre[2] - v.co.y * size[2])
    upright = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1e-6]
    bmesh.ops.bevel(bm, geom=upright, offset=corner, segments=steps, profile=0.5, affect="EDGES")
    rims = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-6]
    bmesh.ops.bevel(bm, geom=rims, offset=edge, segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)
    top = max((f for f in bm.faces if f.normal.z > 0.99), key=lambda f: f.calc_area())
    # One more ring inside the top: what `shape` bends down (seat) or up (cushion).
    # Drawn in towards the middle, not inset by so much: an inset wider than the round of the corner turns the faces there over.
    bmesh.ops.inset_region(bm, faces=[top], thickness=0.005, use_even_offset=True)
    middle = top.calc_center_median()
    for v in top.verts:
        v.co = middle + (v.co - middle) * 0.55
    bmesh.ops.poke(bm, faces=[top])
    if shape:
        for v in bm.verts:
            v.co = to_blender(*shape(*to_game(v.co)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return new_object(name, mesh, part)


def rod(name, part, points, sides, caps=False):
    """Round stick through `points` (x, y, z, radius): a Blender curve with a round section, thinner where the radius says so."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_mode = "ROUND"
    curve.bevel_depth = 1.0
    # A round section has 4 + 2 * resolution sides.
    curve.bevel_resolution = (sides - 4) // 2
    curve.use_fill_caps = caps
    line = curve.splines.new("POLY")
    line.points.add(len(points) - 1)
    for p, (x, y, z, r) in zip(line.points, points):
        p.co = (*to_blender(x, y, z), 1)
        p.radius = r
    source = bpy.data.objects.new(name, curve)
    bpy.context.scene.collection.objects.link(source)
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(source)
    for v in mesh.vertices:
        # The end of a leg that leans is not level: cut it flat on the floor.
        v.co.z = max(0.0, v.co.z)
    return new_object(name, mesh, part)


def prism(name, points, sides):
    """The rough stick of the shadow: `sides` flat sides from the first point to the last."""
    bm = bmesh.new()
    rings = []
    for x, y, z, r in (points[0], points[-1]):
        rings.append([bm.verts.new(to_blender(x + r * math.sin(2 * math.pi * i / sides), y, z + r * math.cos(2 * math.pi * i / sides))) for i in range(sides)])
    for i in range(sides):
        j = (i + 1) % sides
        bm.faces.new((rings[0][i], rings[1][i], rings[1][j], rings[0][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return new_object(name, mesh, LEGS, smooth=False)


def block(name, low, high):
    """Plain box between two corners (game axes), for the shadow."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        t = (v.co.x + 0.5, v.co.z + 0.5, 0.5 - v.co.y)
        v.co = to_blender(*(a + (b - a) * k for a, b, k in zip(low, high, t)))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return new_object(name, mesh, SEAT, smooth=False)


def join(name, objects):
    """One mesh of triangles from `objects`, with smooth normals where they were smooth."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces, quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def tree(objects):
    """What the rays of the baked shade can hit."""
    verts, faces = [], []
    for o in objects:
        base = len(verts)
        verts += [v.co.copy() for v in o.data.vertices]
        faces += [[base + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(verts, faces)


def directions(count):
    """`count` directions over the half sphere round +z, even in what they light (cosine); always the same."""
    out = []
    for i in range(count):
        r = math.sqrt((i + 0.5) / count)
        a = i * math.pi * (3 - math.sqrt(5))
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))
    return out


def bake(obj, around, reach=AO_DISTANCE):
    """Writes the colour of every vertex: the part it belongs to and the share of the rays that get away."""
    mesh = obj.data
    hits = tree(around)
    rays = directions(AO_RAYS)
    part_of = [0] * len(mesh.vertices)
    for poly in mesh.polygons:
        for i in poly.vertices:
            part_of[i] = mesh.attributes["part"].data[poly.index].value
    color = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for v in mesh.vertices:
        turn = Vector((0, 0, 1)).rotation_difference(v.normal)
        start = v.co + v.normal * 0.002
        dark = 0.0
        for d in rays:
            _, _, _, distance = hits.ray_cast(start, turn @ d, reach)
            if distance is not None:
                # Something close shades more than something far.
                dark += 1 - distance / reach
        color.data[v.index].color = (part_of[v.index] / PARTS, 1 - dark / AO_RAYS, 0, 1)
    mesh.color_attributes.active_color = color
    mesh.color_attributes.render_color_index = 0


def chair(m):
    """Chair facing +z: a dished seat on four splayed legs, two posts with a bent board and three thin bars between them."""
    top, bottom, half = m["seatTop"], m["seatBottom"], m["size"] / 2

    def dish(x, y, z):
        # Down to 18 mm lower in the middle of the top.
        if y < top - 1e-4:
            return x, y, z
        return x, y - 0.018 * max(0.0, 1 - (max(abs(x), abs(z)) / (half * 0.8)) ** 2), z

    seat = slab("seat", SEAT, (0, (top + bottom) / 2, 0), (m["size"], top - bottom, m["size"]), 0.07, 0.024, 2, dish)

    legs, rough = [], []
    under = bottom + 0.012
    for sx in (-1, 1):
        for sz in (-1, 1):
            line = [
                (sx * 0.150, under, sz * 0.150, 0.024),
                (sx * 0.158, under * 0.66, sz * 0.158, 0.027),
                (sx * 0.172, under * 0.33, sz * 0.172, 0.023),
                (sx * 0.192, 0.0, sz * 0.192, 0.015),
            ]
            legs.append(rod("leg", LEGS, line, 6))
            rough.append(prism("rough leg", [(*p[:3], 0.022) for p in line], 3))

    # The board: 0.40 x 0.20 x 0.035 m, its middle 45 mm behind its ends, all of it behind CHAIR.backFront.
    width, height, thick, bend = 0.40, 0.20, 0.035, 0.045
    back_y = 0.81
    ends = m["backFront"] - 0.004 - thick / 2

    def back_z(x):
        return ends - bend * (1 - (x / (width / 2)) ** 2)

    bm = bmesh.new()
    cols = 6
    r = 0.012
    # Section of the board from the front bottom round to the back bottom, as (y, z) from its middle.
    section = [(-height / 2 + r, thick / 2), (height / 2 - r, thick / 2), (height / 2, 0), (height / 2 - r, -thick / 2), (-height / 2 + r, -thick / 2), (-height / 2, 0)]
    rings = []
    for i in range(cols + 1):
        x = -width / 2 + width * i / cols
        # The last ring is a little smaller: round corners.
        k = 0.86 if i in (0, cols) else 1
        rings.append([bm.verts.new(to_blender(x, back_y + dy * k, back_z(x) + dz)) for dy, dz in section])
    for a, b in zip(rings, rings[1:]):
        for i in range(len(section)):
            j = (i + 1) % len(section)
            bm.faces.new((a[i], b[i], b[j], a[j]))
    bm.faces.new(rings[0])
    bm.faces.new(reversed(rings[-1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("board")
    bm.to_mesh(mesh)
    bm.free()
    board = new_object("board", mesh, SEAT)

    inside = top - 0.02
    posts = []
    for sx in (-1, 1):
        line = [(sx * 0.170, inside, -0.193, 0.020), (sx * 0.183, 0.69, back_z(0.183) + 0.004, 0.019), (sx * 0.194, back_y + height / 2 + 0.03, back_z(0.194) - 0.006, 0.014)]
        posts.append(rod("post", LEGS, line, 6, caps=True))
        rough.append(prism("rough post", [(*p[:3], 0.014) for p in line], 3))
    bars = []
    for x in (-0.095, 0.0, 0.095):
        bars.append(rod("bar", LEGS, [(x * 0.9, inside - 0.02, -0.188, 0.011), (x, back_y - height / 2 + 0.02, back_z(x), 0.011)], 4))

    whole = join("chair", [seat, board, *legs, *posts, *bars])

    # Rough shape for the shadow at high quality, inside the real one so it never shades it.
    in_ = 0.012
    shadow = join(
        "chair_shadow",
        [
            block("rough seat", (-half + in_, bottom + in_, -half + in_), (half - in_, top - 0.024, half - in_)),
            block("rough board", (-width / 2 + in_, back_y - height / 2 + in_, back_z(0) + 0.022), (width / 2 - in_, back_y + height / 2 - in_, ends - 0.01)),
            *rough,
        ],
    )

    high = m["cushion"]
    r = half - 0.035

    def puff(x, y, z):
        # The top is CHAIR.cushion over the seat where people sit; the rim is lower.
        far = min(1.0, max(abs(x), abs(z - 0.012)) / r)
        return (x, y - 0.012 * far**4, z) if y > top + high * 0.6 else (x, y, z)

    low = top - 0.016
    cushion = slab("chair_cushion", CUSHION, (0, (low + top + high) / 2, 0.012), (2 * r, top + high - low, 2 * r), 0.08, 0.02, 2, puff)
    cushion = join("chair_cushion", [cushion])

    bake(whole, [whole])
    bake(cushion, [whole, cushion])
    bake(shadow, [])
    return [whole, cushion, shadow]


# ---------- Hair (local to the head bone) ----------


class Head:
    """The head of rig.ts: a box with round edges, `core` its half size without the round."""

    def __init__(self):
        self.core, self.r, self.mid = head_measures()

    def over(self, azimuth, elevation, gap):
        """Point `gap` metres outside the skin, seen from the middle of the head: azimuth 0 is the face, 90 is +x; degrees."""
        a, e = math.radians(azimuth), math.radians(elevation)
        n = (math.cos(e) * math.sin(a), math.sin(e), math.cos(e) * math.cos(a))
        x, y, z = (c * max(-1.0, min(1.0, 4 * k)) + (self.r + gap) * k for c, k in zip(self.core, n))
        return x, y + self.mid, z

    def beside(self, azimuth, y, gap):
        """Point at height `y` straight under or over the widest ring of the head: hair that hangs."""
        x, _, z = self.over(azimuth, 0, gap)
        return x, y, z

    def depth(self, p):
        """How far `p` is outside the skin (negative inside)."""
        q = (max(0.0, abs(v) - c) for v, c in zip((p[0], p[1] - self.mid, p[2]), self.core))
        return math.sqrt(sum(v * v for v in q)) - self.r


def between(x, points):
    """Value at `x` on the line through `points` (x, value), eased between them."""
    for (x0, a), (x1, b) in zip(points, points[1:]):
        if x <= x1:
            t = max(0.0, (x - x0) / (x1 - x0))
            return a + (b - a) * t * t * (3 - 2 * t)
    return points[-1][1]


def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def cap(head, hairline, gap):
    """Closed shell over the head: `gap` outside the skin over the hair line (azimuth, elevation), under the skin below it."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=5, radius=1)
    for v in bm.verts:
        x, y, z = to_game(v.co.normalized())
        azimuth, elevation = math.degrees(math.atan2(x, z)), math.degrees(math.asin(max(-1.0, min(1.0, y))))
        up = ease((elevation - between(abs(azimuth), hairline)) / 9 + 0.5)
        v.co = to_blender(*head.over(azimuth, elevation, -0.03 + (gap + 0.03) * up))
    mesh = bpy.data.meshes.new("cap")
    bm.to_mesh(mesh)
    bm.free()
    return new_object("cap", mesh, HAIR)


def lock(points):
    """Lock of hair: a round curve through `points` (x, y, z, radius), smooth between them."""
    curve = bpy.data.curves.new("lock", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_mode = "ROUND"
    curve.bevel_depth = 1.0
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    curve.resolution_u = 6
    line = curve.splines.new("BEZIER")
    line.bezier_points.add(len(points) - 1)
    for p, (x, y, z, r) in zip(line.bezier_points, points):
        p.co = to_blender(x, y, z)
        p.radius = r
        p.handle_left_type = p.handle_right_type = "AUTO"
    source = bpy.data.objects.new("lock", curve)
    bpy.context.scene.collection.objects.link(source)
    mesh = bpy.data.meshes.new_from_object(source.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(source)
    return new_object("lock", mesh, HAIR)


def bead(centre, radius):
    """Ball of hair: a curl or a bun."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=radius)
    bmesh.ops.translate(bm, verts=bm.verts, vec=to_blender(*centre))
    mesh = bpy.data.meshes.new("bead")
    bm.to_mesh(mesh)
    bm.free()
    return new_object("bead", mesh, HAIR)


def change(obj, kind, **settings):
    """Applies one Blender modifier."""
    m = obj.modifiers.new(kind.lower(), kind)
    for key, value in settings.items():
        setattr(m, key, value)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=m.name)


def melt(name, head, pieces, voxel, smooth, triangles):
    """One skin over all `pieces`, without what is inside the head, reduced to `triangles`."""
    obj = join(name, pieces)
    change(obj, "REMESH", mode="VOXEL", voxel_size=voxel, adaptivity=0)
    change(obj, "SMOOTH", factor=0.5, iterations=smooth)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Nobody sees these: the budget goes to the outside.
    hidden = [f for f in bm.faces if all(head.depth(to_game(v.co)) < -0.004 for v in f.verts)]
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    count = len(bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    change(obj, "DECIMATE", decimate_type="COLLAPSE", ratio=triangles / count, use_collapse_triangulate=True)
    # The remesh drops the part numbers.
    if "part" in obj.data.attributes:
        obj.data.attributes.remove(obj.data.attributes["part"])
    obj.data.attributes.new("part", "INT", "FACE").data.foreach_set("value", [HAIR] * len(obj.data.polygons))
    obj.data.shade_smooth()
    return obj


# Hair line, as (azimuth from the face, elevation): over the forehead, over the ear or in front of it, and down to the neck.
EARS_FREE = ((0, 40), (35, 37), (60, 25), (75, 21), (104, 19), (122, -30), (140, -46), (180, -48))
EARS_COVERED = ((0, 42), (30, 38), (50, 12), (62, -22), (90, -34), (130, -44), (180, -48))


def hair():
    """The four styles: short, a bob, a bun and curls."""
    head = Head()
    over, beside = head.over, head.beside

    def strand(*points):
        """Lock through (azimuth, elevation, gap, radius)."""
        return lock([(*over(a, e, g), r) for a, e, g, r in points])

    def hang(azimuth, top, y, gap, r, tip, turn=0):
        """Lock from the parting at `top` (azimuth, elevation) over the head and straight down to height `y`."""
        a0, e0 = top
        middle = azimuth + turn * 0.4
        return lock([(*over(a0, e0, 0.0), r * 0.8), (*over(middle, 38, gap), r), (*beside(azimuth + turn * 0.7, 0.17, gap + 0.012), r), (*beside(azimuth + turn, (0.17 + y) / 2, gap + 0.010), r * 0.92), (*beside(azimuth + turn, y, gap - 0.008), tip)])

    # Short: a fringe swept from a parting on the left, tufts that end over the ears and in the neck.
    short = [cap(head, EARS_FREE, 0.020)]
    short += [
        strand((-42, 62, 0.012, 0.030), (-10, 56, 0.026, 0.050), (24, 45, 0.024, 0.044), (52, 33, 0.014, 0.012)),
        strand((-40, 68, 0.010, 0.030), (0, 72, 0.026, 0.052), (45, 56, 0.026, 0.050), (72, 34, 0.014, 0.014)),
        strand((-46, 58, 0.010, 0.026), (-26, 50, 0.020, 0.036), (-4, 43, 0.018, 0.032), (16, 38, 0.012, 0.010)),
        strand((-48, 62, 0.008, 0.026), (-58, 46, 0.018, 0.036), (-66, 32, 0.012, 0.010)),
        strand((-60, 70, 0.008, 0.030), (-84, 50, 0.020, 0.044), (-92, 30, 0.012, 0.014)),
        strand((120, 76, 0.008, 0.034), (96, 52, 0.022, 0.048), (98, 29, 0.012, 0.014)),
    ]
    for azimuth, end, tip in ((-112, -8, 0.014), (-132, -34, 0.016), (-156, -42, 0.018), (180, -40, 0.020), (156, -43, 0.018), (132, -33, 0.016), (112, -7, 0.014)):
        short.append(strand((azimuth * 0.9, 66, 0.004, 0.036), (azimuth, 34, 0.018, 0.050), (azimuth, 2, 0.018, 0.048), (azimuth + 6, end, 0.018, tip)))
    short += [
        strand((150, 82, 0.006, 0.034), (178, 58, 0.022, 0.052), (-170, 26, 0.022, 0.050), (-168, -8, 0.016, 0.020)),
        strand((-150, 80, 0.006, 0.034), (-140, 56, 0.020, 0.048), (-146, 22, 0.022, 0.046), (-144, -10, 0.016, 0.018)),
        strand((110, 80, 0.006, 0.034), (142, 56, 0.020, 0.048), (144, 22, 0.022, 0.046), (142, -10, 0.016, 0.018)),
        strand((60, 82, 0.010, 0.030), (20, 80, 0.026, 0.044), (-30, 78, 0.022, 0.040), (-70, 68, 0.010, 0.016)),
    ]

    # Bob: parted on the right, straight to the chin, over the ears.
    bob = [cap(head, EARS_COVERED, 0.016)]
    parting = (28, 74)
    for azimuth, y in ((66, 0.034), (89, 0.002), (111, -0.014), (134, -0.024), (157, -0.026), (180, -0.030), (-157, -0.026), (-134, -0.030), (-111, -0.014), (-89, 0.002), (-66, 0.034)):
        bob.append(hang(azimuth, parting if abs(azimuth) < 110 else (180, 78), y, 0.020, 0.050, 0.024))
    bob += [
        strand((30, 70, 0.010, 0.030), (4, 56, 0.024, 0.048), (-26, 43, 0.022, 0.044), (-54, 24, 0.020, 0.016)),
        strand((30, 76, 0.010, 0.032), (-14, 68, 0.026, 0.052), (-48, 48, 0.026, 0.048), (-66, 16, 0.026, 0.020)),
        strand((30, 66, 0.010, 0.026), (44, 48, 0.020, 0.040), (54, 24, 0.022, 0.018)),
        strand((60, 86, 0.006, 0.034), (150, 76, 0.018, 0.050), (178, 50, 0.018, 0.050), (178, 16, 0.014, 0.024)),
        strand((-100, 86, 0.006, 0.034), (-120, 66, 0.018, 0.050), (-128, 36, 0.016, 0.046), (-130, 4, 0.014, 0.022)),
    ]

    # Bun: everything combed back to a knot high on the back of the head.
    knot = (180, 60)
    bun = [cap(head, EARS_FREE, 0.016)]
    for azimuth, elevation in ((4, 41), (-20, 41), (28, 40), (-44, 36), (52, 34), (-70, 26), (76, 26), (-98, 23), (102, 23), (-120, 0), (122, 0), (-136, -28), (138, -28), (-156, -40), (158, -40), (180, -42)):
        # The way from the hair line to the knot over the sphere, not round it.
        a, b = Vector(over(azimuth, elevation, 0)), Vector(over(*knot, 0))
        centre = Vector((0, head.mid, 0))
        points = []
        for t, gap, r in ((0, 0.004, 0.018), (0.3, 0.014, 0.040), (0.65, 0.016, 0.042), (1, 0.010, 0.030)):
            d = (a - centre).normalized().slerp((b - centre).normalized(), t)
            azi, ele = math.degrees(math.atan2(d.x, d.z)), math.degrees(math.asin(d.y))
            points.append((*over(azi, ele, gap), r))
        bun.append(lock(points))
    bun.append(bead(over(*knot, 0.078), 0.084))
    # A thin lock on each side of the face, in front of the ear.
    for side in (-1, 1):
        bun.append(lock([(*over(side * 50, 38, 0.008), 0.024), (*over(side * 57, 16, 0.012), 0.022), (*over(side * 56, -8, 0.010), 0.007)]))

    # Curls: balls in a spiral over the cap, big ones over the ears.
    curly = [cap(head, EARS_COVERED, 0.012)]
    count = 74
    for i in range(count):
        up = 1 - 2 * (i + 0.5) / count
        elevation, azimuth = math.degrees(math.asin(up)), (i * 137.508) % 360 - 180
        # A ball is wide: beside the cheeks it keeps further back than the cap.
        if elevation < between(abs(azimuth), EARS_COVERED) + 5 or (abs(azimuth) < 72 and elevation < 25):
            continue
        curly.append(bead(over(azimuth, elevation, 0.004 + 0.012 * ((i * 7) % 3) / 2), 0.054 + 0.018 * ((i * 5) % 4) / 3))
    for side in (-1, 1):
        curly += [bead((side * 0.216, 0.150, -0.006), 0.080), bead((side * 0.205, 0.135, -0.085), 0.066)]

    skull = cap(head, ((0, -100), (180, -100)), 0.0)
    out = []
    for name, pieces, voxel, smooth, triangles in (("short", short, 0.0125, 2, HAIR_TRIANGLES[0]), ("bob", bob, 0.0125, 2, HAIR_TRIANGLES[1]), ("bun", bun, 0.0125, 2, HAIR_TRIANGLES[2]), ("curly", curly, 0.0135, 1, HAIR_TRIANGLES[3])):
        obj = melt(f"hair_{name}", head, pieces, voxel, smooth, triangles)
        bake(obj, [obj, skull])
        out.append(obj)
    bpy.data.objects.remove(skull)
    return out


# Triangles of short, bob, bun and curls: the fewest that still show the locks in the near view. The issue allows 700.
HAIR_TRIANGLES = (460, 460, 480, 560)


# ---------- Espresso machine (x and z from its middle, y from the floor) ----------

def counter_height():
    """BACK_COUNTER_HEIGHT, read from the game's source: the machine stands on it."""
    found = re.search(r"export const BACK_COUNTER_HEIGHT = ([\d.]+);", (ROOT / "src/render/scene/equipment.ts").read_text(encoding="utf-8"))
    if not found:
        sys.exit("build.py: no BACK_COUNTER_HEIGHT in src/render/scene/equipment.ts")
    return float(found.group(1))


def crate(part, centre, size, edge, steps=1):
    """Box with round edges."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = to_blender(centre[0] + v.co.x * size[0], centre[1] + v.co.z * size[1], centre[2] - v.co.y * size[2])
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=edge, segments=steps, profile=0.5, affect="EDGES")
    mesh = bpy.data.meshes.new("crate")
    bm.to_mesh(mesh)
    bm.free()
    return new_object("crate", mesh, part)


def turned(part, centre, profile, sides, axis="y", closed=True):
    """Turned piece: `profile` is (radius, distance along `axis`) from one end to the other, either way; `closed` puts a lid on the last ring."""
    bm = bmesh.new()
    rings = []
    for r, d in profile:
        ring = []
        for i in range(sides):
            a = 2 * math.pi * (i + 0.5) / sides
            u, v = r * math.sin(a), r * math.cos(a)
            x, y, z = (u, d, v) if axis == "y" else (u, v, d)
            ring.append(bm.verts.new(to_blender(centre[0] + x, centre[1] + y, centre[2] + z)))
        rings.append(ring)
    # The sides go round the other way when the piece points to the front, and again when it goes down its axis.
    flip = (axis == "z") != (profile[-1][1] < profile[0][1])
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            face = (a[i], a[j], b[j], b[i])
            bm.faces.new(face[::-1] if flip else face)
    if closed:
        bm.faces.new(rings[-1][::-1] if flip else rings[-1])
    mesh = bpy.data.meshes.new("turned")
    bm.to_mesh(mesh)
    bm.free()
    return new_object("turned", mesh, part)


def star_badge(centre, r):
    """Five-point star to the front with a raised middle, as star() in equipment.ts."""
    bm = bmesh.new()
    rim = []
    for i in range(10):
        a = math.pi / 2 + i * math.pi / 5
        k = r if i % 2 == 0 else r * 0.45
        rim.append(bm.verts.new(to_blender(centre[0] + k * math.cos(a), centre[1] + k * math.sin(a), centre[2])))
    middle = bm.verts.new(to_blender(centre[0], centre[1], centre[2] + r * 0.35))
    for i in range(10):
        bm.faces.new((middle, rim[i], rim[(i + 1) % 10]))
    mesh = bpy.data.meshes.new("star")
    bm.to_mesh(mesh)
    bm.free()
    return new_object("star", mesh, STAR, smooth=False)


def machine():
    """Espresso machine with its front to +z. Cups, hopper and star are meshes of their own: the level of the machine says which show."""
    y = counter_height()
    top = y + 0.62
    front = 0.25
    pieces = [
        crate(BODY, (0, y + 0.47, 0), (0.92, 0.30, 0.50), 0.06, 3),
        crate(BODY, (0, y + 0.23, -0.10), (0.90, 0.36, 0.30), 0.03),
        crate(FOOT, (0, y + 0.0375, 0), (0.94, 0.075, 0.56), 0.02),
        # Light band under the front of the upper body, and a name plate.
        crate(TRIM, (0, y + 0.368, front - 0.004), (0.80, 0.030, 0.030), 0.010),
        crate(TRIM, (-0.27, y + 0.485, front), (0.22, 0.095, 0.024), 0.010),
        crate(DARK, (0, y + 0.088, 0.205), (0.76, 0.034, 0.33), 0.012),
    ]
    for i in range(7):
        x = -0.33 + 0.11 * i
        pieces.append(rod("bar", STEEL, [(x, y + 0.108, 0.07, 0.011), (x, y + 0.108, 0.345, 0.011)], 4))
    for x in (-0.22, 0.16):
        z = 0.135
        pieces += [
            turned(STEEL, (x, y, z), [(0.080, 0.345), (0.080, 0.285), (0.070, 0.270)], 16),
            turned(DARK, (x, y, z), [(0.058, 0.275), (0.058, 0.232), (0.046, 0.215)], 14),
            rod("neck", STEEL, [(x, y + 0.25, z + 0.05, 0.012), (x, y + 0.246, 0.25, 0.012)], 6),
            rod("handle", HANDLE, [(x, y + 0.247, 0.236, 0.015), (x, y + 0.243, 0.29, 0.022), (x, y + 0.236, 0.40, 0.024), (x, y + 0.231, 0.45, 0.015)], 8, caps=True),
        ]
        for dx in (-0.018, 0.018):
            pieces.append(rod("spout", DARK, [(x + dx, y + 0.225, z, 0.009), (x + dx, y + 0.185, z, 0.008)], 6))
    # The cup being filled: the coffee ends on the inner wall, below the rim.
    cx, cz, floor = -0.22, 0.135, y + 0.117
    pieces += [
        turned(CUP, (cx, floor, cz), [(0.030, 0.0), (0.043, 0.030), (0.047, 0.062), (0.041, 0.062), (0.039, 0.046)], 14, closed=False),
        turned(COFFEE, (cx, floor, cz), [(0.0395, 0.0475), (0.0393, 0.048)], 14),
    ]
    # Gauge.
    gx, gy = -0.03, y + 0.49
    pieces += [
        turned(STEEL, (gx, gy, 0), [(0.055, front - 0.01), (0.055, front + 0.022), (0.046, front + 0.026), (0.045, front + 0.020)], 16, axis="z", closed=False),
        turned(CUP, (gx, gy, 0), [(0.0465, front + 0.019), (0.0455, front + 0.0215)], 16, axis="z"),
    ]
    needle = crate(NEEDLE, (0, 0, 0), (0.009, 0.036, 0.006), 0.002)
    turn = math.radians(-35)
    for v in needle.data.vertices:
        a, b, c = to_game(v.co)
        b += 0.010
        v.co = to_blender(gx + a * math.cos(turn) - b * math.sin(turn), gy + a * math.sin(turn) + b * math.cos(turn), front + 0.0245 + c)
    pieces.append(needle)
    for x in (0.085, 0.145, 0.205):
        pieces.append(turned(KNOB, (x, y + 0.49, 0), [(0.019, front - 0.004), (0.019, front + 0.012), (0.011, front + 0.020)], 8, axis="z"))
    # Steam pipe with its tap.
    pieces += [
        rod("pipe", STEEL, [(0.380, y + 0.34, 0.20, 0.011), (0.386, y + 0.315, 0.285, 0.011), (0.394, y + 0.27, 0.315, 0.011), (0.400, y + 0.155, 0.325, 0.011)], 6),
        rod("nozzle", DARK, [(0.400, y + 0.165, 0.3245, 0.015), (0.401, y + 0.125, 0.327, 0.012)], 6, caps=True),
        turned(HANDLE, (0.385, y + 0.415, 0), [(0.026, front - 0.004), (0.026, front + 0.020), (0.018, front + 0.028)], 10, axis="z"),
    ]
    # Rail round the cups.
    rx, rz, corner, high = 0.405, 0.195, 0.045, top + 0.06
    ring = [(rx, high, -rz + corner), (rx, high, rz - corner), (rx - corner, high, rz), (-rx + corner, high, rz), (-rx, high, rz - corner), (-rx, high, -rz + corner), (-rx + corner, high, -rz), (rx - corner, high, -rz)]
    bm = bmesh.new()
    loops = []
    for i, (x, h, z) in enumerate(ring):
        before, after = ring[i - 1], ring[(i + 1) % 8]
        d = Vector((after[0] - before[0], 0, after[2] - before[2])).normalized()
        out = Vector((d.z, 0, -d.x))
        loops.append([bm.verts.new(to_blender(x + out.x * a, h + b, z + out.z * a)) for a, b in ((0.0085, 0), (0, 0.0085), (-0.0085, 0), (0, -0.0085))])
    for i in range(8):
        a, b = loops[i], loops[(i + 1) % 8]
        for k in range(4):
            n = (k + 1) % 4
            bm.faces.new((a[k], b[k], b[n], a[n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("rail")
    bm.to_mesh(mesh)
    bm.free()
    pieces.append(new_object("rail", mesh, STEEL))
    for x in (-rx + corner, 0, rx - corner):
        for z in (-rz, rz):
            pieces.append(rod("post", STEEL, [(x, top - 0.01, z, 0.007), (x, high, z, 0.007)], 4))
    whole = join("machine", pieces)

    # Three cups upside down, as a barista keeps them warm. The game puts them in up to three places on the top.
    cups = join("machine_cups", [turned(CUP, (x, top, z), [(0.047, 0.0), (0.046, 0.030), (0.036, 0.058), (0.026, 0.064)], 10) for x, z in ((-0.066, 0.085), (0.066, 0.045), (-0.030, -0.075))])
    # Funnel for the beans with its lid; the game moves it to the left and the right.
    hopper = join(
        "machine_hopper",
        [
            turned(HOPPER, (0, y, -0.02), [(0.060, 0.61), (0.060, 0.665), (0.150, 0.89), (0.160, 0.915), (0.160, 0.935), (0.146, 0.945)], 16, closed=False),
            turned(DARK, (0, y, -0.02), [(0.146, 0.945), (0.120, 0.965), (0.030, 0.975), (0.026, 0.995), (0.014, 1.0)], 16),
        ],
    )
    star = join("machine_star", [star_badge((-0.27, y + 0.485, front + 0.0125), 0.040)])

    inside = 0.014
    shadow = join(
        "machine_shadow",
        [
            block("rough top", (-0.46 + inside, y + 0.32 + inside, -0.25 + inside), (0.46 - inside, top - inside, 0.25 - inside)),
            block("rough back", (-0.45 + inside, y + inside, -0.25 + inside), (0.45 - inside, y + 0.40, 0.05 - inside)),
            block("rough tray", (-0.38 + inside, y + inside, 0.03), (0.38 - inside, y + 0.095, 0.37 - inside)),
        ],
    )
    funnel = turned(HOPPER, (0, y, -0.02), [(0.045, 0.60), (0.145, 0.92)], 6, closed=True)
    hopper_shadow = join("machine_hopper_shadow", [funnel])

    for obj in (whole, cups, hopper):
        # Flat sides stay flat beside the round edges.
        change(obj, "WEIGHTED_NORMAL", keep_sharp=True, weight=80)
    bake(whole, [whole], AO_DISTANCE_MACHINE)
    bake(cups, [whole, cups], AO_DISTANCE_MACHINE)
    bake(hopper, [whole, hopper], AO_DISTANCE_MACHINE)
    bake(star, [whole, star], AO_DISTANCE_MACHINE)
    bake(shadow, [])
    bake(hopper_shadow, [])
    return [whole, cups, hopper, star, shadow, hopper_shadow]


def main():
    out = Path(sys.argv[-1]).resolve()
    if out.suffix != ".glb":
        sys.exit("usage: python -I scripts/models/build.py <out.glb>")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objects = [*chair(measures()), *hair(), *machine()]
    for o in objects:
        print(f"{o.name}: {len(o.data.polygons)} triangles")
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_normals=True,
        export_texcoords=False,
        export_materials="NONE",
        export_vertex_color="ACTIVE",
        export_animations=False,
        export_skins=False,
        export_morph=False,
    )
    print(f"wrote {out} with Blender {bpy.app.version_string}")


main()
