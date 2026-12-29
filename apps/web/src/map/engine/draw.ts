/**
 * What the location map draws without downloading anything (1.x, D237; ported from the approved
 * prototype): floor surfaces and fabric and wood grain painted on a canvas, the materials, and the
 * drawn models (appliances and pieces the free library doesn't have, and the stand-ins used when
 * detailed models are off). Sizes are metres; a model is built in a group with its corner at the
 * origin, width along x and depth along z.
 */
import type { MapShapeKey, MapSurface, SizedShape } from '@kept/shared';
import { mapModel, sizedOf } from '@kept/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { type Board, sizedParts } from './sized';

// ---- Surfaces drawn in the browser: no downloads ----------------------------------------------

let seed = 1;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
type Rgb = readonly [number, number, number];
const rgba = ([r, g, b]: Rgb, a = 1, k = 1) =>
  `rgba(${Math.round(Math.min(255, r * k))},${Math.round(Math.min(255, g * k))},${Math.round(Math.min(255, b * k))},${a})`;

function tex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void): THREE.Texture {
  seed = 4242 + size;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function grain(
  g: CanvasRenderingContext2D,
  base: Rgb,
  x0: number,
  y0: number,
  w: number,
  h: number,
  vertical: boolean,
  n: number,
) {
  for (let i = 0; i < n; i++) {
    const p = rnd();
    const ph = rnd() * 6;
    const amp = 0.6 + rnd() * 2.4;
    g.strokeStyle = rgba(base, 0.05 + rnd() * 0.13, 0.55);
    g.lineWidth = 0.5 + rnd() * 1.5;
    g.beginPath();
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const along = vertical ? y0 + t * h : x0 + t * w;
      const across = (vertical ? x0 + p * w : y0 + p * h) + Math.sin(t * 5 + ph) * amp;
      const [x, y] = vertical ? [across, along] : [along, across];
      if (t) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  }
}

const woodTex = (base: Rgb) =>
  tex(256, (g, s) => {
    g.fillStyle = rgba(base);
    g.fillRect(0, 0, s, s);
    grain(g, base, 0, 0, s, s, true, 110);
  });

/** A pegboard's holes, 5 cm apart on a 1.2 × 0.6 m board (#138): drawn, not modelled. */
const pegTex = () =>
  tex(256, (g, s) => {
    g.fillStyle = rgba([201, 176, 138]);
    g.fillRect(0, 0, s, s);
    const cols = 24;
    const rows = 12;
    g.fillStyle = 'rgba(70,52,30,.55)';
    for (let i = 0; i < cols; i++)
      for (let j = 0; j < rows; j++) {
        g.beginPath();
        g.ellipse(((i + 0.5) * s) / cols, ((j + 0.5) * s) / rows, 1.6, 3.2, 0, 0, Math.PI * 2);
        g.fill();
      }
  });

const fabricTex = (base: Rgb) =>
  tex(128, (g, s) => {
    g.fillStyle = rgba(base);
    g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      g.fillStyle = rgba(base, 0.3 * rnd(), y % 4 ? 0.86 : 1.1);
      g.fillRect(0, y, s, 1);
    }
    for (let x = 0; x < s; x += 2) {
      g.fillStyle = rgba(base, 0.2 * rnd(), 0.84);
      g.fillRect(x, 0, 1, s);
    }
  });

type Floor = { m: number; rough: number; draw: (g: CanvasRenderingContext2D, s: number) => void };

const FLOORS: Record<MapSurface, Floor> = {
  wood: {
    m: 2.4,
    rough: 0.55,
    draw: (g, s) => {
      const base: Rgb = [198, 160, 114];
      const pw = s / 12;
      for (let c = 0; c < 12; c++) {
        let y = -rnd() * s * 0.6;
        while (y < s) {
          const len = s * (0.3 + rnd() * 0.35);
          const k = 0.84 + rnd() * 0.26;
          const col: Rgb = [base[0] * k, base[1] * k, base[2] * k];
          g.fillStyle = rgba(col);
          g.fillRect(c * pw, y, pw, len);
          grain(g, col, c * pw, y, pw, len, true, 7);
          g.fillStyle = 'rgba(70,45,20,.35)';
          g.fillRect(c * pw, y, pw, 1.5);
          y += len;
        }
        g.fillStyle = 'rgba(70,45,20,.3)';
        g.fillRect(c * pw, 0, 1.2, s);
      }
    },
  },
  tile: {
    m: 1.2,
    rough: 0.3,
    draw: (g, s) => {
      g.fillStyle = '#b6afa3';
      g.fillRect(0, 0, s, s);
      const n = 4;
      const t = s / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          g.fillStyle = rgba([234, 230, 222], 1, 0.94 + rnd() * 0.08);
          g.fillRect(i * t + 2, j * t + 2, t - 4, t - 4);
          for (let q = 0; q < 70; q++) {
            g.fillStyle = rgba([150, 140, 128], 0.07);
            g.fillRect(
              i * t + 3 + rnd() * (t - 10),
              j * t + 3 + rnd() * (t - 10),
              2 + rnd() * 7,
              2 + rnd() * 7,
            );
          }
        }
      }
    },
  },
  concrete: {
    m: 3,
    rough: 0.92,
    draw: (g, s) => {
      g.fillStyle = '#aaa69f';
      g.fillRect(0, 0, s, s);
      for (let q = 0; q < 9000; q++) {
        g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,.07)' : 'rgba(40,40,40,.08)';
        g.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 3, 1 + rnd() * 3);
      }
      g.fillStyle = 'rgba(60,60,60,.22)';
      g.fillRect(0, 0, s, 1.5);
      g.fillRect(0, 0, 1.5, s);
    },
  },
  deck: {
    m: 1.4,
    rough: 0.8,
    draw: (g, s) => {
      const n = 10;
      const h = s / n;
      g.fillStyle = '#3a2a1c';
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < n; i++) {
        const k = 0.85 + rnd() * 0.25;
        const col: Rgb = [152 * k, 106 * k, 72 * k];
        g.fillStyle = rgba(col);
        g.fillRect(0, i * h + 1.5, s, h - 3);
        grain(g, col, 0, i * h + 1.5, s, h - 3, false, 5);
      }
    },
  },
  grass: {
    m: 2,
    rough: 1,
    draw: (g, s) => {
      g.fillStyle = '#6f8f4e';
      g.fillRect(0, 0, s, s);
      for (let q = 0; q < 7000; q++) {
        g.fillStyle = rgba(rnd() > 0.5 ? [128, 168, 84] : [70, 100, 50], 0.35);
        g.fillRect(rnd() * s, rnd() * s, 1, 2 + rnd() * 3);
      }
    },
  },
};

const floorTex = new Map<MapSurface, THREE.Texture>();
export const floorMats = new Map<string, THREE.MeshStandardMaterial>();

/** A room's floor, its texture repeated to the room's size, shared by rooms of one size. */
export function floorMaterial(r: { surface: MapSurface; w: number; d: number }) {
  const kind = FLOORS[r.surface] ? r.surface : 'wood';
  const key = `${kind}|${r.w}|${r.d}`;
  let mat = floorMats.get(key);
  if (!mat) {
    const f = FLOORS[kind];
    let base = floorTex.get(kind);
    if (!base) {
      base = tex(kind === 'deck' || kind === 'grass' ? 256 : 512, f.draw);
      floorTex.set(kind, base);
    }
    const t = base.clone();
    t.repeat.set(r.w / f.m, r.d / f.m);
    t.needsUpdate = true;
    mat = new THREE.MeshStandardMaterial({ map: t, roughness: f.rough });
    floorMats.set(key, mat);
  }
  return mat;
}

// ---- Materials ------------------------------------------------------------------------------

const MAT = new Map<string, THREE.MeshStandardMaterial>();
const mat = (key: string, o: THREE.MeshStandardMaterialParameters) => {
  let m = MAT.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(o);
    MAT.set(key, m);
  }
  return m;
};

export type Materials = ReturnType<typeof materials>;

export function materials() {
  const wood = (rgb: Rgb, r = 0.55) => ({ map: woodTex(rgb), roughness: r });
  const cloth = (rgb: Rgb) => ({ map: fabricTex(rgb), roughness: 1 });
  return {
    fabric: mat('fabric', cloth([127, 140, 154])),
    fabricDark: mat('fabricDark', cloth([96, 107, 120])),
    fabricBlue: mat('fabricBlue', cloth([46, 86, 124])),
    cushion: mat('cushion', cloth([140, 153, 167])),
    linen: mat('linen', cloth([237, 230, 216])),
    duvet: mat('duvet', cloth([204, 212, 221])),
    pillow: mat('pillow', cloth([247, 244, 238])),
    headboard: mat('headboard', cloth([120, 104, 92])),
    oak: mat('oak', wood([197, 156, 100])),
    oakDark: mat('oakDark', wood([152, 112, 70])),
    walnut: mat('walnut', wood([112, 80, 52], 0.5)),
    butcher: mat('butcher', wood([186, 137, 80], 0.6)),
    laminate: mat('laminate', { color: 0xf4f2ec, roughness: 0.35 }),
    stone: mat('stone', { color: 0xd9d6d0, roughness: 0.35 }),
    steel: mat('steel', { color: 0xc7cacd, roughness: 0.32, metalness: 0.85 }),
    chrome: mat('chrome', { color: 0xe6e8ea, roughness: 0.15, metalness: 1 }),
    black: mat('black', { color: 0x222224, roughness: 0.45 }),
    blackGloss: mat('blackGloss', { color: 0x141416, roughness: 0.18, metalness: 0.2 }),
    screen: mat('screen', { color: 0x0e1622, roughness: 0.08, metalness: 0.6 }),
    /** A screen that is on: a phone's or a tablet's, so a flat slab still reads as one. */
    screenLit: mat('screenLit', {
      color: 0x2c4c6e,
      roughness: 0.1,
      metalness: 0.2,
      emissive: 0x13304d,
    }),
    keys: mat('keys', { color: 0x3a3c42, roughness: 0.6 }),
    glow: mat('glow', { color: 0x63b8e8, roughness: 0.3, emissive: 0x1f5a80 }),
    glass: mat('glass', { color: 0xbfd6e2, roughness: 0.05, transparent: true, opacity: 0.35 }),
    white: mat('white', { color: 0xf6f5f1, roughness: 0.4 }),
    appliance: mat('appliance', { color: 0xe9e9e6, roughness: 0.3, metalness: 0.1 }),
    /** A dark grey appliance's body (the water purifier, #443). */
    graphite: mat('graphite', { color: 0x3a3d43, roughness: 0.35, metalness: 0.2 }),
    /** A kitchen island's painted cupboards (#569). */
    paint: mat('paint', { color: 0x3f5163, roughness: 0.5 }),
    /** Its worktop: a grey quartz, so it stands off a light background. */
    quartz: mat('quartz', { color: 0x9c968c, roughness: 0.35 }),
    /** An aquarium's water and gravel (#567). */
    water: mat('water', {
      color: 0x2b8cc4,
      roughness: 0.1,
      transparent: true,
      opacity: 0.5,
    }),
    gravel: mat('gravel', { color: 0xc9b48a, roughness: 1 }),
    fish: mat('fish', { color: 0xf26522, roughness: 0.4, emissive: 0x5a1e00 }),
    /** A stick vacuum's wand and cyclone (#568). */
    violet: mat('violet', { color: 0x7b4fa8, roughness: 0.3, metalness: 0.4 }),
    ceramic: mat('ceramic', { color: 0xefeae1, roughness: 0.3 }),
    terracotta: mat('terracotta', { color: 0xb0643f, roughness: 0.75 }),
    soil: mat('soil', { color: 0x4a3726, roughness: 1 }),
    leaf: mat('leaf', { color: 0x4e7f46, roughness: 0.7 }),
    leaf2: mat('leaf2', { color: 0x6b9a55, roughness: 0.7 }),
    carton: mat('carton', { color: 0xc4a06e, roughness: 0.9 }),
    tape: mat('tape', { color: 0xe9a52f, roughness: 0.6 }),
    label: mat('label', { color: 0xffffff, roughness: 0.6 }),
    brass: mat('brass', { color: 0xc9a65a, roughness: 0.3, metalness: 0.8 }),
    rubber: mat('rubber', { color: 0x1e1e20, roughness: 0.9 }),
    carPaint: mat('carPaint', { color: 0x3e5f80, roughness: 0.22, metalness: 0.55 }),
    red: mat('red', { color: 0xa63a30, roughness: 0.4 }),
    redLight: mat('redLight', { color: 0xc2382f, roughness: 0.2, emissive: 0x4a0b06 }),
    headlight: mat('headlight', { color: 0xf7f3e3, roughness: 0.1, emissive: 0x333022 }),
    pegboard: mat('pegboard', { map: pegTex(), roughness: 0.8 }),
    green: mat('green', { color: 0x2f7a54, roughness: 0.4 }),
    booksA: mat('booksA', { color: 0x8c4a3a, roughness: 0.8 }),
    booksB: mat('booksB', { color: 0x3d5a73, roughness: 0.8 }),
    booksC: mat('booksC', { color: 0x6b7f4e, roughness: 0.8 }),
    booksD: mat('booksD', { color: 0xd3b45e, roughness: 0.8 }),
    booksE: mat('booksE', { color: 0x5e4b6b, roughness: 0.8 }),
    booksF: mat('booksF', { color: 0xe2dbcb, roughness: 0.8 }),
    mesh: mat('mesh', { color: 0x2c2d30, roughness: 0.9 }),
    tank: mat('tank', { color: 0xd9cba8, roughness: 0.6 }),
    parapet: mat('parapet', { color: 0xe3dccf, roughness: 0.9 }),
    void: mat('void', { color: 0x2a2723, roughness: 1 }),
  };
}

