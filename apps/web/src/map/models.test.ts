import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAP_MODEL_KEYS, mapModel } from '@kept/shared';
import { describe, expect, it, vi } from 'vitest';

/** The most a detailed model may weigh: 150 KB, in the KiB the precache and the build log use. */
const MAX_GLB = 150 * 1024;

const dir = `${join(dirname(fileURLToPath(import.meta.url)), 'models')}/`;
const glbs = readdirSync(dir).filter((f) => f.endsWith('.glb'));

describe('the detailed models', () => {
  it.each(glbs)('%s weighs at most 150 KB', (file) => {
    const bytes = statSync(`${dir}${file}`).size;
    expect(bytes, `${file} is ${bytes} bytes, over ${MAX_GLB}`).toBeLessThanOrEqual(MAX_GLB);
  });

  it('ships a file for every shape that names one, and nothing else', () => {
    const named = new Set(MAP_MODEL_KEYS.map((k) => mapModel(k).glb).filter(Boolean));
    const shipped = new Set(glbs.map((f) => f.replace(/\.glb$/, '')));
    expect([...named].sort()).toEqual([...shipped].sort());
  });

  it('credits every one in NOTICE.txt', () => {
    const notice = readFileSync(`${dir}NOTICE.txt`, 'utf8');
    for (const f of glbs) expect(notice, f).toContain(f.replace(/\.glb$/, ''));
  });
});

describe('the homelab shapes (#171)', () => {
  it('are drawn in code: no download, and not a plain block', async () => {
    // jsdom has no 2D canvas: the painted textures come out blank, which is all this needs.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { drawnModels, materials } = await import('./engine/draw');
    const BUILD = drawnModels(materials());
    for (const key of [
      'rack_wall_6u',
      'rack_wall_12u',
      'rack_24u',
      'rack_42u',
      'mini_pc',
      'nas',
      'sbc',
      'network_switch',
      'patch_panel',
      'ups',
    ] as const) {
      expect(mapModel(key).glb, key).toBeUndefined();
      expect(BUILD[key], key).toBeTypeOf('function');
    }
  });
});

describe('the water purifier (#443)', () => {
  it('is drawn in code, filling its own size and no more', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const THREE = await import('three');
    const { drawnModels, materials } = await import('./engine/draw');
    const build = drawnModels(materials()).water_purifier;
    expect(build).toBeTypeOf('function');
    const m = mapModel('water_purifier');
    const g = new THREE.Group();
    build?.(g, m.w, m.d);
    const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
    // Its tap and buttons stand a few millimetres proud of its front.
    expect(size.x).toBeCloseTo(m.w, 2);
    expect(size.y).toBeCloseTo(m.h ?? 0, 2);
    expect(size.z).toBeGreaterThanOrEqual(m.d - 0.005);
    expect(size.z).toBeLessThanOrEqual(m.d + 0.01);
  });
});

describe('the requested shapes (#566 to #571)', () => {
  it.each(['guitar', 'wall_guitar', 'aquarium', 'stick_vacuum', 'oven', 'corner_sofa'] as const)(
    '%s is drawn in code, filling its own size and no more',
    async (key) => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      const THREE = await import('three');
      const { drawnModels, materials } = await import('./engine/draw');
      const build = drawnModels(materials())[key];
      expect(build).toBeTypeOf('function');
      const m = mapModel(key);
      const g = new THREE.Group();
      build?.(g, m.w, m.d);
      const box = new THREE.Box3().setFromObject(g);
      const size = box.getSize(new THREE.Vector3());
      // Within a centimetre and a half of its catalogue size, handles and knobs a little proud.
      expect(size.x, 'width').toBeGreaterThan(m.w - 0.015);
      expect(size.x, 'width').toBeLessThan(m.w + 0.015);
      expect(size.y, 'height').toBeGreaterThan((m.h ?? 0) - 0.015);
      expect(size.y, 'height').toBeLessThan((m.h ?? 0) + 0.015);
      expect(size.z, 'depth').toBeGreaterThan(m.d - 0.015);
      expect(size.z, 'depth').toBeLessThan(m.d + 0.04);
      expect(box.min.y, 'on the floor').toBeGreaterThan(-0.005);
    },
  );

  it('draws a kitchen island from its size, through the sized shapes', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const THREE = await import('three');
    const { block, materials } = await import('./engine/draw');
    for (const key of ['kitchen_island', 'kitchen_island_240x100x92'] as const) {
      const m = mapModel(key);
      const g = new THREE.Group();
      block(g, key, materials());
      const size = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3());
      expect(size.x, key).toBeCloseTo(m.w, 2);
      expect(size.y, key).toBeCloseTo(m.h ?? 0, 2);
      expect(size.z, key).toBeGreaterThanOrEqual(m.d - 0.001);
      expect(size.z, key).toBeLessThan(m.d + 0.03);
    }
  });
});

describe('the dishwasher (#648)', () => {
  it('is drawn in code, filling its own size and no more', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const THREE = await import('three');
    const { drawnModels, materials } = await import('./engine/draw');
    const build = drawnModels(materials()).dishwasher;
    expect(build).toBeTypeOf('function');
    const m = mapModel('dishwasher');
    const g = new THREE.Group();
    build?.(g, m.w, m.d);
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3());
    // Within a centimetre and a half of its catalogue size, its handle a little proud.
    expect(size.x, 'width').toBeGreaterThan(m.w - 0.015);
    expect(size.x, 'width').toBeLessThan(m.w + 0.015);
    expect(size.y, 'height').toBeGreaterThan((m.h ?? 0) - 0.015);
    expect(size.y, 'height').toBeLessThan((m.h ?? 0) + 0.015);
    expect(size.z, 'depth').toBeGreaterThan(m.d - 0.015);
    expect(size.z, 'depth').toBeLessThan(m.d + 0.04);
    expect(box.min.y, 'on the floor').toBeGreaterThan(-0.005);
  });
});
