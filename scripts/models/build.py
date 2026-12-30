"""Builds the Blender models of the shop (#266) and writes them as raw .glb.

    ~/.cache/coffee-models/venv/bin/python -I scripts/models/build.py <out.glb>

Runs Blender as a Python package (bpy, pinned in requirements.txt); nobody
opens Blender. scripts/models/pack.mjs then makes the small file the game
loads. `npm run models` runs both (docs/media.md, "Mẫu Blender").

The measures of the chair come from CHAIR in src/render/scene/shop.ts and
CHAIR_SIZE in src/sim/nav/footprints.ts: the only place that has them.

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
SEAT, LEGS, CUSHION = 1, 2, 3
PARTS = 32

AO_RAYS = 72
AO_DISTANCE = 0.35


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


def bake(obj, around):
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
            _, _, _, distance = hits.ray_cast(start, turn @ d, AO_DISTANCE)
            if distance is not None:
                # Something close shades more than something far.
                dark += 1 - distance / AO_DISTANCE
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


def main():
    out = Path(sys.argv[-1]).resolve()
    if out.suffix != ".glb":
        sys.exit("usage: python -I scripts/models/build.py <out.glb>")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objects = chair(measures())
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