// ---- Shapes ---------------------------------------------------------------------------------

const geoCache = new Map<string, THREE.BufferGeometry>();
export function rgeo(w: number, h: number, d: number, r: number): THREE.BufferGeometry {
  const k = `${w}|${h}|${d}|${r}`;
  let g = geoCache.get(k);
  if (!g) {
    g =
      r >= 0.008
        ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) / 2 - 0.0005))
        : new THREE.BoxGeometry(w, h, d);
    geoCache.set(k, g);
  }
  return g;
}

type Mat = THREE.Material;
export function rb(
  g: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  m: Mat,
  r = 0.02,
) {
  const o = new THREE.Mesh(rgeo(w, h, d, r), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}
export function cy(
  g: THREE.Object3D,
  r1: number,
  r2: number,
  h: number,
  x: number,
  y: number,
  z: number,
  m: Mat,
  rx = 0,
  rz = 0,
  seg = 20,
  open = false,
) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg, 1, open), m);
  o.position.set(x, y, z);
  o.rotation.x = rx;
  o.rotation.z = rz;
  g.add(o);
  return o;
}
function sp(
  g: THREE.Object3D,
  r: number,
  x: number,
  y: number,
  z: number,
  m: Mat,
  sx = 1,
  sy = 1,
  sz = 1,
) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m);
  o.position.set(x, y, z);
  o.scale.set(sx, sy, sz);
  g.add(o);
  return o;
}
function tor(
  g: THREE.Object3D,
  r: number,
  t: number,
  x: number,
  y: number,
  z: number,
  m: Mat,
  ry = 0,
) {
  const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 28), m);
  o.position.set(x, y, z);
  o.rotation.y = ry;
  g.add(o);
  return o;
}
/** A round bar from one point to another. */
function rod(
  g: THREE.Object3D,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  r: number,
  m: Mat,
) {
  const from = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(from);
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, dir.length(), 12), m);
  o.position.copy(from).addScaledVector(dir, 0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.add(o);
  return o;
}
function legs4(
  g: THREE.Object3D,
  w: number,
  d: number,
  h: number,
  inset: number,
  m: Mat,
  r = 0.025,
  top = 0,
  ox = 0,
  oz = 0,
  taper = 0.8,
) {
  for (const [x, z] of [
    [inset, inset],
    [w - inset, inset],
    [inset, d - inset],
    [w - inset, d - inset],
  ] as const) {
    cy(g, r, r * taper, h, ox + x, top + h / 2, oz + z, m, 0, 0, 10);
  }
}
function slab(
  g: THREE.Object3D,
  len: number,
  t: number,
  w: number,
  x: number,
  y: number,
  z: number,
  m: Mat,
  tilt: number,
) {
  const o = rb(g, w, t, len, x, y, z, m, 0.004);
  o.rotation.x = tilt;
  return o;
}

// ---- Drawn models ---------------------------------------------------------------------------

type Build = (g: THREE.Group, w: number, d: number) => void;

/** A guitar's length, bottom to the top of its head (#566). */
const GUITAR_L = 0.97;

/**
 * An acoustic guitar (#566) in a group of its own: the bottom of its body at the origin, its neck
 * up along y, its top facing +z; 38 cm across its lower bout and 10 cm deep. Walnut back and
 * sides, a spruce top with its sound hole and bridge, a dark fretboard and a head with its pegs.
 */
function guitarAt(F: Materials): THREE.Group {
  const g = new THREE.Group();
  const t = 0.1;
  const bout = (r: number, y: number, m: Mat, depth: number, z: number) => {
    const o = cy(g, r, r, depth, 0, y, z, m, Math.PI / 2, 0, 32);
    o.scale.z = 0.86;
    return o;
  };
  const lower = 0.19 * 0.86;
  bout(0.19, lower, F.walnut, t, 0);
  bout(0.14, 0.36, F.walnut, t, 0);
  bout(0.182, lower, F.oak, 0.004, t / 2);
  bout(0.132, 0.36, F.oak, 0.004, t / 2);
  cy(g, 0.045, 0.045, 0.004, 0, 0.33, t / 2 + 0.002, F.void, Math.PI / 2, 0, 24);
  rb(g, 0.12, 0.022, 0.01, 0, 0.1, t / 2 + 0.005, F.walnut, 0.003);
  rb(g, 0.05, 0.35, 0.028, 0, 0.64, 0.012, F.walnut, 0.008);
  rb(g, 0.046, 0.4, 0.006, 0, 0.62, 0.03, F.black, 0.002);
  const head = rb(g, 0.075, 0.17, 0.02, 0, GUITAR_L - 0.085, 0.0, F.walnut, 0.008);
  head.rotation.x = -0.18;
  for (const y of [0.84, 0.885, 0.93])
    for (const x of [-0.05, 0.05])
      cy(g, 0.008, 0.008, 0.03, x, y, -0.008, F.chrome, 0, Math.PI / 2, 8);
  // The strings, over the sound hole from the bridge to the head.
  for (const x of [-0.012, 0, 0.012])
    rb(g, 0.0015, 0.72, 0.0015, x, 0.46, t / 2 + 0.012, F.chrome, 0);
  return g;
}

/** A monitor arm's clamp and pole (#137). */
function armBase(g: THREE.Object3D, w: number, d: number, F: Materials) {
  rb(g, 0.08, 0.02, 0.1, w / 2, 0.01, d / 2, F.black, 0.006);
  cy(g, 0.018, 0.018, 0.43, w / 2, 0.235, d / 2, F.steel, 0, 0, 16);
  cy(g, 0.022, 0.022, 0.025, w / 2, 0.42, d / 2, F.black, 0, 0, 16);
}

/** One rack unit, in metres: 1.75 inches. */
const RACK_U = 0.04445;

type RackKey = 'rack_wall_6u' | 'rack_wall_12u' | 'rack_24u' | 'rack_42u';
const RACK_UNITS: Readonly<Record<RackKey, number>> = {
  rack_wall_6u: 6,
  rack_wall_12u: 12,
  rack_24u: 24,
  rack_42u: 42,
};

/**
 * A 19-inch rack (#171), its back at z = 0 and its base at y = 0: steel sides, top and back, the
 * mounting rails behind a glass door, and gear in the top units (a patch panel, a switch, servers)
 * so it reads as a rack, not a cupboard. One on the floor (not on a wall) stands on a plinth with
 * casters.
 */
function rack(g: THREE.Object3D, key: RackKey, F: Materials) {
  const m = mapModel(key);
  const { w, d } = m;
  const h = m.h ?? RACK_UNITS[key] * RACK_U;
  const units = RACK_UNITS[key];
  const floor = m.wall === undefined;
  const base = floor ? 0.07 : 0.025;
  const t = 0.018;
  if (floor) {
    rb(g, w, base - 0.02, d, w / 2, (base - 0.02) / 2 + 0.02, d / 2, F.black, 0.006);
    for (const x of [0.06, w - 0.06])
      for (const z of [0.08, d - 0.08])
        cy(g, 0.022, 0.022, 0.02, x, 0.02, z, F.rubber, 0, Math.PI / 2, 12);
  } else rb(g, w, base, d, w / 2, base / 2, d / 2, F.black, 0.004);
  for (const x of [t / 2, w - t / 2])
    rb(g, t, h - base, d, x, base + (h - base) / 2, d / 2, F.black, 0.004);
  rb(g, w, 0.03, d, w / 2, h - 0.015, d / 2, F.black, 0.006);
  rb(g, w - 2 * t, h - base - 0.03, 0.012, w / 2, base + (h - base - 0.03) / 2, 0.006, F.mesh, 0);
  // The rails, 19 inches apart, 8 cm behind the door.
  const rail = d - 0.08;
  for (const x of [w / 2 - 0.233, w / 2 + 0.233])
    rb(
      g,
      0.016,
      h - base - 0.05,
      0.012,
      x,
      base + (h - base - 0.05) / 2 + 0.01,
      rail,
      F.steel,
      0.002,
    );
  // Gear in the top units: a patch panel, a switch, then 2U servers, down to about half the rack.
  const top = h - 0.04;
  const filled = Math.max(2, Math.round(units * 0.55));
  let u = 0;
  let k = 0;
  while (u < filled) {
    const kind = k === 0 ? 'panel' : k === 1 ? 'switch' : 'server';
    const n = kind === 'server' ? Math.min(2, filled - u) : 1;
    const uh = n * RACK_U - 0.003;
    const y = top - (u + n / 2) * RACK_U;
    if (y - uh / 2 < base + 0.01) break;
    const deep = kind === 'server' ? Math.min(d - 0.14, 0.55) : kind === 'switch' ? 0.18 : 0.05;
    rb(g, 0.482, uh, 0.006, w / 2, y, rail + 0.009, kind === 'server' ? F.steel : F.black, 0.002);
    rb(g, 0.44, uh, deep, w / 2, y, rail - deep / 2, F.black, 0.003);
    if (kind === 'panel' || kind === 'switch') {
      const ports = kind === 'panel' ? 24 : 16;
      for (let i = 0; i < ports; i++)
        rb(
          g,
          0.011,
          0.009,
          0.002,
          w / 2 - 0.19 + (i * 0.38) / (ports - 1),
          y,
          rail + 0.013,
          kind === 'panel' ? F.label : F.void,
          0,
        );
      if (kind === 'switch')
        for (let i = 0; i < 4; i++)
          sp(g, 0.0022, w / 2 + 0.205, y - 0.012 + i * 0.008, rail + 0.013, F.green);
    } else {
      for (let i = 0; i < 4; i++)
        rb(g, 0.09, uh - 0.012, 0.003, w / 2 - 0.15 + i * 0.1, y, rail + 0.013, F.keys, 0.001);
      sp(g, 0.003, w / 2 + 0.205, y, rail + 0.013, F.glow);
    }
    u += n;
    k++;
  }
  // The glass door with its frame and handle.
  const dh = h - base - 0.03;
  const dy = base + dh / 2;
  rb(g, w - 0.03, dh - 0.03, 0.005, w / 2, dy, d - 0.004, F.glass, 0);
  for (const x of [0.012, w - 0.012]) rb(g, 0.024, dh, 0.014, x, dy, d - 0.007, F.black, 0.003);
  for (const y of [base + 0.012, base + dh - 0.012])
    rb(g, w, 0.024, 0.014, w / 2, y, d - 0.007, F.black, 0.003);
  rb(g, 0.014, Math.min(0.12, dh * 0.3), 0.02, w - 0.04, dy, d + 0.006, F.chrome, 0.005);
}

