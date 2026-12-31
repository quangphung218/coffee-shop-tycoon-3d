import { Color, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, type Scene } from 'three';
import { WALL_THICKNESS, buildingArea } from '../../sim/nav/footprints';
import type { Area, ShopLayout } from '../../sim/upgrades';
import { lawnFactor } from './palette';
import { SHARED_MATERIAL, ball, merge, part, tube } from './parts';
import type { ShopView } from './shop';

/**
 * The grass round the shop at Vừa and Cao (#264): soft light and dark areas
 * in the shader, tufts and small flowers. It comes with ground.ts once the
 * scene shows and fades in with the shadows, so the game opens on the plain
 * lawn of ShopView, which low quality keeps.
 */

export const TUFTS = 330;
export const FLOWERS = 120;
/** Of them, so many grow near the shop; the others all the way to the edge of the furthest zoom-out, fewer the further out. */
const NEAR_TUFTS = 120;
const NEAR_FLOWERS = 46;
const TUFT_COLORS = [0x7fbd62, 0x94cf74];
const FLOWER_COLORS = [0xffe08a, 0xffffff, 0xf7a8b8];
/** Where they grow near the shop: from the houses on the left to those on the right, up to the pavement. */
const MEADOW: Area = { minX: -14, maxX: 17, minZ: -20, maxZ: 9 };
/** And past it: the grass that shows at the furthest zoom-out, whatever the angle (QA small item 6). */
export const FIELD: Area = { minX: -44, maxX: 46, minZ: -48, maxZ: 9 };
/** Grass kept short round the house and the terrace, and half the width of the way to the door. */
const MARGIN = 0.4;
const PATH_HALF = 2;

const inside = (a: Area | null, x: number, z: number): boolean => a !== null && x > a.minX - MARGIN && x < a.maxX + MARGIN && z > a.minZ - MARGIN && z < a.maxZ + MARGIN;

/** Whether grass may grow at (x, z): not in the house, on the terrace or on the way to the door. */
export function growsAt(layout: ShopLayout, x: number, z: number): boolean {
  const house = buildingArea(layout);
  return !inside({ ...house, maxZ: house.maxZ + WALL_THICKNESS }, x, z) && !inside(layout.outdoor, x, z) && !(z > house.maxZ && Math.abs(x - layout.door.x) < PATH_HALF);
}

/** 0..1, the same on every load. */
const random = (n: number): number => {
  const s = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return s - Math.floor(s);
};

/** 0 in the meadow, 1 at the edge of the field. */
const edgeShare = (x: number, z: number): number =>
  Math.max(0, (MEADOW.minX - x) / (MEADOW.minX - FIELD.minX), (x - MEADOW.maxX) / (FIELD.maxX - MEADOW.maxX), (MEADOW.minZ - z) / (MEADOW.minZ - FIELD.minZ));

function tuftGeometry() {
  return merge([0, 1, 2, 3, 4].map((i) => part(tube(0, 0.018, 0.2 - 0.02 * i, 3), 0xffffff, Math.sin(i * 2.5) * 0.045, 0.08, Math.cos(i * 2.5) * 0.045, i * 2.5, 0.35)));
}

function flowerGeometry() {
  return merge([part(tube(0.008, 0.008, 0.18, 3), TUFT_COLORS[0]!, 0, 0.09, 0), part(ball(0.04), 0xffffff, 0, 0.19, 0)]);
}

/** The lawn colour times two layers of soft areas and a fine one; `grassFade` 0 is the plain lawn. */
function lawnMaterial(fade: { value: number }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grassFade = fade;
    shader.vertexShader = `varying vec2 vGrass;
${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGrass = position.xz;')}`;
    shader.fragmentShader = `varying vec2 vGrass;
uniform float grassFade;
float grassHash( vec2 p ) { return fract( sin( dot( p, vec2( 12.99, 78.23 ) ) ) * 43758.55 ); }
float grassNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = smoothstep( 0.0, 1.0, p - i );
  return mix( mix( grassHash( i ), grassHash( i + vec2( 1, 0 ) ), f.x ), mix( grassHash( i + vec2( 0, 1 ) ), grassHash( i + 1.0 ), f.x ), f.y );
}
${shader.fragmentShader.replace(
  '#include <color_fragment>',
  `#include <color_fragment>
  float grass = 0.65 * grassNoise( vGrass * 0.32 ) + 0.35 * grassNoise( vGrass * 1.1 );
  vec3 area = mix( vec3( 0.8, 0.9, 0.8 ), vec3( 1.06, 1.03, 0.92 ), grass ) * ( 0.965 + 0.07 * grassNoise( vGrass * 9.0 ) );
  diffuseColor.rgb *= mix( vec3( 1.0 ), area, grassFade );`,
)}`;
  };
  return material;
}

export class Lawn {
  private readonly fade = { value: 0 };
  /** The lawn of the shop drawn with the areas: same geometry, so tintLawn cools it in the evening. */
  readonly mesh: Mesh;
  /** The shared look (and its shader program), with a colour of its own for the evening. */
  private readonly green = SHARED_MATERIAL.clone();
  private readonly tufts = new InstancedMesh(tuftGeometry(), this.green, TUFTS);
  private readonly flowers = new InstancedMesh(flowerGeometry(), this.green, FLOWERS);

  constructor(
    private readonly scene: Scene,
    private readonly shop: ShopView,
  ) {
    const { lawn } = shop;
    this.mesh = new Mesh(lawn.geometry, lawnMaterial(this.fade));
    this.mesh.name = 'grass';
    this.mesh.position.copy(lawn.position);
    this.mesh.receiveShadow = true;
    for (const plants of [this.tufts, this.flowers]) {
      plants.receiveShadow = true;
      plants.raycast = () => {};
      this.mesh.add(plants);
    }
  }

  /** In the scene in place of the plain lawn, or out of it. */
  show(on: boolean): void {
    this.shop.lawn.visible = !on;
    if (on) this.scene.add(this.mesh);
    else this.mesh.removeFromParent();
  }

  /** Cools what grows like tintLawn does the lawn under it. */
  tint(evening: number): void {
    this.green.color.setRGB(lawnFactor(0, evening), lawnFactor(1, evening), lawnFactor(2, evening));
  }

  /** 0 plain and mown, 1 grown. */
  setFade(fade: number): void {
    this.fade.value = fade;
    // Never 0: a flat matrix has no inverse for the normals.
    this.tufts.scale.y = this.flowers.scale.y = Math.max(0.01, fade);
  }

  /** Plants the tufts and flowers round this shop. A spot stays the same in every layout that leaves it free. */
  plant(layout: ShopLayout): void {
    const d = new Object3D();
    const color = new Color();
    let n = 0;
    for (const [mesh, colors, near] of [
      [this.tufts, TUFT_COLORS, NEAR_TUFTS],
      [this.flowers, FLOWER_COLORS, NEAR_FLOWERS],
    ] as const) {
      for (let i = 0; i < mesh.count; ) {
        n += 3;
        const area = i < near ? MEADOW : FIELD;
        const x = area.minX + (area.maxX - area.minX) * random(n);
        const z = area.minZ + (area.maxZ - area.minZ) * random(n + 1);
        if (!growsAt(layout, x, z)) continue;
        // Thins out over the field, so that it has no edge.
        if (area === FIELD && random(n + 1.5) < edgeShare(x, z)) continue;
        d.position.set(x, 0, z);
        d.rotation.y = n;
        d.scale.setScalar(0.75 + 0.6 * random(n + 2));
        d.updateMatrix();
        mesh.setMatrixAt(i, d.matrix);
        mesh.setColorAt(i, color.setHex(colors[i % colors.length]!));
        i++;
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  dispose(): void {
    this.show(false);
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.green.dispose();
    for (const plants of [this.tufts, this.flowers]) {
      plants.geometry.dispose();
      plants.dispose();
    }
  }
}