/** The drawn models by name (MAP_MODELS' own key, or a `simple` stand-in's). */
export function drawnModels(F: Materials): Record<string, Build> {
  const BUILD: Record<string, Build> = {
    sofa(g, w, d) {
      legs4(g, w, d, 0.1, 0.08, F.black, 0.02);
      rb(g, w, 0.2, d, w / 2, 0.2, d / 2, F.fabricDark, 0.04);
      rb(g, 0.18, 0.42, d, 0.09, 0.42, d / 2, F.fabric, 0.07);
      rb(g, 0.18, 0.42, d, w - 0.09, 0.42, d / 2, F.fabric, 0.07);
      const sw = (w - 0.36) / 3;
      for (let i = 0; i < 3; i++) {
        rb(
          g,
          sw - 0.02,
          0.15,
          d - 0.24,
          0.18 + sw * (i + 0.5),
          0.375,
          d / 2 + 0.1,
          F.cushion,
          0.06,
        );
        const b = rb(g, sw - 0.03, 0.42, 0.2, 0.18 + sw * (i + 0.5), 0.6, 0.16, F.cushion, 0.08);
        b.rotation.x = -0.12;
      }
      rb(g, w - 0.04, 0.5, 0.14, w / 2, 0.55, 0.07, F.fabricDark, 0.05);
    },
    coffee_table(g, w, d) {
      rb(g, w, 0.035, d, w / 2, 0.37, d / 2, F.walnut, 0.015);
      legs4(g, w, d, 0.35, 0.07, F.walnut, 0.022, 0, 0, 0, 0.7);
    },
    tv_stand(g, w, d) {
      rb(g, w, 0.52, d, w / 2, 0.42, d / 2, F.walnut, 0.02);
      for (let i = 0; i < 4; i++)
        rb(g, w / 4 - 0.03, 0.46, 0.015, w / 8 + (i * w) / 4, 0.42, d + 0.005, F.oakDark, 0.01);
      legs4(g, w, d, 0.16, 0.07, F.black, 0.015);
    },
    dchair(g, w, d) {
      rb(g, w, 0.05, d * 0.8, w / 2, 0.46, d * 0.55, F.fabricDark, 0.02);
      legs4(g, w, d * 0.8, 0.44, 0.04, F.walnut, 0.016, 0, 0, d * 0.15);
      rb(g, w - 0.02, 0.5, 0.05, w / 2, 0.73, d * 0.17, F.fabricDark, 0.02);
    },
    shelf_unit(g, w, d) {
      for (const [x, z] of [
        [0.02, 0.02],
        [w - 0.02, 0.02],
        [0.02, d - 0.02],
        [w - 0.02, d - 0.02],
      ] as const)
        rb(g, 0.03, 2.1, 0.03, x, 1.05, z, F.black, 0.006);
      for (let s = 0; s < 5; s++) rb(g, w, 0.025, d, w / 2, 0.1 + s * 0.48, d / 2, F.oak, 0.004);
    },
    drill(g, w, d) {
      rb(g, 0.05, 0.11, 0.05, w / 2, 0.06, d / 2, F.black, 0.015);
      rb(g, 0.18, 0.07, 0.05, w / 2, 0.15, d / 2, F.green, 0.02);
    },
    tv(g, w, d) {
      rb(g, w, 0.72, 0.035, w / 2, 0.47, d / 2, F.blackGloss, 0.008);
      rb(g, w - 0.03, 0.69, 0.004, w / 2, 0.475, d / 2 + 0.018, F.screen, 0.002);
      rb(g, 0.36, 0.012, 0.2, w / 2, 0.006, d / 2, F.steel, 0.004);
      rb(g, 0.04, 0.1, 0.03, w / 2, 0.06, d / 2 - 0.02, F.steel, 0.008);
    },
    bookshelf(g, w, d) {
      const h = 2.0;
      const t = 0.025;
      rb(g, t, h, d, t / 2, h / 2, d / 2, F.oak, 0.006);
      rb(g, t, h, d, w - t / 2, h / 2, d / 2, F.oak, 0.006);
      rb(g, w, h, 0.01, w / 2, h / 2, 0.005, F.oakDark, 0);
      const books = [F.booksA, F.booksB, F.booksC, F.booksD, F.booksE, F.booksF];
      const book = (i: number) => books[i % 6] ?? F.booksA;
      for (let s = 0; s < 6; s++) {
        const y = 0.05 + (s * (h - 0.08)) / 5;
        rb(g, w - t * 2, t, d - 0.01, w / 2, y, d / 2, F.oak, 0.004);
        if (s === 5) continue;
        let x = t + 0.02;
        let i = s * 5;
        while (x < w - 0.12) {
          const bw = 0.025 + ((i * 7) % 5) * 0.008;
          const bh = 0.2 + ((i * 3) % 4) * 0.025;
          rb(g, bw, bh, d - 0.07, x + bw / 2, y + t / 2 + bh / 2, d / 2 + 0.02, book(i), 0.004);
          x += bw + 0.003;
          i++;
          if ((i * 11) % 13 === 0) {
            x += 0.04;
            const lean = rb(
              g,
              0.03,
              bh,
              d - 0.07,
              x,
              y + t / 2 + bh / 2 - 0.01,
              d / 2 + 0.02,
              book(i + 2),
              0.004,
            );
            lean.rotation.z = 0.25;
            x += 0.1;
          }
        }
      }
    },
    plant(g, w, d) {
      cy(g, 0.16, 0.12, 0.3, w / 2, 0.15, d / 2, F.terracotta);
      cy(g, 0.15, 0.15, 0.01, w / 2, 0.29, d / 2, F.soil);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const r = 0.09 + (i % 3) * 0.04;
        const l = sp(
          g,
          0.07,
          w / 2 + Math.cos(a) * r,
          0.5 + (i % 4) * 0.12,
          d / 2 + Math.sin(a) * r,
          i % 2 ? F.leaf : F.leaf2,
          1,
          3.2,
          0.5,
        );
        l.rotation.set(Math.cos(a) * 0.5, -a, Math.sin(a) * 0.5);
      }
    },
    lamp(g, w, d) {
      cy(g, 0.15, 0.16, 0.025, w / 2, 0.012, d / 2, F.black, 0, 0, 28);
      cy(g, 0.012, 0.012, 1.45, w / 2, 0.75, d / 2, F.chrome);
      cy(g, 0.17, 0.2, 0.3, w / 2, 1.5, d / 2, F.linen, 0, 0, 28, true);
    },
    counter(g, w, d) {
      rb(g, w, 0.08, d - 0.06, w / 2, 0.04, d / 2 - 0.03, F.black, 0.005);
      rb(g, w, 0.78, d - 0.04, w / 2, 0.47, d / 2 - 0.02, F.laminate, 0.01);
      const n = Math.max(2, Math.round(w / 0.6));
      for (let i = 0; i < n; i++) {
        const cw = w / n;
        rb(g, cw - 0.006, 0.74, 0.018, cw * (i + 0.5), 0.47, d - 0.04, F.white, 0.006);
        rb(g, 0.16, 0.012, 0.02, cw * (i + 0.5), 0.8, d - 0.02, F.steel, 0.005);
      }
      rb(g, w, 0.04, d, w / 2, 0.9, d / 2, F.stone, 0.008);
    },
    sink(g, w, d) {
      BUILD.counter?.(g, w, d);
      rb(g, 0.55, 0.012, 0.4, w / 2, 0.92, d / 2, F.steel, 0.02);
      rb(g, 0.5, 0.01, 0.35, w / 2, 0.915, d / 2, F.black, 0.02);
      cy(g, 0.015, 0.015, 0.28, w / 2, 1.06, 0.1, F.chrome);
      const s = tor(g, 0.08, 0.012, w / 2, 1.2, 0.18, F.chrome);
      s.rotation.set(0, Math.PI / 2, 0);
    },
    fridge(g, w, d) {
      rb(g, w, 1.86, d - 0.04, w / 2, 0.93, d / 2 - 0.02, F.appliance, 0.03);
      rb(g, w - 0.01, 0.006, 0.02, w / 2, 1.24, d - 0.03, F.steel, 0.002);
      rb(g, 0.025, 0.5, 0.04, w - 0.08, 1.52, d, F.chrome, 0.01);
      rb(g, 0.025, 0.6, 0.04, w - 0.08, 0.86, d, F.chrome, 0.01);
      rb(g, 0.12, 0.05, 0.005, w / 2, 1.6, d - 0.035, F.screen, 0.003);
    },
    coffee_machine(g, w, d) {
      rb(g, w, 0.33, d - 0.06, w / 2, 0.165, d / 2 - 0.03, F.black, 0.03);
      rb(g, w - 0.02, 0.2, 0.01, w / 2, 0.22, d - 0.055, F.steel, 0.006);
      rb(g, w - 0.08, 0.2, 0.1, w / 2, 0.39, 0.06, F.glass, 0.02);
      cy(g, 0.035, 0.035, 0.05, w / 2, 0.2, d - 0.03, F.chrome);
      rb(g, w - 0.04, 0.02, 0.12, w / 2, 0.02, d - 0.05, F.chrome, 0.006);
      cy(g, 0.03, 0.026, 0.06, w / 2, 0.06, d - 0.05, F.ceramic);
    },
    microwave(g, w, d) {
      rb(g, w, 0.29, d, w / 2, 0.145, d / 2, F.steel, 0.02);
      rb(g, w * 0.7, 0.23, 0.01, w * 0.37, 0.15, d + 0.003, F.blackGloss, 0.008);
      rb(g, w * 0.2, 0.23, 0.01, w * 0.86, 0.15, d + 0.003, F.black, 0.006);
    },
    dining(g, w, d) {
      rb(g, w, 0.04, d, w / 2, 0.735, d / 2, F.oak, 0.015);
      legs4(g, w, d, 0.715, 0.08, F.oak, 0.03, 0, 0, 0, 0.75);
    },
    bed(g, w, d) {
      rb(g, w, 0.22, d, w / 2, 0.2, d / 2, F.walnut, 0.02);
      legs4(g, w, d, 0.1, 0.06, F.walnut, 0.025);
      rb(g, w + 0.04, 1.0, 0.1, w / 2, 0.55, 0.05, F.headboard, 0.05);
      for (let i = 0; i < 4; i++)
        rb(g, 0.012, 0.8, 0.012, (w * (i + 1)) / 5, 0.6, 0.105, F.fabricDark, 0.004);
      rb(g, w - 0.06, 0.22, d - 0.1, w / 2, 0.42, d / 2 + 0.03, F.linen, 0.07);
      rb(g, w * 0.4, 0.13, 0.42, w * 0.28, 0.58, 0.32, F.pillow, 0.06);
      rb(g, w * 0.4, 0.13, 0.42, w * 0.72, 0.58, 0.32, F.pillow, 0.06);
      rb(g, w + 0.02, 0.1, d * 0.62, w / 2, 0.56, d * 0.66, F.duvet, 0.05);
      rb(g, w + 0.03, 0.04, 0.32, w / 2, 0.62, d * 0.38, F.duvet, 0.02);
      rb(g, w + 0.04, 0.03, 0.4, w / 2, 0.62, d * 0.86, F.fabricDark, 0.015);
    },
    wardrobe(g, w, d) {
      rb(g, w, 0.08, d - 0.04, w / 2, 0.04, d / 2, F.oakDark, 0.005);
      rb(g, w, 2.0, d, w / 2, 1.08, d / 2, F.oak, 0.015);
      for (const x of [w / 4, (3 * w) / 4])
        rb(g, w / 2 - 0.008, 1.94, 0.012, x, 1.08, d + 0.004, F.oak, 0.006);
      rb(g, 0.015, 0.45, 0.03, w / 2 - 0.05, 1.1, d + 0.02, F.brass, 0.006);
      rb(g, 0.015, 0.45, 0.03, w / 2 + 0.05, 1.1, d + 0.02, F.brass, 0.006);
    },
    table_lamp(g, w, d) {
      sp(g, 0.09, w / 2, 0.1, d / 2, F.ceramic, 1, 1.15, 1);
      cy(g, 0.008, 0.008, 0.12, w / 2, 0.24, d / 2, F.brass);
      cy(g, 0.1, 0.14, 0.17, w / 2, 0.36, d / 2, F.linen, 0, 0, 24, true);
    },
    desk(g, w, d) {
      rb(g, w, 0.03, d, w / 2, 0.725, d / 2, F.oak, 0.01);
      for (const x of [0.05, w - 0.05]) {
        rb(g, 0.04, 0.7, 0.04, x, 0.35, 0.06, F.black, 0.008);
        rb(g, 0.04, 0.7, 0.04, x, 0.35, d - 0.06, F.black, 0.008);
        rb(g, 0.04, 0.04, d - 0.08, x, 0.02, d / 2, F.black, 0.008);
      }
      rb(g, w - 0.1, 0.04, 0.02, w / 2, 0.68, 0.06, F.black, 0.006);
    },
    monitor(g, w, d) {
      rb(g, w, 0.37, 0.02, w / 2, 0.36, d / 2 + 0.03, F.black, 0.008);
      rb(g, w - 0.02, 0.35, 0.003, w / 2, 0.365, d / 2 + 0.041, F.screen, 0.002);
      rb(g, 0.06, 0.24, 0.03, w / 2, 0.15, d / 2 - 0.02, F.steel, 0.01);
      rb(g, 0.24, 0.012, 0.16, w / 2, 0.006, d / 2, F.steel, 0.006);
    },
    /** A monitor on an arm (#137): the screen and its mount plate, no stand. */
    monitor_on_arm(g, w, d) {
      rb(g, w, 0.37, 0.02, w / 2, 0.36, d / 2 + 0.03, F.black, 0.008);
      rb(g, w - 0.02, 0.35, 0.003, w / 2, 0.365, d / 2 + 0.041, F.screen, 0.002);
      rb(g, 0.12, 0.12, 0.012, w / 2, 0.36, d / 2 + 0.014, F.black, 0.004);
    },
    // ---- Monitor arms (#137): a clamp, a pole and the arms to the monitors' mount plates. The
    // monitors sit where the shape's mount says (map.ts): 22 cm in front, raised 8 cm.
    monitor_arm(g, w, d) {
      armBase(g, w, d, F);
      const at = [w / 2, 0.42, d / 2] as const;
      const elbow = [w / 2 + 0.09, 0.425, d / 2 + 0.11] as const;
      rod(g, at, elbow, 0.014, F.steel);
      rod(g, elbow, [w / 2, 0.44, d / 2 + 0.2], 0.012, F.steel);
      rb(g, 0.1, 0.1, 0.008, w / 2, 0.44, d / 2 + 0.226, F.black, 0.004);
    },
    dual_monitor_arm(g, w, d) {
      armBase(g, w, d, F);
      for (const s of [-0.32, 0.32]) {
        const elbow = [w / 2 + s * 0.6, 0.425, d / 2 + 0.08] as const;
        rod(g, [w / 2, 0.42, d / 2], elbow, 0.013, F.steel);
        rod(g, elbow, [w / 2 + s, 0.44, d / 2 + 0.2], 0.011, F.steel);
        rb(g, 0.1, 0.1, 0.008, w / 2 + s, 0.44, d / 2 + 0.226, F.black, 0.004);
      }
    },
    laptop(g, w, d) {
      rb(g, w, 0.012, d, w / 2, 0.006, d / 2, F.steel, 0.006);
      const lid = rb(g, w, 0.008, d, w / 2, 0.11, 0.02, F.steel, 0.004);
      lid.rotation.x = -1.28;
    },
    // ---- Everyday electronics (#130): each at its catalogue size, front towards +z ----------
    pc_tower(g, w, d) {
      for (const [x, z] of [
        [0.03, 0.04],
        [w - 0.03, 0.04],
        [0.03, d - 0.04],
        [w - 0.03, d - 0.04],
      ] as const)
        rb(g, 0.03, 0.02, 0.03, x, 0.01, z, F.rubber, 0.006);
      rb(g, w, 0.43, d, w / 2, 0.235, d / 2, F.black, 0.012);
      rb(g, w - 0.02, 0.41, 0.006, w / 2, 0.235, d + 0.002, F.blackGloss, 0.003);
      rb(g, 0.004, 0.33, d - 0.08, w + 0.0015, 0.25, d / 2, F.screen, 0.002);
      rb(g, 0.004, 0.3, 0.004, w - 0.03, 0.24, d + 0.006, F.glow, 0.001);
      cy(g, 0.009, 0.009, 0.006, w / 2, 0.41, d + 0.006, F.chrome, Math.PI / 2, 0, 16);
    },
    keyboard(g, w, d) {
      rb(g, w, 0.02, d, w / 2, 0.01, d / 2, F.black, 0.006);
      const n = Math.floor((w - 0.03) / 0.0235);
      const x0 = (w - n * 0.0235) / 2 + 0.0235 / 2;
      for (let r = 0; r < 5; r++) {
        const z = 0.022 + r * ((d - 0.044) / 4.6);
        if (r === 4) {
          rb(g, 0.12, 0.008, 0.017, w / 2, 0.024, z, F.keys, 0.003);
          continue;
        }
        for (let i = 0; i < n; i++)
          rb(g, 0.019, 0.008, 0.017, x0 + i * 0.0235, 0.024, z, F.keys, 0.003);
      }
    },
    mouse(g, w, d) {
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
        F.black,
      );
      body.scale.set(w / 2, 0.038, d / 2);
      body.position.set(w / 2, 0, d / 2);
      g.add(body);
      rb(g, 0.0015, 0.006, d * 0.36, w / 2, 0.033, d * 0.76, F.steel, 0);
      cy(g, 0.0065, 0.0065, 0.006, w / 2, 0.035, d * 0.68, F.steel, 0, Math.PI / 2, 16);
    },
    webcam(g, w, d) {
      const z = d * 0.55;
      rb(g, 0.05, 0.006, d, w / 2, 0.003, d / 2, F.black, 0.003);
      rb(g, 0.035, 0.04, 0.012, w / 2, 0.024, z - 0.008, F.black, 0.004);
      cy(g, 0.017, 0.017, w - 0.03, w / 2, 0.06, z, F.black, 0, Math.PI / 2, 20);
      sp(g, 0.017, 0.015, 0.06, z, F.black);
      sp(g, 0.017, w - 0.015, 0.06, z, F.black);
      cy(g, 0.01, 0.01, 0.004, w / 2, 0.06, z + 0.016, F.screen, Math.PI / 2, 0, 20);
      tor(g, 0.0105, 0.0016, w / 2, 0.06, z + 0.0175, F.chrome);
      sp(g, 0.0022, w / 2 + 0.026, 0.064, z + 0.015, F.green);
    },
    camera(g, w, d) {
      rb(g, w, 0.075, 0.045, w / 2, 0.0375, 0.035, F.black, 0.008);
      rb(g, 0.028, 0.072, 0.058, 0.016, 0.036, 0.043, F.rubber, 0.01);
      rb(g, 0.04, 0.025, 0.04, w / 2 + 0.008, 0.085, 0.035, F.black, 0.006);
      cy(g, 0.006, 0.006, 0.006, 0.02, 0.078, 0.04, F.chrome, 0, 0, 12);
      const x = w / 2 + 0.008;
      cy(g, 0.028, 0.028, 0.045, x, 0.038, d - 0.0225, F.black, Math.PI / 2, 0, 24);
      cy(g, 0.0295, 0.0295, 0.007, x, 0.038, d - 0.03, F.steel, Math.PI / 2, 0, 24);
      cy(g, 0.02, 0.02, 0.002, x, 0.038, d + 0.0005, F.screen, Math.PI / 2, 0, 24);
    },
    speaker(g, w, d) {
      rb(g, w, 0.27, d, w / 2, 0.135, d / 2, F.walnut, 0.01);
      rb(g, w - 0.006, 0.264, 0.004, w / 2, 0.135, d + 0.0005, F.black, 0.003);
      cy(g, 0.055, 0.055, 0.006, w / 2, 0.1, d + 0.003, F.mesh, Math.PI / 2, 0, 28);
      tor(g, 0.056, 0.004, w / 2, 0.1, d + 0.004, F.steel);
      sp(g, 0.018, w / 2, 0.1, d - 0.006, F.black, 1, 1, 0.6);
      cy(g, 0.02, 0.02, 0.005, w / 2, 0.21, d + 0.003, F.mesh, Math.PI / 2, 0, 20);
      sp(g, 0.011, w / 2, 0.21, d + 0.004, F.steel, 1, 1, 0.5);
    },
    floor_speaker(g, w, d) {
      rb(g, w + 0.03, 0.02, d + 0.03, w / 2, 0.01, d / 2, F.black, 0.004);
      rb(g, w, 0.97, d, w / 2, 0.505, d / 2, F.walnut, 0.01);
      rb(g, w - 0.006, 0.96, 0.004, w / 2, 0.505, d + 0.0005, F.black, 0.003);
      for (const y of [0.48, 0.68]) {
        cy(g, 0.07, 0.07, 0.006, w / 2, y, d + 0.003, F.mesh, Math.PI / 2, 0, 28);
        tor(g, 0.071, 0.005, w / 2, y, d + 0.004, F.steel);
        sp(g, 0.022, w / 2, y, d - 0.006, F.black, 1, 1, 0.6);
      }
      cy(g, 0.022, 0.022, 0.005, w / 2, 0.86, d + 0.003, F.mesh, Math.PI / 2, 0, 20);
      sp(g, 0.012, w / 2, 0.86, d + 0.004, F.steel, 1, 1, 0.5);
      cy(g, 0.024, 0.024, 0.004, w / 2, 0.2, d + 0.002, F.void, Math.PI / 2, 0, 20);
    },
    smart_speaker(g, w, d) {
      cy(g, w / 2, w / 2, 0.14, w / 2, 0.07, d / 2, F.fabricDark, 0, 0, 32);
      cy(g, w / 2 - 0.003, w / 2 - 0.003, 0.01, w / 2, 0.145, d / 2, F.black, 0, 0, 32);
      const ring = tor(g, w / 2 - 0.008, 0.0025, w / 2, 0.15, d / 2, F.glow);
      ring.rotation.x = Math.PI / 2;
    },
    soundbar(g, w, d) {
      for (const x of [0.12, w - 0.12])
        rb(g, 0.08, 0.005, d - 0.02, x, 0.0025, d / 2, F.rubber, 0.002);
      rb(g, w, 0.065, d, w / 2, 0.0375, d / 2, F.black, 0.025);
      rb(g, w - 0.05, 0.05, 0.004, w / 2, 0.0375, d + 0.0005, F.mesh, 0.01);
      sp(g, 0.003, w / 2, 0.012, d + 0.002, F.glow);
    },
    headphones(g, w, d) {
      for (const [x, cx] of [
        [0.016, 0.035],
        [w - 0.016, w - 0.035],
      ] as const) {
        cy(g, 0.045, 0.045, 0.03, x, 0.055, d / 2, F.black, 0, Math.PI / 2, 24);
        cy(g, 0.039, 0.039, 0.012, cx, 0.055, d / 2, F.fabricDark, 0, Math.PI / 2, 24);
      }
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(w / 2 - 0.016, 0.007, 8, 28, Math.PI),
        F.black,
      );
      band.position.set(w / 2, 0.1, d / 2);
      g.add(band);
      const pad = new THREE.Mesh(
        new THREE.TorusGeometry(w / 2 - 0.026, 0.009, 8, 20, Math.PI * 0.55),
        F.fabricDark,
      );
      pad.position.set(w / 2, 0.1, d / 2);
      pad.rotation.z = Math.PI * 0.225;
      g.add(pad);
      for (const x of [0.016, w - 0.016]) rb(g, 0.006, 0.03, 0.012, x, 0.1, d / 2, F.steel, 0.002);
    },
    /** Over-ear headphones with a boom microphone. */
    headset(g, w, d) {
      for (const [x, cx] of [
        [0.018, 0.04],
        [w - 0.018, w - 0.04],
      ] as const) {
        cy(g, 0.048, 0.048, 0.034, x, 0.058, d / 2, F.black, 0, Math.PI / 2, 24);
        cy(g, 0.042, 0.042, 0.014, cx, 0.058, d / 2, F.fabricDark, 0, Math.PI / 2, 24);
        const ring = tor(g, 0.036, 0.003, x + (x < w / 2 ? -0.0175 : 0.0175), 0.058, d / 2, F.red);
        ring.rotation.y = Math.PI / 2;
      }
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(w / 2 - 0.018, 0.009, 8, 28, Math.PI),
        F.black,
      );
      band.position.set(w / 2, 0.11, d / 2);
      g.add(band);
      for (const x of [0.018, w - 0.018])
        rb(g, 0.008, 0.035, 0.014, x, 0.11, d / 2, F.steel, 0.002);
      // The boom: from the left cup, forward and in towards the mouth.
      const tip = [0.06, 0.03, d - 0.004] as const;
      rod(g, [0.012, 0.045, d / 2 + 0.02], [0.03, 0.035, d - 0.01], 0.0035, F.black);
      rod(g, [0.03, 0.035, d - 0.01], tip, 0.0035, F.black);
      sp(g, 0.007, ...tip, F.mesh);
    },
    /** A charging case, lid shut, with two buds in front of it. */
    earbuds(g, w, d) {
      rb(g, 0.06, 0.022, 0.045, w / 2, 0.011, 0.0245, F.white, 0.01);
      rb(g, 0.058, 0.0012, 0.043, w / 2, 0.016, 0.0245, F.steel, 0);
      sp(g, 0.0022, w / 2, 0.012, 0.047, F.green);
      for (const s of [-1, 1]) {
        const x = w / 2 + s * 0.016;
        const z = d - 0.009;
        sp(g, 0.0085, x - s * 0.006, 0.0085, z, F.white, 1, 0.95, 1);
        sp(g, 0.004, x - s * 0.006, 0.0085, z + 0.006, F.black);
        cy(g, 0.0028, 0.0028, 0.02, x + s * 0.006, 0.004, z, F.white, 0, Math.PI / 2, 12);
      }
    },
    /** A Bluetooth speaker you carry: a fabric cylinder lying down, rubber ends. */
    portable_speaker(g, w, d) {
      const r = Math.min(d, 0.07) / 2 - 0.001;
      cy(g, r, r, w - 0.016, w / 2, r, d / 2, F.fabricBlue, 0, Math.PI / 2, 28);
      for (const x of [0.004, w - 0.004]) {
        cy(g, r + 0.001, r + 0.001, 0.008, x, r, d / 2, F.rubber, 0, Math.PI / 2, 28);
        cy(
          g,
          r * 0.6,
          r * 0.6,
          0.002,
          x + (x < w / 2 ? -0.004 : 0.004),
          r,
          d / 2,
          F.black,
          0,
          Math.PI / 2,
          24,
        );
      }
      for (let i = -1; i <= 1; i++)
        rb(g, 0.012, 0.004, 0.012, w / 2 + i * 0.018, 2 * r, d / 2, F.rubber, 0.003);
      rb(g, 0.05, 0.004, 0.006, w / 2, 0.002, d / 2, F.rubber, 0.002);
    },
    /** A party speaker: a tall cabinet, two woofers with a light ring, a handle on top. */
    boombox(g, w, d) {
      for (const x of [0.04, w - 0.04])
        for (const z of [0.04, d - 0.04])
          cy(g, 0.015, 0.015, 0.012, x, 0.006, z, F.rubber, 0, 0, 12);
      rb(g, w, 0.48, d, w / 2, 0.252, d / 2, F.black, 0.03);
      for (const [y, r] of [
        [0.165, 0.12],
        [0.38, 0.075],
      ] as const) {
        cy(g, r, r, 0.008, w / 2, y, d + 0.001, F.mesh, Math.PI / 2, 0, 32);
        const ring = tor(g, r + 0.008, 0.005, w / 2, y, d + 0.004, F.glow);
        ring.rotation.x = 0;
        sp(g, r * 0.3, w / 2, y, d - 0.005, F.black, 1, 1, 0.4);
      }
      for (const x of [w / 2 - 0.1, w / 2 + 0.1])
        rb(g, 0.03, 0.05, 0.04, x, 0.515, d / 2, F.black, 0.01);
      rb(g, 0.24, 0.024, 0.045, w / 2, 0.536, d / 2, F.rubber, 0.01);
      rb(g, 0.1, 0.004, 0.05, w / 2, 0.493, d / 2 - 0.05, F.keys, 0.002);
    },
    router(g, w, d) {
      for (const x of [0.03, w - 0.03])
        rb(g, 0.03, 0.006, d - 0.03, x, 0.003, d / 2, F.rubber, 0.002);
      rb(g, w, 0.034, d, w / 2, 0.023, d / 2, F.blackGloss, 0.012);
      for (let i = 0; i < 5; i++) sp(g, 0.0028, w * 0.3 + i * 0.022, 0.026, d + 0.0005, F.green);
      for (const [x, tilt] of [
        [0.03, 0.1],
        [0.095, 0.03],
        [w - 0.095, -0.03],
        [w - 0.03, -0.1],
      ] as const) {
        const a = rb(g, 0.012, 0.16, 0.007, x, 0.115, 0.012, F.black, 0.004);
        a.rotation.z = tilt;
      }
    },
    printer(g, w, d) {
      const body = d - 0.04;
      rb(g, w, 0.17, body, w / 2, 0.085, body / 2, F.appliance, 0.012);
      rb(g, w, 0.004, body, w / 2, 0.172, body / 2, F.black, 0.002);
      rb(g, w - 0.01, 0.024, body - 0.01, w / 2, 0.186, body / 2, F.appliance, 0.008);
      rb(g, w * 0.62, 0.03, 0.004, w / 2, 0.075, body + 0.0005, F.void, 0.003);
      rb(g, w * 0.56, 0.006, 0.06, w / 2, 0.05, body + 0.026, F.black, 0.003);
      rb(g, w * 0.5, 0.003, 0.055, w / 2, 0.055, body + 0.022, F.white, 0.001);
      const panel = rb(g, 0.1, 0.035, 0.008, w * 0.8, 0.14, body + 0.004, F.black, 0.004);
      panel.rotation.x = -0.35;
      rb(g, 0.06, 0.022, 0.002, w * 0.8, 0.142, body + 0.009, F.screenLit, 0.001).rotation.x =
        -0.35;
    },
    console(g, w, d) {
      for (const x of [0.04, w - 0.04])
        rb(g, 0.04, 0.006, d - 0.04, x, 0.003, d / 2, F.rubber, 0.002);
      rb(g, w, 0.05, d, w / 2, 0.031, d / 2, F.black, 0.01);
      rb(g, w + 0.006, 0.014, d + 0.006, w / 2, 0.062, d / 2, F.white, 0.007);
      rb(g, w * 0.45, 0.004, 0.002, w * 0.38, 0.03, d + 0.0005, F.void, 0);
      sp(g, 0.003, w * 0.86, 0.03, d + 0.001, F.glow);
    },
    controller(g, w, d) {
      for (const s of [-1, 1]) {
        const grip = rb(g, 0.045, 0.028, 0.075, w / 2 + s * 0.052, 0.016, d * 0.56, F.black, 0.013);
        grip.rotation.y = s * 0.35;
      }
      rb(g, w * 0.66, 0.03, d * 0.62, w / 2, 0.018, d * 0.42, F.black, 0.012);
      for (const x of [w * 0.38, w * 0.62]) {
        cy(g, 0.006, 0.006, 0.01, x, 0.036, d * 0.6, F.black, 0, 0, 12);
        cy(g, 0.01, 0.01, 0.004, x, 0.042, d * 0.6, F.rubber, 0, 0, 16);
      }
      const bx = w * 0.7;
      const bz = d * 0.36;
      for (const [dx, dz, m] of [
        [0, -0.01, F.green],
        [0.01, 0, F.red],
        [0, 0.01, F.glow],
        [-0.01, 0, F.chrome],
      ] as const)
        sp(g, 0.0042, bx + dx, 0.034, bz + dz, m);
      rb(g, 0.022, 0.004, 0.007, w * 0.3, 0.034, bz, F.keys, 0.001);
      rb(g, 0.007, 0.004, 0.022, w * 0.3, 0.034, bz, F.keys, 0.001);
    },
    phone(g, w, d) {
      rb(g, w, 0.008, d, w / 2, 0.004, d / 2, F.steel, 0.008);
      rb(g, w - 0.005, 0.001, d - 0.006, w / 2, 0.0085, d / 2, F.screenLit, 0);
      rb(g, 0.02, 0.0012, 0.006, w / 2, 0.0092, 0.01, F.black, 0);
    },
    tablet(g, w, d) {
      rb(g, w, 0.007, d, w / 2, 0.0035, d / 2, F.steel, 0.008);
      rb(g, w - 0.016, 0.001, d - 0.016, w / 2, 0.0075, d / 2, F.screenLit, 0);
    },
    power_strip(g, w, d) {
      rb(g, w, 0.034, d, w / 2, 0.017, d / 2, F.white, 0.01);
      const n = 4;
      const step = (w - 0.07) / n;
      for (let i = 0; i < n; i++) {
        const x = 0.02 + step * (i + 0.5);
        cy(g, 0.017, 0.017, 0.003, x, 0.0345, d / 2, F.appliance, 0, 0, 20);
        for (const dx of [-0.0065, 0.0065])
          cy(g, 0.0022, 0.0022, 0.002, x + dx, 0.0365, d / 2, F.black, 0, 0, 8);
      }
      rb(g, 0.022, 0.006, 0.03, w - 0.025, 0.036, d / 2, F.redLight, 0.003);
    },
    external_drive(g, w, d) {
      rb(g, w, 0.017, d, w / 2, 0.0085, d / 2, F.black, 0.006);
      rb(g, w - 0.012, 0.002, d - 0.012, w / 2, 0.0175, d / 2, F.blackGloss, 0.001);
      sp(g, 0.0016, w / 2, 0.009, d + 0.0002, F.glow);
      rb(g, 0.012, 0.004, 0.002, w / 2, 0.008, -0.0005, F.void, 0);
    },
    // ---- Homelab gear (#171): each at its catalogue size, front towards +z -----------------------
    /** A mini PC the size of a NUC: a low rounded box, a power light and two USB ports. */
    mini_pc(g, w, d) {
      rb(g, w, 0.048, d, w / 2, 0.024, d / 2, F.steel, 0.01);
      rb(g, w - 0.006, 0.004, d - 0.006, w / 2, 0.049, d / 2, F.black, 0.003);
      sp(g, 0.0022, w * 0.82, 0.03, d + 0.0005, F.glow);
      for (const x of [w * 0.25, w * 0.42])
        rb(g, 0.013, 0.006, 0.002, x, 0.022, d + 0.0005, F.void, 0);
    },
    /** A four-bay NAS: a dark body, four drive trays behind its front and a row of lights. */
    nas(g, w, d) {
      rb(g, w, 0.165, d, w / 2, 0.0825, d / 2, F.black, 0.01);
      const bay = (w - 0.03) / 4;
      for (let i = 0; i < 4; i++) {
        const x = 0.015 + bay * (i + 0.5);
        rb(g, bay - 0.006, 0.13, 0.004, x, 0.08, d + 0.001, F.keys, 0.002);
        sp(g, 0.0022, x, 0.152, d + 0.001, F.green);
      }
    },
    /** A Raspberry Pi in its case: red below, white above, the ports on its sides. */
    sbc(g, w, d) {
      rb(g, w, 0.016, d, w / 2, 0.008, d / 2, F.red, 0.006);
      rb(g, w, 0.013, d, w / 2, 0.0225, d / 2, F.white, 0.006);
      for (let i = 0; i < 3; i++)
        rb(g, 0.002, 0.012, 0.014, w + 0.0005, 0.012, 0.012 + i * 0.019, F.chrome, 0);
      for (const x of [0.02, 0.04, 0.06]) rb(g, 0.012, 0.004, 0.002, x, 0.01, -0.0005, F.void, 0);
    },
    /** A 1U 24-port switch: two rows of ports and their lights. */
    network_switch(g, w, d) {
      rb(g, w, 0.042, d, w / 2, 0.021, d / 2, F.steel, 0.004);
      rb(g, w - 0.01, 0.034, 0.003, w / 2, 0.021, d + 0.0005, F.black, 0.002);
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < 12; i++) {
          const x = 0.08 + i * 0.022;
          rb(g, 0.014, 0.011, 0.002, x, 0.013 + row * 0.015, d + 0.002, F.void, 0);
          sp(g, 0.0015, x + 0.006, 0.02 + row * 0.015 - 0.003, d + 0.002, F.green);
        }
      sp(g, 0.0025, 0.03, 0.021, d + 0.002, F.glow);
    },
    /** A 1U patch panel with its rack ears: a shallow box, 24 white keystone ports. */
    patch_panel(g, w, d) {
      rb(g, w, 0.044, 0.004, w / 2, 0.022, d - 0.002, F.black, 0.002);
      rb(g, w - 0.04, 0.04, d - 0.004, w / 2, 0.022, (d - 0.004) / 2, F.black, 0.003);
      for (let i = 0; i < 24; i++)
        rb(g, 0.011, 0.012, 0.002, w / 2 - 0.19 + (i * 0.38) / 23, 0.02, d + 0.0005, F.label, 0);
      for (const x of [0.01, w - 0.01])
        cy(g, 0.0035, 0.0035, 0.002, x, 0.022, d + 0.0005, F.chrome, Math.PI / 2, 0, 10);
    },
    /** A tower UPS: a dark box, a small lit screen and the power button on its front. */
    ups(g, w, d) {
      rb(g, w, 0.235, d, w / 2, 0.1175, d / 2, F.black, 0.012);
      rb(g, w - 0.02, 0.05, 0.003, w / 2, 0.18, d + 0.0005, F.screenLit, 0.002);
      cy(g, 0.009, 0.009, 0.004, w / 2, 0.13, d + 0.002, F.chrome, Math.PI / 2, 0, 16);
      sp(g, 0.002, w / 2, 0.11, d + 0.002, F.green);
    },
    rack_24u(g) {
      rack(g, 'rack_24u', F);
    },
    rack_42u(g) {
      rack(g, 'rack_42u', F);
    },
    /** Wall racks hang with their back on the wall (#138, #171). */
    rack_wall_6u(g) {
      rack(g, 'rack_wall_6u', F);
    },
    rack_wall_12u(g) {
      rack(g, 'rack_wall_12u', F);
    },
    /** A small gadget (D249): a dark rounded body, a lens and a status light on its front. */
    device(g, w, d) {
      rb(g, w, 0.085, d, w / 2, 0.0425, d / 2, F.black, 0.025);
      rb(g, w - 0.03, 0.006, d - 0.03, w / 2, 0.088, d / 2, F.blackGloss, 0.003);
      cy(g, 0.022, 0.022, 0.012, w / 2, 0.045, d + 0.003, F.screen, Math.PI / 2, 0, 20);
      sp(g, 0.006, w - 0.035, 0.065, d + 0.002, F.green);
    },
    chair(g, w, d) {
      const cx = w / 2;
      const cz = d / 2;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const arm = rb(
          g,
          0.3,
          0.03,
          0.04,
          cx + Math.cos(a) * 0.15,
          0.06,
          cz + Math.sin(a) * 0.15,
          F.black,
          0.01,
        );
        arm.rotation.y = -a;
        sp(g, 0.028, cx + Math.cos(a) * 0.29, 0.028, cz + Math.sin(a) * 0.29, F.black);
      }
      cy(g, 0.025, 0.025, 0.36, cx, 0.26, cz, F.chrome);
      rb(g, 0.5, 0.08, 0.48, cx, 0.47, cz + 0.02, F.black, 0.04);
      const back = rb(g, 0.46, 0.55, 0.05, cx, 0.82, cz - 0.21, F.mesh, 0.05);
      back.rotation.x = -0.12;
      for (const x of [cx - 0.26, cx + 0.26]) {
        rb(g, 0.04, 0.2, 0.04, x, 0.6, cz, F.black, 0.01);
        rb(g, 0.06, 0.03, 0.26, x, 0.71, cz, F.black, 0.012);
      }
    },
    cabinet(g, w, d) {
      rb(g, w, 1.32, d, w / 2, 0.66, d / 2, F.steel, 0.012);
      for (let i = 0; i < 4; i++) {
        rb(g, w - 0.03, 0.3, 0.01, w / 2, 0.17 + i * 0.32, d + 0.004, F.steel, 0.006);
        rb(g, 0.12, 0.02, 0.025, w / 2, 0.25 + i * 0.32, d + 0.018, F.chrome, 0.006);
        rb(g, 0.07, 0.03, 0.003, w / 2, 0.21 + i * 0.32, d + 0.01, F.label, 0.001);
      }
    },
    box(g, w, d) {
      rb(g, w, 0.34, d, w / 2, 0.17, d / 2, F.carton, 0.01);
      rb(g, w + 0.004, 0.005, 0.07, w / 2, 0.34, d / 2, F.tape, 0.001);
      rb(g, 0.14, 0.035, 0.004, w / 2, 0.24, d + 0.002, F.tape, 0.002);
    },
    /**
     * A large L-shaped corner sofa (#571): three seats along its back and a chaise on its right
     * coming forward, on a base with short black legs, a back the full width, an arm at each
     * end and soft cushions against the back.
     */
    corner_sofa(g, w, d) {
      const seat = 0.95;
      const arm = 0.2;
      const back = 0.22;
      const cx = w - seat;
      for (const [x, z] of [
        [0.08, 0.08],
        [0.08, seat - 0.08],
        [cx, seat - 0.08],
        [cx + 0.08, d - 0.08],
        [w - 0.08, d - 0.08],
        [w - 0.08, 0.08],
      ] as const)
        cy(g, 0.022, 0.018, 0.1, x, 0.05, z, F.black, 0, 0, 10);
      rb(g, cx, 0.22, seat, cx / 2, 0.21, seat / 2, F.fabricDark, 0.04);
      rb(g, seat, 0.22, d, cx + seat / 2, 0.21, d / 2, F.fabricDark, 0.04);
      rb(g, w, 0.53, back, w / 2, 0.585, back / 2, F.fabricDark, 0.06);
      rb(g, arm, 0.38, seat, arm / 2, 0.47, seat / 2, F.fabricDark, 0.07);
      rb(g, arm, 0.3, d - back, w - arm / 2, 0.43, back + (d - back) / 2, F.fabricDark, 0.07);
      const sw = (cx - arm) / 2;
      for (let i = 0; i < 2; i++)
        rb(
          g,
          sw - 0.02,
          0.15,
          seat - back - 0.02,
          arm + sw * (i + 0.5),
          0.395,
          back + (seat - back) / 2,
          F.fabric,
          0.06,
        );
      rb(
        g,
        seat - arm - 0.02,
        0.15,
        d - back - 0.02,
        cx + (seat - arm) / 2,
        0.395,
        back + (d - back) / 2,
        F.fabric,
        0.06,
      );
      const n = 3;
      const bw = (w - arm * 2) / n;
      for (let i = 0; i < n; i++) {
        const c = rb(
          g,
          bw - 0.04,
          0.42,
          0.18,
          arm + bw * (i + 0.5),
          0.63,
          back + 0.08,
          F.cushion,
          0.08,
        );
        c.rotation.x = -0.14;
      }
    },
    /**
     * A freestanding cooker (#570): a white oven on a drawer, its black glass door with a chrome
     * handle, the knobs along the top of its front, and a black glass hob with four rings.
     */
    oven(g, w, d) {
      const h = 0.9;
      rb(g, w - 0.02, 0.06, d - 0.06, w / 2, 0.03, d / 2 - 0.03, F.black, 0.004);
      rb(g, w, h - 0.07, d - 0.02, w / 2, 0.06 + (h - 0.07) / 2, d / 2 - 0.01, F.appliance, 0.012);
      rb(g, w - 0.04, 0.12, 0.012, w / 2, 0.13, d - 0.014, F.white, 0.004);
      rb(g, w * 0.5, 0.014, 0.02, w / 2, 0.17, d - 0.002, F.chrome, 0.006);
      rb(g, w - 0.04, 0.5, 0.012, w / 2, 0.47, d - 0.014, F.blackGloss, 0.008);
      rb(g, w - 0.18, 0.3, 0.004, w / 2, 0.45, d - 0.007, F.screen, 0.004);
      cy(g, 0.012, 0.012, w - 0.1, w / 2, 0.69, d + 0.025, F.chrome, 0, Math.PI / 2, 12);
      for (const x of [0.05, w - 0.05])
        rb(g, 0.02, 0.02, 0.04, x, 0.69, d + 0.005, F.chrome, 0.006);
      rb(g, w - 0.02, 0.1, 0.012, w / 2, 0.78, d - 0.014, F.appliance, 0.004);
      for (const x of [0.08, 0.17, 0.26, 0.35, 0.44])
        cy(g, 0.018, 0.018, 0.022, x * (w / 0.6), 0.78, d - 0.002, F.chrome, Math.PI / 2, 0, 16);
      rb(g, 0.08, 0.035, 0.004, w - 0.08, 0.78, d - 0.006, F.screen, 0.002);
      rb(g, w, 0.012, d - 0.02, w / 2, h - 0.006, d / 2 - 0.01, F.blackGloss, 0.004);
      for (const [x, z, r] of [
        [0.17, 0.17, 0.09],
        [0.43, 0.16, 0.07],
        [0.16, 0.42, 0.07],
        [0.43, 0.41, 0.09],
      ] as const) {
        const ring = tor(
          g,
          r * (w / 0.6),
          0.005,
          x * (w / 0.6),
          h + 0.001,
          z * ((d - 0.02) / 0.58),
          F.steel,
        );
        ring.rotation.x = Math.PI / 2;
      }
    },
    /**
     * A cordless stick vacuum standing on its floor head (#568): the head with its brush, a long
     * wand, and at the top the motor, the clear bin and the handle with its battery.
     */
    stick_vacuum(g, w, d) {
      const x = w / 2;
      rb(g, w, 0.05, 0.1, x, 0.03, d - 0.06, F.graphite, 0.015);
      cy(g, 0.022, 0.022, w - 0.03, x, 0.025, d - 0.012, F.violet, 0, Math.PI / 2, 12);
      rb(g, 0.06, 0.05, 0.06, x, 0.07, d - 0.08, F.graphite, 0.015);
      rod(g, [x, 0.08, d - 0.09], [x, 0.78, 0.1], 0.017, F.violet);
      const top: readonly [number, number, number] = [x, 0.78, 0.1];
      const bin = cy(g, 0.05, 0.05, 0.2, x, top[1] + 0.06, top[2] + 0.03, F.glass, -0.5, 0, 20);
      bin.rotation.x = -0.5;
      cy(g, 0.03, 0.03, 0.18, x, top[1] + 0.07, top[2] + 0.03, F.violet, -0.5, 0, 16);
      cy(g, 0.055, 0.05, 0.12, x, top[1] + 0.2, top[2] - 0.03, F.graphite, -0.5, 0, 20);
      rod(
        g,
        [x, top[1] + 0.25, top[2] - 0.06],
        [x, top[1] + 0.36, top[2] - 0.08],
        0.02,
        F.graphite,
      );
      rb(g, 0.06, 0.12, 0.05, x, top[1] + 0.3, 0.025, F.black, 0.015);
      rod(g, [x, top[1] + 0.36, top[2] - 0.08], [x, top[1] + 0.33, 0.03], 0.016, F.graphite);
    },
    /**
     * A guitar on a floor stand (#566), leaning back a little: the stand's black legs splay on
     * the floor, a padded yoke holds the body and a post holds the neck.
     */
    guitar(g, w, d) {
      const tilt = 0.18;
      const gz = d * 0.64;
      const gy = 0.085;
      const guitar = guitarAt(F);
      guitar.position.set(w / 2, gy, gz);
      guitar.rotation.x = -tilt;
      g.add(guitar);
      const legs = [
        [0.02, d - 0.02],
        [w - 0.02, d - 0.02],
        [w / 2, 0.02],
      ] as const;
      const hub: readonly [number, number, number] = [w / 2, 0.16, gz - 0.06];
      for (const [x, z] of legs) {
        rod(g, [x, 0.01, z], hub, 0.009, F.black);
        cy(g, 0.016, 0.016, 0.012, x, 0.006, z, F.rubber, 0, 0, 10);
      }
      for (const x of [w / 2 - 0.13, w / 2 + 0.13]) {
        rod(g, hub, [x, gy - 0.005, gz + 0.03], 0.008, F.black);
        rb(g, 0.04, 0.03, 0.05, x, gy, gz + 0.03, F.rubber, 0.01);
      }
      const neck: readonly [number, number, number] = [
        w / 2,
        0.6,
        gz - 0.6 * Math.tan(tilt) - 0.04,
      ];
      rod(g, hub, neck, 0.009, F.black);
      rb(g, 0.08, 0.025, 0.03, w / 2, neck[1], neck[2], F.rubber, 0.01);
    },
    /** An aquarium (#567): a black base and rim, water to just under the rim over gravel, with
     * plants and two fish in it, and a black lid over the back half of its top. */
    aquarium(g, w, d) {
      const h = 0.4;
      const base = 0.025;
      const rim = 0.018;
      const inner = h - base - rim;
      rb(g, w, base, d, w / 2, base / 2, d / 2, F.blackGloss, 0.004);
      for (const z of [0.008, d - 0.008])
        rb(g, w, rim, 0.016, w / 2, h - rim / 2, z, F.blackGloss, 0.003);
      for (const x of [0.008, w - 0.008])
        rb(g, 0.016, rim, d, x, h - rim / 2, d / 2, F.blackGloss, 0.003);
      rb(g, w - 0.01, 0.022, d * 0.45, w / 2, h - 0.005, d * 0.225 + 0.004, F.blackGloss, 0.006);
      rb(g, w - 0.03, 0.05, d - 0.03, w / 2, base + 0.025, d / 2, F.gravel, 0.01);
      const water = inner - 0.03;
      // Glass above the water line; below it the water is what shows.
      rb(
        g,
        w - 0.004,
        inner - water,
        d - 0.004,
        w / 2,
        base + water + (inner - water) / 2,
        d / 2,
        F.glass,
        0.002,
      );
      rb(g, w - 0.004, water, d - 0.004, w / 2, base + water / 2, d / 2, F.water, 0.002);
      for (const [x, z, k] of [
        [0.09, 0.12, 1.1],
        [0.17, 0.1, 0.75],
        [w - 0.1, 0.14, 0.95],
      ] as const)
        for (const lean of [-0.3, 0, 0.3]) {
          const leaf = cy(
            g,
            0.005,
            0.016,
            0.24 * k,
            x,
            base + 0.05 + 0.12 * k,
            z,
            F.leaf2,
            0,
            lean,
            6,
          );
          leaf.position.x += Math.sin(lean) * 0.1 * k;
        }
      for (const [x, y, z, dir] of [
        [w * 0.4, 0.24, d - 0.06, 1],
        [w * 0.68, 0.16, d - 0.08, -1],
      ] as const) {
        sp(g, 0.032, x, y, z, F.fish, 1.6, 1, 0.45);
        const tail = cy(
          g,
          0.02,
          0.002,
          0.03,
          x - dir * 0.055,
          y,
          z,
          F.fish,
          0,
          (dir * Math.PI) / 2,
          6,
        );
        tail.scale.z = 0.35;
      }
    },
    /** A guitar on the wall (#566), hung by its head from a hanger on a black plate wider than the
     * head, so the hanger shows. */
    wall_guitar(g, w) {
      const guitar = guitarAt(F);
      guitar.position.set(w / 2, 0, 0.065);
      g.add(guitar);
      rb(g, 0.13, 0.12, 0.018, w / 2, GUITAR_L - 0.02, 0.009, F.black, 0.004);
      rod(g, [w / 2, GUITAR_L - 0.04, 0.018], [w / 2, GUITAR_L - 0.04, 0.06], 0.008, F.black);
      for (const x of [w / 2 - 0.035, w / 2 + 0.035])
        rod(g, [x, GUITAR_L - 0.065, 0.06], [x, GUITAR_L - 0.02, 0.07], 0.007, F.rubber);
      rb(g, 0.09, 0.012, 0.012, w / 2, GUITAR_L - 0.065, 0.06, F.black, 0.004);
    },
    washer(g, w, d) {
      rb(g, w, 0.85, d, w / 2, 0.425, d / 2, F.appliance, 0.03);
      tor(g, 0.19, 0.025, w / 2, 0.42, d + 0.01, F.chrome);
      cy(g, 0.17, 0.17, 0.02, w / 2, 0.42, d + 0.005, F.glass, Math.PI / 2, 0, 28);
      rb(g, 0.2, 0.08, 0.01, 0.15, 0.76, d + 0.004, F.white, 0.008);
      cy(g, 0.035, 0.035, 0.03, w - 0.12, 0.76, d + 0.01, F.chrome, Math.PI / 2);
    },
    /**
     * A freestanding dishwasher (#648): a white body on a recessed plinth under its worktop, a
     * steel door with a chrome bar handle along its top, and above the door the control panel
     * with its buttons, a display and a lit light.
     */
    dishwasher(g, w, d) {
      const h = 0.87;
      const k = w / 0.6;
      rb(g, w - 0.02, 0.08, d - 0.06, w / 2, 0.04, (d - 0.06) / 2, F.black, 0.004);
      rb(g, w, h - 0.1, d - 0.02, w / 2, 0.08 + (h - 0.1) / 2, (d - 0.02) / 2, F.appliance, 0.01);
      rb(g, w, 0.02, d, w / 2, h - 0.01, d / 2, F.white, 0.004);
      rb(g, w - 0.01, 0.66, 0.012, w / 2, 0.415, d - 0.014, F.steel, 0.006);
      rb(g, w - 0.01, 0.09, 0.012, w / 2, 0.795, d - 0.014, F.graphite, 0.004);
      rb(g, 0.1, 0.03, 0.003, w * 0.7, 0.795, d - 0.007, F.screen, 0.002);
      for (const x of [0.08, 0.14, 0.2, 0.26])
        cy(g, 0.01, 0.01, 0.006, x * k, 0.795, d - 0.006, F.chrome, Math.PI / 2, 0, 12);
      sp(g, 0.004, w * 0.86, 0.795, d - 0.006, F.glow);
      cy(g, 0.01, 0.01, w - 0.16, w / 2, 0.7, d + 0.018, F.chrome, 0, Math.PI / 2, 12);
      for (const x of [0.09, w - 0.09])
        rb(g, 0.02, 0.02, 0.026, x, 0.7, d + 0.005, F.chrome, 0.006);
    },
    /**
     * A water purifier on the floor (#443): a dark cabinet on a recessed plinth with a brass band,
     * a glass top with its buttons along the front edge, and at the back a panel with a lit
     * display, the tap under it and a brass handle on top.
     */
    water_purifier(g, w, d) {
      const top = 1.088;
      rb(g, w - 0.02, 0.03, d - 0.03, w / 2, 0.015, (d - 0.03) / 2, F.black, 0);
      rb(g, w, top - 0.03, d, w / 2, (top + 0.03) / 2, d / 2, F.graphite, 0.012);
      rb(g, w - 0.01, 0.027, 0.004, w / 2, 0.62, d + 0.002, F.brass, 0.002);
      rb(g, w, 0.012, d, w / 2, top + 0.006, d / 2, F.blackGloss, 0.004);
      rb(g, w - 0.08, 0.02, 0.003, w / 2, top - 0.022, d + 0.0015, F.screen, 0.002);
      for (const k of [-1, 0, 1]) sp(g, 0.003, w / 2 + k * 0.03, top - 0.022, d + 0.003, F.glow);
      const panel = 0.18;
      const py = top + 0.012 + panel / 2;
      rb(g, w - 0.02, panel, 0.05, w / 2, py, 0.04, F.graphite, 0.01);
      rb(g, 0.08, 0.035, 0.003, w / 2, py + 0.05, 0.0665, F.screenLit, 0.002);
      cy(g, 0.008, 0.008, 0.04, w / 2, py - 0.06, 0.085, F.chrome, Math.PI / 2);
      cy(g, 0.006, 0.006, 0.03, w / 2, py - 0.075, 0.1, F.chrome);
      rb(g, w * 0.55, 0.014, 0.045, w * 0.6, top + 0.012 + panel + 0.003, 0.04, F.brass, 0.006);
    },
    workbench(g, w, d) {
      rb(g, w, 0.06, d, w / 2, 0.89, d / 2, F.butcher, 0.01);
      for (const x of [0.06, w - 0.06])
        for (const z of [0.06, d - 0.06]) rb(g, 0.05, 0.86, 0.05, x, 0.43, z, F.steel, 0.006);
      rb(g, w - 0.12, 0.02, d - 0.12, w / 2, 0.22, d / 2, F.steel, 0.004);
    },
    // ---- On a wall (#138): each drawn with its back on the wall at z = 0, its base at y = 0. The
    // map hangs it at its height (layout.ts baseOf).
    /** A pegboard: things hang from its hooks (map.ts), so it draws only the board and its frame. */
    tool_wall(g, w, d) {
      const h = 0.6;
      rb(g, w, h, 0.012, w / 2, h / 2, d - 0.006, F.pegboard, 0.002);
      for (const y of [0.012, h - 0.012]) rb(g, w, 0.024, d, w / 2, y, d / 2, F.oakDark, 0.004);
      for (const x of [0.012, w - 0.012]) rb(g, 0.024, h, d, x, h / 2, d / 2, F.oakDark, 0.004);
    },
    /** A flat TV on a wall bracket. */
    wall_tv(g, w, d) {
      const h = 0.71;
      rb(g, 0.4, 0.3, 0.025, w / 2, h / 2, 0.0125, F.black, 0.004);
      rb(g, w, h, 0.03, w / 2, h / 2, d - 0.015, F.blackGloss, 0.008);
      rb(g, w - 0.03, h - 0.03, 0.004, w / 2, h / 2 + 0.004, d + 0.001, F.screen, 0.002);
    },
    /** A floating shelf. */
    wall_shelf(g, w, d) {
      rb(g, w, 0.04, d, w / 2, 0.02, d / 2, F.oak, 0.006);
    },
    /** A kitchen wall cabinet: two doors, the handles low, where a hand reaches up to them. */
    wall_cabinet(g, w, d) {
      const h = 0.7;
      rb(g, w, h, d - 0.02, w / 2, h / 2, (d - 0.02) / 2, F.laminate, 0.006);
      for (const side of [-1, 1]) {
        rb(g, w / 2 - 0.01, h - 0.02, 0.018, w / 2 + (side * w) / 4, h / 2, d - 0.009, F.white);
        // The handle near the doors' meeting edge.
        rb(g, 0.11, 0.012, 0.012, w / 2 + side * 0.06, 0.07, d + 0.006, F.chrome, 0.004);
      }
    },
    /** A framed picture: a hill over the sea, and the sun, on a pale sky. */
    picture(g, w, d) {
      const h = 0.5;
      rb(g, w, h, d - 0.005, w / 2, h / 2, (d - 0.005) / 2, F.walnut, 0.006);
      rb(g, w - 0.08, h - 0.08, 0.004, w / 2, h / 2, d - 0.003, F.linen, 0.001);
      // The hill is a disc whose lower half the sea hides.
      cy(g, 0.12, 0.12, 0.003, w * 0.38, 0.16, d - 0.0015, F.leaf2, Math.PI / 2, 0, 28);
      rb(g, w - 0.08, 0.12, 0.004, w / 2, 0.1, d - 0.001, F.booksB, 0.001);
      cy(g, 0.04, 0.04, 0.003, w * 0.72, 0.34, d - 0.0015, F.tape, Math.PI / 2, 0, 20);
    },
    /** A round wall clock at ten past ten. */
    clock(g, w, d) {
      const r = w / 2;
      cy(g, r, r, d - 0.01, r, r, (d - 0.01) / 2, F.white, Math.PI / 2, 0, 32);
      tor(g, r - 0.008, 0.012, r, r, d - 0.01, F.black);
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        const tick = rb(
          g,
          0.006,
          i % 3 ? 0.014 : 0.026,
          0.003,
          r + Math.sin(a) * (r - 0.03),
          r + Math.cos(a) * (r - 0.03),
          d - 0.008,
          F.black,
          0,
        );
        tick.rotation.z = -a;
      }
      const hand = (len: number, t: number, a: number) => {
        const o = rb(
          g,
          t,
          len,
          0.003,
          r + (Math.sin(a) * len) / 2,
          r + (Math.cos(a) * len) / 2,
          d - 0.005,
          F.black,
          0,
        );
        o.rotation.z = -a;
      };
      hand(0.07, 0.01, -Math.PI / 3);
      hand(0.11, 0.007, Math.PI / 3);
      cy(g, 0.008, 0.008, 0.006, r, r, d - 0.004, F.red, Math.PI / 2, 0, 12);
    },
    /** A wooden rail of five hooks. */
    hooks(g, w, d) {
      const h = 0.1;
      rb(g, w, h, 0.022, w / 2, h / 2, 0.011, F.oak, 0.006);
      for (let i = 0; i < 5; i++) {
        const x = ((i + 0.5) * w) / 5;
        rod(g, [x, 0.04, 0.02], [x, 0.04, d - 0.008], 0.007, F.steel);
        rod(g, [x, 0.04, d - 0.008], [x, 0.065, d - 0.004], 0.007, F.steel);
      }
    },
    car(g, w, d) {
      rb(g, w, 0.55, d, w / 2, 0.5, d / 2, F.carPaint, 0.18);
      rb(g, w - 0.14, 0.48, d * 0.46, w / 2, 0.92, d * 0.5, F.carPaint, 0.16);
      rb(g, w - 0.12, 0.4, d * 0.44, w / 2, 0.92, d * 0.5, F.glass, 0.14);
      for (const [x, z] of [
        [0.04, 0.78],
        [w - 0.04, 0.78],
        [0.04, d - 0.82],
        [w - 0.04, d - 0.82],
      ] as const) {
        cy(g, 0.32, 0.32, 0.22, x, 0.32, z, F.rubber, 0, Math.PI / 2, 24);
        cy(g, 0.19, 0.19, 0.225, x, 0.32, z, F.steel, 0, Math.PI / 2, 16);
      }
      for (const x of [0.32, w - 0.32]) {
        rb(g, 0.34, 0.08, 0.03, x, 0.62, d + 0.005, F.headlight, 0.03);
        rb(g, 0.36, 0.07, 0.03, x, 0.66, -0.005, F.redLight, 0.03);
      }
      rb(g, 0.7, 0.14, 0.02, w / 2, 0.44, d + 0.008, F.black, 0.02);
    },
    bike(g, w, d) {
      for (const z of [0.36, d - 0.36]) {
        tor(g, 0.34, 0.022, w / 2, 0.36, z, F.rubber, Math.PI / 2);
        tor(g, 0.3, 0.008, w / 2, 0.36, z, F.chrome, Math.PI / 2);
      }
      const tube = (z1: number, y1: number, z2: number, y2: number, m: Mat = F.red, r = 0.018) =>
        cy(
          g,
          r,
          r,
          Math.hypot(z2 - z1, y2 - y1),
          w / 2,
          (y1 + y2) / 2,
          (z1 + z2) / 2,
          m,
          Math.atan2(z2 - z1, y2 - y1),
          0,
          8,
        );
      tube(0.36, 0.36, 0.78, 0.4);
      tube(0.78, 0.4, 0.66, 0.8);
      tube(0.66, 0.8, d - 0.48, 0.78);
      tube(0.78, 0.4, d - 0.5, 0.74);
      tube(d - 0.36, 0.36, d - 0.5, 0.86, F.chrome, 0.015);
      rb(g, 0.11, 0.04, 0.24, w / 2, 0.86, 0.62, F.black, 0.02);
      rb(g, 0.5, 0.025, 0.025, w / 2, 0.92, d - 0.52, F.black, 0.01);
    },
    water_tank(g, w, d) {
      const cx = w / 2;
      const cz = d / 2;
      for (const [x, z] of [
        [0.15, 0.15],
        [w - 0.15, 0.15],
        [0.15, d - 0.15],
        [w - 0.15, d - 0.15],
      ] as const)
        rb(g, 0.05, 0.35, 0.05, x, 0.175, z, F.steel, 0.006);
      rb(g, w - 0.1, 0.04, d - 0.1, cx, 0.37, cz, F.steel, 0.006);
      cy(g, 0.5, 0.5, 1.0, cx, 0.89, cz, F.tank, 0, 0, 32);
      sp(g, 0.5, cx, 1.39, cz, F.tank, 1, 0.22, 1);
      for (const y of [0.55, 0.8, 1.05, 1.28]) {
        const ring = tor(g, 0.505, 0.012, cx, y, cz, F.tank, 0);
        ring.rotation.x = Math.PI / 2;
      }
      cy(g, 0.18, 0.18, 0.08, cx, 1.5, cz, F.tank, 0, 0, 24);
      cy(g, 0.025, 0.025, 0.5, cx + 0.42, 0.45, cz, F.steel);
      cy(g, 0.025, 0.025, 0.4, cx + 0.3, 0.6, cz, F.steel, 0, Math.PI / 2);
    },
    dish(g, w, d) {
      const cx = w / 2;
      const cz = d / 2;
      rb(g, 0.3, 0.06, 0.3, cx, 0.03, cz, F.steel, 0.01);
      cy(g, 0.025, 0.025, 0.9, cx, 0.48, cz, F.steel);
      const bowl = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 24, 10, 0, Math.PI * 2, 0, 0.62),
        F.white,
      );
      bowl.scale.set(1, 0.45, 1);
      bowl.rotation.x = Math.PI / 2 + 0.55;
      bowl.position.set(cx, 1.0, cz - 0.05);
      g.add(bowl);
      const arm = cy(g, 0.012, 0.012, 0.5, cx, 0.95, cz + 0.2, F.steel);
      arm.rotation.x = -0.9;
      rb(g, 0.06, 0.06, 0.09, cx, 0.82, cz + 0.4, F.black, 0.01);
    },
    stairs(g, w, d) {
      const n = 10;
      const rise = 0.17;
      const run = (d - 0.1) / n;
      const tilt = Math.atan2(n * rise, n * run);
      const len = Math.hypot(n * rise, n * run);
      for (let i = 0; i < n; i++) {
        rb(
          g,
          w - 0.1,
          0.04,
          run + 0.02,
          w / 2,
          rise * (i + 1) - 0.02,
          d - run * (i + 0.5),
          F.oak,
          0.008,
        );
        rb(g, w - 0.1, rise, 0.015, w / 2, rise * (i + 0.5), d - run * i, F.white, 0);
      }
      slab(g, len, 0.24, 0.05, 0.03, (n * rise) / 2 - 0.05, d - (n * run) / 2, F.white, tilt);
      slab(g, len, 0.24, 0.05, w - 0.03, (n * rise) / 2 - 0.05, d - (n * run) / 2, F.white, tilt);
      slab(g, len, 0.04, 0.04, w - 0.02, (n * rise) / 2 + 0.9, d - (n * run) / 2, F.walnut, tilt);
      for (let i = 0; i <= n; i += 2)
        cy(g, 0.01, 0.01, 0.9, w - 0.02, rise * i + 0.45, d - run * i, F.steel, 0, 0, 6);
    },
    stairwell(g, w, d) {
      rb(g, w, 0.02, d, w / 2, 0.006, d / 2, F.void, 0);
      for (let i = 1; i <= 3; i++)
        rb(g, w - 0.1, 0.04, 0.27, w / 2, 0.03, 0.2 + i * 0.28, F.oak, 0.006);
      for (const x of [0, w]) {
        rb(g, 0.012, 0.9, d, x, 0.47, d / 2, F.glass, 0);
        rb(g, 0.04, 0.04, d, x, 0.94, d / 2, F.walnut, 0.01);
      }
      rb(g, w, 0.9, 0.012, w / 2, 0.47, d, F.glass, 0);
      rb(g, w, 0.04, 0.04, w / 2, 0.94, d, F.walnut, 0.01);
    },
    zone(g, w, d) {
      rb(g, w, 0.02, d, w / 2, 0.01, d / 2, F.fabric, 0.004);
    },
  };
  return BUILD;
}

/**
 * A sized shape (#240, #241, #485) from its boards (sized.ts): a white cube shelf, open at the
 * back; an oak bookcase with books on each level but the top one; or a shelving unit, steel posts
 * and pine shelves, with a fabric storage box on every other shelf.
 */
function sized(g: THREE.Group, s: SizedShape, F: Materials): void {
  const { boards, spaces } = sizedParts(s);
  if (s.base === 'kitchen_island') {
    island(g, boards, F);
    return;
  }
  const cubes = s.base === 'cube_grid';
  for (const b of boards) {
    const m = cubes ? F.white : b.part === 'post' ? F.steel : b.part === 'back' ? F.oakDark : F.oak;
    rb(g, b.w, b.h, b.d, b.x, b.y, b.z, m, b.part === 'back' ? 0 : 0.003);
  }
  if (cubes) return;
  if (s.base === 'shelving_unit') {
    spaces.slice(0, -1).forEach((sp, i) => {
      if (i % 2) return;
      const bw = Math.min(0.4, sp.w * 0.45);
      const bh = Math.min(0.28, sp.h - 0.03);
      const bd = Math.min(0.4, sp.d - 0.06);
      if (bh <= 0.04) return;
      const x = sp.x - sp.w / 2 + 0.02 + bw / 2 + (i % 4 ? sp.w - bw - 0.04 : 0);
      rb(g, bw, bh, bd, x, sp.y - sp.h / 2 + bh / 2, sp.z, F.fabricDark, 0.01);
    });
    return;
  }
  const books = [F.booksA, F.booksB, F.booksC, F.booksD, F.booksE, F.booksF];
  spaces.slice(0, -1).forEach((sp, level) => {
    const x0 = sp.x - sp.w / 2;
    const floor = sp.y - sp.h / 2;
    let x = x0 + 0.02;
    let i = level * 5;
    while (x < x0 + sp.w * 0.8) {
      const bw = 0.025 + ((i * 7) % 5) * 0.008;
      const bh = Math.min(sp.h - 0.02, 0.2 + ((i * 3) % 4) * 0.025);
      const bd = Math.max(0.05, sp.d - 0.04);
      rb(g, bw, bh, bd, x + bw / 2, floor + bh / 2, sp.z + 0.02, books[i % 6] ?? F.booksA, 0.004);
      x += bw + 0.003;
      i++;
    }
  });
}

/**
 * A kitchen island (#569) from its parts (sized.ts): painted cupboards on a black plinth under a
 * grey quartz worktop, a row of drawers over doors along its front, steel handles, and its back
 * plain where the worktop overhangs for stools.
 */
function island(g: THREE.Group, boards: readonly Board[], F: Materials): void {
  for (const b of boards) {
    const m = b.part === 'worktop' ? F.quartz : b.part === 'plinth' ? F.black : F.paint;
    rb(g, b.w, b.h, b.d, b.x, b.y, b.z, m, b.part === 'worktop' ? 0.008 : 0.004);
  }
  const body = boards.find((b) => b.part === 'cabinet');
  if (!body) return;
  const x0 = body.x - body.w / 2;
  const y0 = body.y - body.h / 2;
  const front = body.z + body.d / 2;
  const n = Math.max(1, Math.round(body.w / 0.6));
  const cw = body.w / n;
  const drawer = Math.min(0.18, body.h * 0.25);
  for (let i = 0; i < n; i++) {
    const x = x0 + cw * (i + 0.5);
    const top = y0 + body.h - drawer / 2;
    const door = body.h - drawer - 0.006;
    rb(g, cw - 0.006, drawer - 0.006, 0.018, x, top, front, F.paint, 0.004);
    rb(g, cw - 0.006, door, 0.018, x, y0 + door / 2 + 0.003, front, F.paint, 0.004);
    rb(g, Math.min(0.2, cw * 0.4), 0.012, 0.02, x, top, front + 0.015, F.steel, 0.005);
    rb(
      g,
      0.012,
      Math.min(0.2, door * 0.35),
      0.02,
      x + (i % 2 ? -1 : 1) * (cw / 2 - 0.05),
      y0 + door - 0.14,
      front + 0.015,
      F.steel,
      0.005,
    );
  }
}

/** A plain block for a model with no drawing of its own; a sized shape from its numbers. */
export function block(g: THREE.Group, key: MapShapeKey, F: Materials): void {
  const s = sizedOf(key);
  if (s) {
    sized(g, s, F);
    return;
  }
  const m = mapModel(key);
  const h = m.h ?? 0.6;
  rb(
    g,
    m.w,
    h,
    m.d,
    m.w / 2,
    h / 2,
    m.d / 2,
    m.kind === 'storage' ? F.oak : m.kind === 'furniture' ? F.fabric : F.white,
    Math.min(0.05, h / 4),
  );
}
