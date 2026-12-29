/**
 * The location map's 3D engine (1.x, D237): the approved prototype's imperative three.js scene,
 * ported to a class the map's React component owns. React draws the controls, the card and the
 * lists; this draws the scene, its labels and the hover tip, and handles the pointer.
 *
 * - An isometric orthographic camera (or a plan view from above), rendered only when something
 *   changes, so a map left open costs nothing.
 * - One floor in view at a time, or all of them stacked (no shadows then). A floor's rooms and
 *   things are built the first time it is shown, and its real models load then.
 * - Everything on a floor is drawn as one BatchedMesh per material; the selected or hovered
 *   thing (and whatever stands on it) shows its own body instead, so it can glow or move. Focus
 *   on a room fades everything else through the batches' faded copies.
 * - Arrange: drag things (onto counters, desks, shelves and boxes), move a room with everything
 *   in it by its floor (#301: hold it, or drag it once selected; a quick drag on a room still
 *   pans), drag a room's amber corner to resize it, draw a room on empty ground, turn a thing. Changes go into the plan; the React side saves the
 *   session.
 * - Walls (#138): a wall thing hangs on the wall its turn puts at its back, at its height; a
 *   wall stands behind it (on any side), tall enough, and drops with what hangs on it as the view
 *   turns (walls.ts). Dragged, it goes to the nearest wall. In the plan view it is a thin strip
 *   along its wall, so it doesn't hide what stands under it, and what is on it isn't drawn.
 */
import { carryOf, type MapWall, mapModel, snapStep, turnOffset, wallOfTurn } from '@kept/shared';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { MapAttentionKind } from '@/api/map/types';
import { compartmentAt, compartmentBoxes } from '../compartments';
import { declutter, LABEL_PRIORITY, type Rect } from '../declutter';
import {
  ARROW_STEP,
  type Arrow,
  arrowStep,
  baseOf,
  canPutOn,
  childrenOn,
  clampIn,
  drawnRect,
  dropOn,
  facingAz,
  fp,
  groundOf,
  hangOn,
  hostAt,
  type Item,
  keepInside,
  moveBy,
  moveRoom,
  overlapsRoom,
  type Plan,
  ROOM_STEP,
  type Room,
  rehome,
  resizeRoom,
  roomAt,
  screensFacing,
  snap,
  standingOn,
  turn,
  wallTops,
} from '../layout';
import { nearestTurn, readTurn, writeTurn } from '../turns';
import { fullHeight, hungShown, wallHeight } from '../walls';
import {
  block,
  cy,
  drawnModels,
  floorMaterial,
  floorMats,
  type Materials,
  materials,
  rb,
  rgeo,
} from './draw';
import { hasGlb, loadModel, modelStats, readyModel, wasRequested } from './models';

export type Sel = { type: 'room' | 'item'; id: string };
/** A floor plan's image under its proposals (D266): the map's metres, its middle and size, its
 * quarter turns and its straightening (degrees). */
export type Underlay = {
  url: string;
  levelKey: string;
  cx: number;
  cz: number;
  w: number;
  h: number;
  quarter: number;
  skewDeg: number;
};
export type Tool = 'move' | 'room';
export type Quality = 'detailed' | 'simple';
/** The arrange hint: the tool's, `overlap` while a drawn room would overlap, `blocked` while a
 * moved room stops against another (#301). */
export type Hint = Tool | 'overlap' | 'blocked';

export type EngineState = {
  levelKey: string;
  allFloors: boolean;
  focused: string | null;
  selected: Sel | null;
  planView: boolean;
  arranging: boolean;
  tool: Tool;
};

export type EngineStats = {
  fps: number | null;
  worst: number | null;
  calls: number;
  triangles: number;
  models: number;
  bytes: number;
  loading: number;
  failed: number;
  firstDraw: number | null;
};

/** What the engine asks the page for: words, counts and flags. */
export type EngineInfo = {
  countIn: (it: Item) => number | null;
  flags: (id: string) => MapAttentionKind[];
  /** The first few things inside, for the plan view's labels. */
  preview: (it: Item) => { name: string; quantity: number }[];
  /** How many things are directly inside (for "+N more"). */
  insideCount: (it: Item) => number;
  text: {
    onIt: (name: string) => string;
    more: (n: number) => string;
    inside: (n: number) => string;
    openFloor: string;
    changeFloor: string;
    /** Between a label's parts: a comma, the Arabic comma in Arabic (lib/format.ts `sep`). */
    sep: string;
    /** #372: a room's size under its name in the plan view ("0.8 × 3.58 m"), from its sides in
     * metres; left out, the label is the name alone. */
    roomSize?: (w: number, d: number) => string;
  };
};

export type EngineEvents = {
  /** The state changed through the map itself (a tap, a drill, a floor). */
  onState: (s: EngineState) => void;
  /** The plan changed while arranging. */
  onChange: () => void;
  /** A room was drawn on empty ground (metres, on this floor). */
  onDrawRoom: (rect: { x: number; z: number; w: number; d: number }, levelKey: string) => void;
  /** The arrange hint to show. */
  onHint: (hint: Hint) => void;
  onStats?: (s: EngineStats) => void;
  /** #238: a tap on furniture with compartments, and the compartment it hit (null: none). */
  onPart?: (itemId: string, partId: string | null) => void;
};

type Pick = { type: 'room' | 'item' | 'handle'; id: string };
type Slot = { bm: THREE.BatchedMesh; id: number; fade: boolean };
type Batches = { list: THREE.BatchedMesh[]; slots: Map<string, Slot[]> };

const GAP = 5.4;
/** How long a room's floor is held still before it is picked up to move (#301), ms. */
const HOLD_MS = 350;
/** How deep a wall thing is drawn in the plan view, along its wall (metres): a strip. */
const STRIP = 0.05;
/** A room's walls, in the order they are built. */
const SIDES: readonly MapWall[] = ['-z', '-x', '+z', '+x'];

/** A thing hung on a wall mesh: its id and how high its middle hangs (applyWalls). */
type Hung = { id: string; mid: number };
const ELEV = Math.atan(1 / Math.SQRT2);
const T0 = performance.now();

const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const dark = () => {
  const theme = document.documentElement.dataset.theme;
  return (
    theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  );
};
const same = (a: Sel | null, b: Sel | null) => !!a && !!b && a.type === b.type && a.id === b.id;
const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  );
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The pin colours: Kept's danger, info and warn, as the chips and dots use them. */
const PIN_VAR: Record<MapAttentionKind, string> = {
  low: '--danger',
  lent: '--info',
  due: '--warn',
};

export class MapEngine {
  plan: Plan;
  private readonly info: EngineInfo;
  private readonly events: EngineEvents;
  private readonly stage: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly labelsEl: HTMLElement;
  private readonly tip: HTMLElement;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 600);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0xb9ad98, 0.6);
  private readonly sun = new THREE.DirectionalLight(0xfff4e6, 2.1);
  private readonly groundMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  private readonly wallMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  private readonly skirtMat = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  private readonly gridMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35 });
  private readonly handleMat = new THREE.MeshStandardMaterial({ emissiveIntensity: 0.35 });
  private readonly pinMats = new Map<MapAttentionKind, THREE.MeshStandardMaterial>();
  /** #238: furniture's compartments, outlined while it is selected, the picked one lit. */
  private readonly partLine = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.7 });
  private readonly partFill = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  private part: { item: string; id: string | null } | null = null;
  private partGroup: THREE.Group | null = null;
  private readonly F: Materials;
  private readonly BUILD: ReturnType<typeof drawnModels>;
  private readonly world = new THREE.Group();

  private readonly levelGroups = new Map<string, THREE.Group>();
  private readonly roomGroups = new Map<string, THREE.Group>();
  private readonly itemGroups = new Map<string, THREE.Group>();
  private readonly handles = new Map<string, THREE.Mesh>();
  private pinMeshes: THREE.Group[] = [];
  /** Every room's walls, each scaled down to a curb when it hides its room (walls.ts). */
  private walls: THREE.Mesh[] = [];
  /** Wall things hidden because their wall is down (#138), by id. */
  private readonly wallHidden = new Set<string>();
  /** The turn the walls were last set for (NaN: set them on the next frame). */
  private wallAz = Number.NaN;
  private readonly drawn = new Map<string, THREE.Group>();
  private readonly floorBatches = new Map<string, Batches>();
  private readonly flat = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
  private readonly built = new Set<string>();
  private readonly glowMats = new Map<THREE.Material, THREE.Material>();
  private readonly hoverMats = new Map<THREE.Material, THREE.Material>();
  private readonly fadeMats = new Map<THREE.Material, THREE.Material>();

  private s: EngineState;
  private hovered: Sel | null = null;
  private quality: Quality;
  private shadows = true;
  private shown: Record<MapAttentionKind, boolean> = { low: true, lent: true, due: true };
  private readonly view = {
    target: new THREE.Vector3(8, 0, 5),
    az: Math.PI / 4,
    zoom: 1,
    span: 24,
  };

  private pending = false;
  private firstDraw: number | null = null;
  private frames: number[] = [];
  private worst = 0;
  private busy = 0;
  private last = 0;
  private tw: {
    from: { target: THREE.Vector3; zoom: number; az: number };
    to: { target?: THREE.Vector3; zoom?: number; az?: number };
    start: number;
    dur: number;
  } | null = null;

  private readonly pool: (HTMLDivElement & { _html?: string })[] = [];
  private hoverAt: [number, number] | null = null;
  private hoverPending = false;
  private readonly pts = new Map<number, { x: number; y: number }>();
  private gesture: {
    start: number;
    moved: number;
    sx: number;
    sy: number;
    prev: ReturnType<MapEngine['snapshot']>;
  } | null = null;
  private lastTap = { t: 0, key: '' };
  /** Set when two fingers turned the view; the room it was turned in remembers it (#150). */
  private twisted = false;
  private drag:
    | { type: 'item'; id: string; off: THREE.Vector3 }
    | { type: 'resize'; id: string }
    | { type: 'room'; id: string; off: THREE.Vector3; held?: boolean }
    | {
        type: 'draw';
        from: THREE.Vector3;
        rect?: { x: number; z: number; w: number; d: number };
        big?: boolean;
      }
    | null = null;
  /** A press on a room's floor that picks the room up if it is held still (#301). */
  private hold: { id: string; off: THREE.Vector3; timer: number } | null = null;
  private preview: THREE.Mesh | null = null;
  /** Checking a floor plan (D266): only its proposed rooms move; the rest stands still. */
  private reviewing = false;
  /** The plan images under the proposals, in the plan view (D266). */
  private underlays: Underlay[] = [];
  private readonly underlayTextures = new Map<string, THREE.Texture>();
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly cleanup: (() => void)[] = [];
  private disposed = false;

  constructor(opts: {
    stage: HTMLElement;
    canvas: HTMLCanvasElement;
    labels: HTMLElement;
    tip: HTMLElement;
    plan: Plan;
    info: EngineInfo;
    events: EngineEvents;
    quality: Quality;
    levelKey: string;
  }) {
    this.stage = opts.stage;
    this.canvas = opts.canvas;
    this.labelsEl = opts.labels;
    this.tip = opts.tip;
    this.plan = opts.plan;
    this.info = opts.info;
    this.events = opts.events;
    this.quality = opts.quality;
    this.s = {
      levelKey: opts.levelKey,
      allFloors: false,
      focused: null,
      selected: null,
      planView: false,
      arranging: false,
      tool: 'move',
    };

    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environmentIntensity = 0.55;
    this.F = materials();
    this.BUILD = drawnModels(this.F);

    const sun = this.sun;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    this.scene.add(this.hemi, sun, sun.target);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 800), this.groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.21;
    ground.receiveShadow = true;
    this.scene.add(ground, this.world);

    this.listen();
    this.rebuild();
    this.resize();
    this.fitLevel(false);
  }

  // ---- State ---------------------------------------------------------------------------------

  get state(): EngineState {
    return { ...this.s };
  }

  private emit() {
    this.events.onState(this.state);
  }

  private levelIndex = (key: string) => this.plan.levels.findIndex((l) => l.key === key);
  private roomOf = (id: string | null | undefined) => this.plan.rooms.find((r) => r.id === id);
  private itemOf = (id: string | null | undefined) => this.plan.items.find((i) => i.id === id);
  private itemLevel = (it: Item | undefined) => this.roomOf(it?.roomId)?.levelKey;
  private levelY = (key: string) => (this.s.allFloors ? this.levelIndex(key) * GAP : 0);
  private outdoors = (r: Room) => r.kind !== 'room';
  private roomIdOf = (sel: Pick | Sel | null | undefined) =>
    sel?.type === 'room' ? sel.id : sel?.type === 'item' ? this.itemOf(sel.id)?.roomId : undefined;
  private baseY = (it: Item): number => baseOf(this.plan.items, it);
  /** Not drawn now (#138): hung on a wall that is down, or on a wall holder in the plan view.
   * What is selected (being moved, or its card open) stays in view, with what is on it. */
  private unseen(it: Item): boolean {
    const g = it.on || it.hang !== undefined ? groundOf(this.plan.items, it) : it;
    if (this.wallHidden.has(g.id)) {
      const sel = this.s.selected?.type === 'item' ? this.itemOf(this.s.selected.id) : undefined;
      return !sel || groundOf(this.plan.items, sel).id !== g.id;
    }
    return this.s.planView && g.id !== it.id && g.hang !== undefined;
  }

  // ---- Lifecycle -----------------------------------------------------------------------------

  dispose(): void {
    this.disposed = true;
    this.dropHold();
    for (const off of this.cleanup) off();
    for (const b of this.floorBatches.values()) for (const bm of b.list) bm.dispose();
    this.partLine.dispose();
    this.partFill.dispose();
    this.renderer.dispose();
    this.labelsEl.replaceChildren();
  }

  /** A new plan from the server (after a save, an undo or a reload): rebuild everything. */
  setPlan(plan: Plan): void {
    this.plan = plan;
    if (!plan.levels.some((l) => l.key === this.s.levelKey)) {
      this.s.levelKey = plan.levels[0]?.key ?? this.s.levelKey;
    }
    if (this.s.selected && !this.groupOfId(this.s.selected)) this.s.selected = null;
    if (this.s.focused && !this.roomOf(this.s.focused)) this.s.focused = null;
    this.rebuild();
    this.emit();
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    this.rebuild();
  }

  setShadows(on: boolean): void {
    this.shadows = on;
    this.renderer.shadowMap.enabled = on && !this.s.planView;
    this.sun.castShadow = on && !this.s.allFloors;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
    this.worst = 0;
    this.request();
  }

  setPins(shown: Record<MapAttentionKind, boolean>): void {
    this.shown = { ...shown };
    this.applyPins();
  }

  /** The theme changed: walls, floors, ground and pins follow. */
  applyColours = (): void => {
    const d = dark();
    this.wallMat.color.setHex(d ? 0x34312c : 0xede9e0);
    this.skirtMat.color.setHex(d ? 0x2a2824 : 0xffffff);
    for (const m of floorMats.values()) m.color.setHex(d ? 0x8a8378 : 0xffffff);
    this.groundMat.color.set(css('--paper') || (d ? '#151412' : '#F2F1EC'));
    this.scene.background = new THREE.Color(css('--paper') || (d ? '#151412' : '#F2F1EC'));
    this.gridMat.color.setHex(d ? 0x8e887c : 0x8c7f66);
    const amber = css('--amber') || '#F0B03A';
    this.handleMat.color.set(amber);
    this.handleMat.emissive.set(amber);
    this.hemi.groundColor.setHex(d ? 0x3a352c : 0xb9ad98);
    for (const k of ['low', 'lent', 'due'] as const)
      this.pinMat(k).color.set(css(PIN_VAR[k]) || '#888');
    this.partLine.color.set(css('--ink') || (d ? '#F2F1EC' : '#151412'));
    this.partFill.color.set(css('--info') || '#2F6FB3');
    this.request();
  };

  private pinMat(k: MapAttentionKind) {
    let m = this.pinMats.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ roughness: 0.4 });
      this.pinMats.set(k, m);
    }
    return m;
  }

  // ---- Building ------------------------------------------------------------------------------

  /** One mesh per material: dozens of drawn parts become a handful of draw calls. */
  private mergeByMaterial(group: THREE.Object3D, pick: Pick | null): THREE.Group {
    group.updateMatrixWorld(true);
    const inv = group.matrixWorld.clone().invert();
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
    group.traverse((o) => {
      if (!isMesh(o)) return;
      let g = o.geometry
        .clone()
        .applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      if (g.index) g = g.toNonIndexed();
      for (const k of Object.keys(g.attributes))
        if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      const m = o.material as THREE.Material;
      byMat.set(m, [...(byMat.get(m) ?? []), g]);
    });
    const out = new THREE.Group();
    out.position.copy(group.position);
    for (const [m, list] of byMat) {
      const merged = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, m);
      mesh.castShadow = !m.transparent;
      mesh.receiveShadow = true;
      mesh.userData.pick = pick;
      out.add(mesh);
    }
    return out;
  }

  private buildRoom(r: Room): void {
    this.roomGroups.get(r.id)?.removeFromParent();
    if (r.proposed) {
      this.buildProposal(r);
      return;
    }
    const F = this.F;
    const g = new THREE.Group();
    g.position.set(r.x, 0, r.z);
    g.userData = { type: 'room', id: r.id };
    const pick: Pick = { type: 'room', id: r.id };
    const floor = new THREE.Mesh(rgeo(r.w, 0.2, r.d, 0.02), floorMaterial(r));
    floor.position.set(r.w / 2, -0.1, r.d / 2);
    floor.receiveShadow = true;
    floor.userData.pick = pick;
    g.add(floor);
    const edge = new THREE.Group();
    this.walls = this.walls.filter((m) => m.userData.room !== r.id);
    // Each wall its own mesh, standing on the floor, so it can drop to a curb (applyWalls): the
    // two back walls of a room, and any wall something hangs on, tall enough for it (#138).
    const tops = wallTops(this.plan.items, r.id);
    for (const side of SIDES) {
      const full = fullHeight(side, tops.get(side), !this.outdoors(r));
      if (full === null) continue;
      const alongX = side === '-z' || side === '+z';
      const geo = new THREE.BoxGeometry(alongX ? r.w : 0.1, full, alongX ? 0.1 : r.d).translate(
        0,
        full / 2,
        0,
      );
      const m = new THREE.Mesh(geo, this.wallMat);
      m.position.set(
        alongX ? r.w / 2 : side === '-x' ? 0.05 : r.w - 0.05,
        0,
        alongX ? (side === '-z' ? 0.05 : r.d - 0.05) : r.d / 2,
      );
      m.castShadow = true;
      m.receiveShadow = true;
      const hung: Hung[] = this.plan.items
        .filter((it) => it.roomId === r.id && it.hang !== undefined && wallOfTurn(it.rot) === side)
        .map((it) => ({ id: it.id, mid: it.hang ?? 0 }));
      m.userData = { pick, side, room: r.id, full, hung };
      g.add(m);
      this.walls.push(m);
    }
    this.wallAz = Number.NaN;
    if (!this.outdoors(r)) {
      const sk = (w: number, d: number, x: number, z: number) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), this.skirtMat);
        m.position.set(x, 0.04, z);
        edge.add(m);
      };
      sk(r.w - 0.1, 0.02, r.w / 2 + 0.05, 0.11);
      sk(0.02, r.d - 0.1, 0.11, r.d / 2 + 0.05);
    } else if (r.kind === 'balcony') {
      for (const [x0, z0, x1, z1] of [
        [0, r.d, r.w, r.d],
        [0, 0, 0, r.d],
        [r.w, 0, r.w, r.d],
      ] as const) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(len / 0.6));
        for (let i = 0; i <= n; i++)
          cy(
            edge,
            0.018,
            0.018,
            1.0,
            x0 + ((x1 - x0) * i) / n,
            0.5,
            z0 + ((z1 - z0) * i) / n,
            F.steel,
            0,
            0,
            8,
          );
        if (x0 !== x1) {
          rb(edge, len, 0.05, 0.06, (x0 + x1) / 2, 1.02, z0, F.walnut, 0.01);
          rb(edge, len, 0.8, 0.012, (x0 + x1) / 2, 0.5, z0, F.glass, 0);
        } else {
          rb(edge, 0.06, 0.05, len, x0, 1.02, (z0 + z1) / 2, F.walnut, 0.01);
          rb(edge, 0.012, 0.8, len, x0, 0.5, (z0 + z1) / 2, F.glass, 0);
        }
      }
    } else if (r.kind === 'terrace') {
      // The two far sides stand full height; the near two are cut low so the roof stays visible,
      // like the rooms' missing front walls.
      const t = 0.16;
      for (const [w, d, x, z, h] of [
        [r.w, t, r.w / 2, t / 2, 0.75],
        [t, r.d, t / 2, r.d / 2, 0.75],
        [r.w, t, r.w / 2, r.d - t / 2, 0.3],
        [t, r.d, r.w - t / 2, r.d / 2, 0.3],
      ] as const) {
        rb(edge, w, h, d, x, h / 2, z, F.parapet, 0);
        rb(edge, w + 0.04, 0.05, d + 0.04, x, h + 0.025, z, F.stone, 0.01);
      }
    }
    if (edge.children.length) g.add(this.mergeByMaterial(edge, pick));
    const pts: number[] = [];
    for (let x = 0; x <= r.w; x++) pts.push(x, 0.004, 0, x, 0.004, r.d);
    for (let z = 0; z <= r.d; z++) pts.push(0, 0.004, z, r.w, 0.004, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(geo, this.gridMat);
    grid.userData.grid = true;
    grid.visible = this.s.arranging || this.s.planView;
    g.add(grid);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), this.handleMat);
    h.position.set(r.w, 0.22, r.d);
    h.visible = this.s.arranging && !r.locked;
    h.userData.pick = { type: 'handle', id: r.id } satisfies Pick;
    g.add(h);
    this.handles.set(r.id, h);
    this.levelGroups.get(r.levelKey)?.add(g);
    this.roomGroups.set(r.id, g);
  }

  /**
   * A floor plan's proposed room (D266): not a room yet, so no walls and no floor of its own; a
   * translucent violet floor and a dashed violet outline ("dashed means not confirmed", violet is
   * AI's), the metre grid and the amber corner to resize it by.
   */
  private buildProposal(r: Room): void {
    const g = new THREE.Group();
    g.position.set(r.x, 0, r.z);
    g.userData = { type: 'room', id: r.id };
    const pick: Pick = { type: 'room', id: r.id };
    const violet = css('--violet') || '#5B3CC4';
    const soft = css('--violet-soft') || '#EEEAFD';
    const fill = new THREE.Mesh(
      new THREE.BoxGeometry(r.w, 0.02, r.d),
      new THREE.MeshBasicMaterial({
        color: soft,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    fill.position.set(r.w / 2, 0.012, r.d / 2);
    fill.userData.pick = pick;
    fill.renderOrder = 2;
    g.add(fill);
    const edge = new THREE.BufferGeometry().setFromPoints(
      [
        [0, 0],
        [r.w, 0],
        [r.w, r.d],
        [0, r.d],
        [0, 0],
      ].map(([x, z]) => new THREE.Vector3(x, 0.03, z)),
    );
    const line = new THREE.Line(
      edge,
      new THREE.LineDashedMaterial({ color: violet, dashSize: 0.25, gapSize: 0.15 }),
    );
    line.computeLineDistances();
    line.renderOrder = 3;
    g.add(line);
    const pts: number[] = [];
    for (let x = 0; x <= r.w; x++) pts.push(x, 0.02, 0, x, 0.02, r.d);
    for (let z = 0; z <= r.d; z++) pts.push(0, 0.02, z, r.w, 0.02, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const grid = new THREE.LineSegments(geo, this.gridMat);
    grid.userData.grid = true;
    grid.visible = this.s.arranging || this.s.planView;
    g.add(grid);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), this.handleMat);
    h.position.set(r.w, 0.22, r.d);
    h.visible = this.s.arranging;
    h.userData.pick = { type: 'handle', id: r.id } satisfies Pick;
    g.add(h);
    this.handles.set(r.id, h);
    this.levelGroups.get(r.levelKey)?.add(g);
    this.roomGroups.set(r.id, g);
  }

  /** The plan images, each a plane at the found scale under its floor's proposals, drawn in the
   * plan view only at 35% (D266). The texture comes from the plan's own signed URL. */
  private buildUnderlays(): void {
    for (const u of this.underlays) {
      const level = this.levelGroups.get(u.levelKey);
      if (!level) continue;
      let tex = this.underlayTextures.get(u.url);
      if (!tex) {
        tex = new THREE.TextureLoader().load(u.url, () => this.request());
        tex.colorSpace = THREE.SRGBColorSpace;
        this.underlayTextures.set(u.url, tex);
      }
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(u.w, u.h),
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        }),
      );
      plane.rotation.x = -Math.PI / 2;
      plane.renderOrder = 1;
      const holder = new THREE.Group();
      holder.position.set(u.cx, 0.006, u.cz);
      // A quarter turn clockwise as the plan view shows it, and the plan's straightening.
      holder.rotation.y = -(u.quarter * Math.PI) / 2 + (u.skewDeg * Math.PI) / 180;
      holder.add(plane);
      holder.userData.underlay = true;
      holder.visible = this.s.planView;
      level.add(holder);
    }
  }

  /** The plan images under a floor plan's proposals (D266), or none. */
  setUnderlays(list: readonly Underlay[]): void {
    this.underlays = [...list];
    this.rebuild();
  }

  /** Checking a floor plan (D266): only proposals move, and nothing new is drawn. */
  setReviewing(on: boolean): void {
    this.reviewing = on;
    if (on) this.setTool('move');
  }

  private buildItem(it: Item): void {
    const old = this.itemGroups.get(it.id);
    if (old) {
      old.removeFromParent();
      this.pinMeshes = this.pinMeshes.filter((p) => p.userData.item !== it.id);
    }
    const m = mapModel(it.model);
    const r = this.roomOf(it.roomId);
    if (!r) return;
    const pick: Pick = { type: 'item', id: it.id };
    const wrap = new THREE.Group();
    wrap.userData = { type: 'item', id: it.id };
    const parts = new THREE.Group();
    parts.position.set(-m.w / 2, 0, -m.d / 2);
    let body: THREE.Group;
    const real = this.quality === 'detailed' ? readyModel(it.model) : undefined;
    if (real) {
      body = new THREE.Group();
      body.position.copy(parts.position);
      const c = real.clone(true);
      c.position.set(m.w / 2, 0, m.d / 2);
      body.add(c);
      c.traverse((o) => {
        if (isMesh(o)) o.userData.pick = pick;
      });
    } else {
      // On an arm a monitor is drawn without its own stand (#137).
      const host = it.on ? this.itemOf(it.on) : undefined;
      const armed = host && carryOf(host.model) === 'arm' && this.BUILD[`${it.model}_on_arm`];
      const cacheKey = armed ? `${it.model}_on_arm` : it.model;
      let d = this.drawn.get(cacheKey);
      if (!d) {
        // A Poly Haven model's stand-in, else the shape's own drawing, else its stand-in (the
        // tall plant has no model of its own and is drawn as a plant).
        const key = armed
          ? cacheKey
          : m.glb
            ? m.simple
            : this.BUILD[it.model]
              ? it.model
              : m.simple;
        const build = key ? this.BUILD[key] : undefined;
        if (build) build(parts, m.w, m.d);
        else block(parts, it.model, this.F);
        d = this.mergeByMaterial(parts, null);
        this.drawn.set(cacheKey, d);
      }
      body = d.clone(true);
      body.traverse((o) => {
        if (isMesh(o)) o.userData = { pick };
      });
    }
    // #484: a thing with a real size is drawn at it, standing at its middle: a drawn block
    // stretches to it, a model scales evenly to the largest that fits inside it (never stretched).
    let shown: THREE.Object3D = body;
    if (it.size) {
      const sized = new THREE.Group();
      sized.add(body);
      const sx = it.size.w / m.w;
      const sy = it.size.h / (m.h ?? m.top ?? 0.3);
      const sz = it.size.d / m.d;
      const k = Math.min(sx, sy, sz);
      if (real) sized.scale.set(k, k, k);
      else sized.scale.set(sx, sy, sz);
      shown = sized;
    }
    shown.updateMatrixWorld(true);
    const top = new THREE.Box3().setFromObject(shown).max.y;
    wrap.userData.top = top;
    wrap.userData.body = body;
    wrap.add(shown);
    const flags = this.info.flags(it.id);
    flags.forEach((kind, i) => {
      const pin = new THREE.Group();
      const mt = this.pinMat(kind);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), mt);
      head.position.y = 0.36;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.28, 8), mt);
      stem.position.y = 0.14;
      pin.add(head, stem);
      pin.position.set(i * 0.26 - (flags.length - 1) * 0.13, top + 0.04, 0);
      pin.userData = { pinKind: kind, item: it.id };
      wrap.add(pin);
      this.pinMeshes.push(pin);
    });
    this.levelGroups.get(r.levelKey)?.add(wrap);
    this.itemGroups.set(it.id, wrap);
    this.placeItem(it);
    this.paint({ type: 'item', id: it.id });
    this.applyPin(it);
    if (this.part?.item === it.id) this.drawPart();
  }

  // ---- Compartments (#238): outlined inside furniture's shape, the picked one lit -----------

  /**
   * Shows furniture's compartments: each outlined on its front, `partId` lit (null: none). A null
   * item clears them. Drawn on the item's own group, a few lines and one plane, so it costs
   * nothing until something is selected.
   */
  setPart(itemId: string | null, partId: string | null): void {
    this.part = itemId ? { item: itemId, id: partId } : null;
    this.drawPart();
    this.request();
  }

  private drawPart(): void {
    if (this.partGroup) {
      this.partGroup.removeFromParent();
      this.partGroup.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (g) g.dispose();
      });
      this.partGroup = null;
    }
    const sel = this.part;
    const it = sel ? this.itemOf(sel.item) : undefined;
    const wrap = it ? this.itemGroups.get(it.id) : undefined;
    if (!sel || !it?.grid || !it.compartments?.length || !wrap) return;
    const m = mapModel(it.model);
    const boxes = compartmentBoxes(it.model, it.grid, it.compartments);
    const g = new THREE.Group();
    g.position.set(-m.w / 2, 0, -m.d / 2);
    const lines: THREE.BufferGeometry[] = [];
    for (const [id, b] of boxes) {
      const front = b.z + b.d / 2 + 0.004;
      const edges = new THREE.EdgesGeometry(new THREE.PlaneGeometry(b.w, b.h));
      edges.translate(b.x, b.y, front);
      lines.push(edges);
      if (id === sel.id) {
        const fill = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), this.partFill);
        fill.position.set(b.x, b.y, front);
        fill.renderOrder = 2;
        g.add(fill);
      }
    }
    if (lines.length) g.add(new THREE.LineSegments(mergeGeometries(lines), this.partLine));
    for (const l of lines) l.dispose();
    g.userData.part = true;
    wrap.add(g);
    this.partGroup = g;
  }

  /** The compartment of `it` under a screen point, from where the ray meets the furniture. */
  private partAt(x: number, y: number, it: Item): string | null {
    const wrap = this.itemGroups.get(it.id);
    if (!wrap || !it.grid || !it.compartments?.length) return null;
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    const hit = this.ray
      .intersectObject(wrap, true)
      .find((h) => !(h.object.parent?.userData.part || h.object.userData.part));
    const at = hit ?? this.ray.intersectObject(wrap, true)[0];
    if (!at) return null;
    const m = mapModel(it.model);
    const local = wrap.worldToLocal(at.point.clone());
    return compartmentAt(compartmentBoxes(it.model, it.grid, it.compartments), {
      x: local.x + m.w / 2,
      y: local.y,
    });
  }

  private placeItem(it: Item | undefined): void {
    if (!it) return;
    const g = this.itemGroups.get(it.id);
    const r = this.roomOf(it.roomId);
    if (!g || !r) return;
    const f = fp(it);
    g.position.set(r.x + it.x + f.w / 2, this.baseY(it), r.z + it.z + f.d / 2);
    g.rotation.y = -(it.rot * Math.PI) / 180;
    // #138: in the plan view a wall thing is a strip along its wall.
    const d = it.size?.d ?? mapModel(it.model).d;
    if (this.s.planView && it.hang !== undefined && d > STRIP) {
      g.scale.set(1, 1, STRIP / d);
      const back = turnOffset(0, -(d - STRIP) / 2, it.rot);
      g.position.x += back.x;
      g.position.z += back.z;
    } else g.scale.set(1, 1, 1);
  }

  private bodyOf = (it: Item) =>
    this.itemGroups.get(it.id)?.userData.body as THREE.Group | undefined;
  private topOf = (it: Item) =>
    (this.itemGroups.get(it.id)?.userData.top as number | undefined) ?? 1;

  // ---- Floor batches: everything on a floor drawn as one batch per material ------------------
  // Each part keeps its own slot, so selecting, hovering or focusing only flips visibility. A
  // selected or hovered thing (and whatever stands on it) shows its own body instead.

  /** Plain float position/normal/uv, so every part of a material fits one batch. */
  private flatGeo(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const hit = this.flat.get(g);
    if (hit) return hit;
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) {
      const a = g.getAttribute(name);
      if (!a) continue;
      const arr = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++)
        for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.getComponent(i, k);
      out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
    }
    const pos = out.getAttribute('position');
    if (!out.getAttribute('uv') && pos)
      out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
    if (g.index) out.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
    this.flat.set(g, out);
    return out;
  }

  private batchFloor(lvl: string): void {
    const old = this.floorBatches.get(lvl);
    if (old) {
      for (const bm of old.list) {
        bm.removeFromParent();
        bm.dispose();
      }
    }
    this.floorBatches.delete(lvl);
    const lg = this.levelGroups.get(lvl);
    if (!lg) return;
    lg.updateMatrixWorld(true);
    const invL = lg.matrixWorld.clone().invert();
    const byMat = new Map<
      string,
      {
        mat: THREE.Material;
        geos: Set<THREE.BufferGeometry>;
        parts: { it: Item; geo: THREE.BufferGeometry; m: THREE.Matrix4 }[];
      }
    >();
    for (const it of this.plan.items) {
      if (this.itemLevel(it) !== lvl || !this.itemGroups.has(it.id)) continue;
      this.bodyOf(it)?.traverse((o) => {
        if (!isMesh(o)) return;
        const mat = this.baseOf(o);
        const key = `${mat.uuid}|${o.geometry.index ? 'i' : 'n'}`;
        let e = byMat.get(key);
        if (!e) {
          e = { mat, geos: new Set(), parts: [] };
          byMat.set(key, e);
        }
        e.geos.add(o.geometry);
        e.parts.push({
          it,
          geo: o.geometry,
          m: new THREE.Matrix4().multiplyMatrices(invL, o.matrixWorld),
        });
      });
    }
    const list: THREE.BatchedMesh[] = [];
    const slots = new Map<string, Slot[]>();
    for (const e of byMat.values()) {
      let vtx = 0;
      let idx = 0;
      for (const g of e.geos) {
        vtx += g.attributes.position?.count ?? 0;
        idx += g.index ? g.index.count : 0;
      }
      for (const isFade of [false, true]) {
        const bm = new THREE.BatchedMesh(
          e.parts.length,
          vtx,
          idx || vtx,
          isFade ? this.fade(e.mat) : e.mat,
        );
        const gid = new Map<THREE.BufferGeometry, number>();
        for (const g of e.geos) gid.set(g, bm.addGeometry(this.flatGeo(g)));
        for (const p of e.parts) {
          const id = bm.addInstance(gid.get(p.geo) ?? 0);
          bm.setMatrixAt(id, p.m);
          const list2 = slots.get(p.it.id) ?? [];
          list2.push({ bm, id, fade: isFade });
          slots.set(p.it.id, list2);
        }
        bm.castShadow = !isFade && !e.mat.transparent;
        bm.receiveShadow = true;
        bm.sortObjects = !!(e.mat.transparent || isFade);
        lg.add(bm);
        list.push(bm);
      }
    }
    this.floorBatches.set(lvl, { list, slots });
    this.showBatches();
  }

  private soloIds(): Set<string> {
    const ids = new Set<string>();
    for (const sel of [this.s.selected, this.hovered]) {
      if (sel?.type !== 'item') continue;
      ids.add(sel.id);
      for (const d of standingOn(this.plan.items, sel.id)) ids.add(d);
    }
    return ids;
  }

  /** Which copy shows: the thing's own body (solo), its faded batch slot, or its normal one. */
  private showBatches(): void {
    const solo = this.soloIds();
    for (const { slots } of this.floorBatches.values()) {
      for (const [id, list] of slots) {
        const it = this.itemOf(id);
        if (!it) continue;
        const own = solo.has(id);
        const faded = !!this.s.focused && it.roomId !== this.s.focused;
        const gone = this.unseen(it);
        for (const s of list) s.bm.setVisibleAt(s.id, !gone && !own && s.fade === faded);
        const body = this.bodyOf(it);
        if (body) body.visible = own && !gone;
      }
    }
    this.request();
  }

  private buildFloor(key: string): void {
    if (this.built.has(key)) return;
    this.built.add(key);
    for (const it of this.plan.items) if (this.itemLevel(it) === key) this.buildItem(it);
    this.batchFloor(key);
  }

  private rebuild(): void {
    this.world.clear();
    this.levelGroups.clear();
    this.roomGroups.clear();
    this.itemGroups.clear();
    this.handles.clear();
    for (const b of this.floorBatches.values()) for (const bm of b.list) bm.dispose();
    this.floorBatches.clear();
    this.pinMeshes = [];
    this.walls = [];
    this.wallHidden.clear();
    for (const l of this.plan.levels) {
      const g = new THREE.Group();
      this.world.add(g);
      this.levelGroups.set(l.key, g);
    }
    for (const r of this.plan.rooms) this.buildRoom(r);
    this.buildUnderlays();
    this.built.clear();
    this.applyLevels();
    this.applyColours();
    this.applyFocus();
  }

  // ---- Real models: fetched only for the floors in view ----------------------------------------

  private ensureModels(): void {
    if (this.quality !== 'detailed') return;
    const inView = new Set(
      this.s.allFloors ? this.plan.levels.map((l) => l.key) : [this.s.levelKey],
    );
    for (const it of this.plan.items) {
      if (!hasGlb(it.model) || wasRequested(it.model)) continue;
      const lvl = this.itemLevel(it);
      if (!lvl || !inView.has(lvl)) continue;
      const glb = mapModel(it.model).glb;
      void loadModel(it.model).then(() => {
        if (this.disposed || !readyModel(it.model)) return;
        const touched = new Set<string>();
        for (const t of this.plan.items) {
          const tl = this.itemLevel(t);
          if (mapModel(t.model).glb !== glb || !tl || !this.built.has(tl)) continue;
          this.buildItem(t);
          for (const c of standingOn(this.plan.items, t.id)) this.placeItem(this.itemOf(c));
          touched.add(tl);
        }
        for (const lvl2 of touched) this.batchFloor(lvl2);
        this.request();
      });
      this.request();
    }
  }

  // ---- Floors --------------------------------------------------------------------------------

  private applyLevels(): void {
    for (const l of this.plan.levels) {
      const g = this.levelGroups.get(l.key);
      if (!g) continue;
      g.visible = this.s.allFloors || l.key === this.s.levelKey;
      g.position.y = this.levelY(l.key);
      if (g.visible) this.buildFloor(l.key);
    }
    // Shadows across stacked floors only confuse, and double the work.
    this.sun.castShadow = this.shadows && !this.s.allFloors;
    this.ensureModels();
    this.request();
  }

  setLevel(key: string, fit = true): void {
    if (this.levelIndex(key) < 0) return;
    const changed = this.s.allFloors || key !== this.s.levelKey;
    this.s.allFloors = false;
    this.s.levelKey = key;
    this.s.focused = null;
    const sel = this.s.selected;
    if (sel) {
      const lvl =
        sel.type === 'item' ? this.itemLevel(this.itemOf(sel.id)) : this.roomOf(sel.id)?.levelKey;
      if (lvl !== key) this.select(null, false);
    }
    this.applyLevels();
    this.applyFocus();
    if (fit && changed) this.fitLevel(false);
    this.emit();
  }

  showAll(): void {
    if (this.s.arranging) this.setArranging(false);
    if (this.s.planView) this.setPlanView(false, false);
    this.select(null, false);
    this.s.allFloors = true;
    this.s.focused = null;
    this.applyLevels();
    this.applyFocus();
    this.fitAll(false);
    this.emit();
  }

  // ---- Camera --------------------------------------------------------------------------------

  private placeCamera(): void {
    const { view, camera, sun } = this;
    const r = 160;
    if (this.s.planView) {
      camera.up.set(0, 0, -1);
      camera.position.set(view.target.x, view.target.y + 150, view.target.z + 0.001);
    } else {
      camera.up.set(0, 1, 0);
      camera.position.set(
        view.target.x + r * Math.cos(ELEV) * Math.sin(view.az),
        view.target.y + r * Math.sin(ELEV),
        view.target.z + r * Math.cos(ELEV) * Math.cos(view.az),
      );
    }
    camera.lookAt(view.target);
    this.applyWalls();
    const w = this.stage.clientWidth || 1;
    const h = this.stage.clientHeight || 1;
    const half = view.span / 2 / view.zoom;
    const aspect = w / h;
    camera.left = -half * aspect;
    camera.right = half * aspect;
    camera.top = half;
    camera.bottom = -half;
    camera.updateProjectionMatrix();
    sun.position.set(view.target.x + 16, view.target.y + 40, view.target.z + 24);
    sun.target.position.copy(view.target);
    const s = Math.max(16, half * aspect * 1.5);
    // logical-css-ignore: the shadow camera's frustum, not layout
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 180 }); // logical-css-ignore
    sun.shadow.camera.updateProjectionMatrix();
  }

  /**
   * A wall between the camera and its room drops to a curb, and stands again as the view turns
   * away (walls.ts); every room's walls face the same two ways, so one turn sets them all. The
   * plan view keeps them standing. Runs every frame of a turn, so it allocates nothing.
   */
  private applyWalls(): void {
    // The plan view stands every wall, so everything on them shows (as strips).
    const az = this.s.planView ? Number.POSITIVE_INFINITY : this.view.az;
    if (az === this.wallAz) return;
    this.wallAz = az;
    let changed = false;
    for (const m of this.walls) {
      const full = m.userData.full as number;
      const now = this.s.planView ? full : wallHeight(m.userData.side as MapWall, az, full);
      m.scale.y = now / full;
      // What hangs on it goes as it drops (#138).
      for (const h of m.userData.hung as Hung[]) {
        const hide = !hungShown(now, h.mid);
        if (hide === this.wallHidden.has(h.id)) continue;
        if (hide) this.wallHidden.add(h.id);
        else this.wallHidden.delete(h.id);
        changed = true;
      }
    }
    if (changed) {
      this.showBatches();
      this.applyPins();
    }
  }

  private boundsOfRooms(list: readonly Room[]): THREE.Box3 {
    const b = new THREE.Box3();
    for (const r of list) {
      const y = this.levelY(r.levelKey);
      b.expandByPoint(new THREE.Vector3(r.x, y, r.z));
      b.expandByPoint(new THREE.Vector3(r.x + r.w, y + 2, r.z + r.d));
    }
    if (b.isEmpty()) b.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 2, 4));
    return b;
  }

  private fitTo(b: THREE.Box3, animate = true, az?: number): void {
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    const w = this.stage.clientWidth || 1;
    const full = this.stage.clientHeight || 1;
    // Frame it in the part of the map the top bar and the bottom controls leave clear, and, in
    // the plan view, beside a panel standing at one side (a floor plan's review, D266).
    const { top, bottom } = this.reserved();
    const side = this.s.planView ? this.sideReserved() : { west: 0, east: 0 };
    const h = Math.max(80, full - top - bottom);
    const wClear = Math.max(80, w - side.west - side.east);
    const ext = this.s.planView
      ? { x: s.x, y: s.z }
      : {
          x: (s.x + s.z) * Math.SQRT1_2,
          y: (s.x + s.z) * Math.SQRT1_2 * Math.sin(ELEV) + s.y * Math.cos(ELEV),
        };
    const zoom = Math.max(
      0.2,
      Math.min(
        10,
        (this.view.span * (wClear / full)) / (ext.x * 1.08),
        (this.view.span * (h / full)) / (ext.y * 1.1),
      ),
    );
    // Centre it in that part: the camera looks at a point the difference above the middle.
    const units = ((this.view.span / zoom) * ((top - bottom) / 2)) / full;
    const away = this.s.planView
      ? new THREE.Vector3(0, 0, -units)
      : new THREE.Vector3(
          -Math.sin(az ?? this.view.az),
          0,
          -Math.cos(az ?? this.view.az),
        ).multiplyScalar(units / Math.sin(ELEV));
    const across = ((this.view.span / zoom) * ((side.east - side.west) / 2)) / full;
    const target = new THREE.Vector3(c.x + across, this.s.allFloors ? c.y - 1 : 0, c.z).add(away);
    this.tween({ target, zoom, ...(az === undefined ? {} : { az }) }, animate);
  }

  /** A tall panel at one side of the map (`data-map-side`): the width it covers on the canvas's
   * west or east side (the canvas is never mirrored; in Arabic the panel is on its west). */
  private sideReserved(): { west: number; east: number } {
    const s = this.stage.getBoundingClientRect();
    let west = 0;
    let east = 0;
    for (const el of this.stage.querySelectorAll<HTMLElement>('[data-map-side]')) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.width > s.width * 0.6 || r.height < s.height / 2) continue;
      if (r.x - s.x > s.width / 2) east = Math.max(east, s.x + s.width - r.x + 8);
      else if (s.x + s.width - (r.x + r.width) > s.width / 2)
        west = Math.max(west, r.x + r.width - s.x + 8);
    }
    return { west, east };
  }

  fitLevel = (animate = true): void =>
    this.fitTo(
      this.boundsOfRooms(this.plan.rooms.filter((r) => r.levelKey === this.s.levelKey)),
      animate,
    );

  fitAll = (animate = true): void => {
    if (this.s.allFloors) this.fitTo(this.boundsOfRooms(this.plan.rooms), animate);
    else this.fitLevel(animate);
  };

  zoomBy(f: number): void {
    this.tween({ zoom: Math.max(0.2, Math.min(10, this.view.zoom * f)) });
  }

  turnBy(quarters: number): void {
    const az = this.view.az + (quarters * Math.PI) / 2;
    this.tween({ az });
    if (this.s.focused) writeTurn(this.s.focused, az);
  }

  /**
   * The turn a room opens at (#150): the one it was last left at on this device, else facing the
   * front of its screens, else none (the view keeps its turn). The short way round.
   */
  private roomTurn(roomId: string): number | undefined {
    const rot = screensFacing(this.plan.items, roomId);
    const want = readTurn(roomId) ?? (rot === null ? null : facingAz(rot));
    return want === null ? undefined : nearestTurn(this.view.az, want);
  }

  /** Home: out of a room, else the whole floor. */
  home(): void {
    if (this.s.focused) this.up();
    else this.fitAll();
  }

  // ---- Render on demand, and measure it --------------------------------------------------------

  request = (): void => {
    if (this.pending || this.disposed) return;
    this.pending = true;
    requestAnimationFrame(this.frame);
  };

  private frame = (now: number): void => {
    this.pending = false;
    if (this.disposed) return;
    this.stepTween(now);
    this.placeCamera();
    this.renderer.render(this.scene, this.camera);
    if (this.firstDraw === null) this.firstDraw = performance.now() - T0;
    if (this.last && now - this.last < 250) {
      this.frames.push(now);
      this.worst = Math.max(this.worst, now - this.last);
    }
    this.last = now;
    this.frames = this.frames.filter((t) => now - t < 1000);
    this.placeLabels();
    if (this.events.onStats) {
      const i = this.renderer.info.render;
      const ms = modelStats();
      this.events.onStats({
        fps: this.frames.length > 1 ? this.frames.length : null,
        worst: this.worst || null,
        calls: i.calls,
        triangles: i.triangles,
        models: ms.count,
        bytes: ms.bytes,
        loading: ms.loading,
        failed: ms.failed,
        firstDraw: this.firstDraw,
      });
    }
    if (this.busy > 0 || this.tw) this.request();
  };

  private tween(to: { target?: THREE.Vector3; zoom?: number; az?: number }, animate = true): void {
    if (!animate || reducedMotion()) {
      if (to.target) this.view.target.copy(to.target);
      if (to.zoom) this.view.zoom = to.zoom;
      if (to.az !== undefined) this.view.az = to.az;
      this.request();
      return;
    }
    this.tw = {
      from: { target: this.view.target.clone(), zoom: this.view.zoom, az: this.view.az },
      to,
      start: performance.now(),
      dur: 420,
    };
    this.request();
  }

  private stepTween(now: number): void {
    const tw = this.tw;
    if (!tw) return;
    let k = Math.min(1, (now - tw.start) / tw.dur);
    k = 1 - (1 - k) ** 3;
    if (tw.to.target) this.view.target.lerpVectors(tw.from.target, tw.to.target, k);
    if (tw.to.zoom) this.view.zoom = tw.from.zoom + (tw.to.zoom - tw.from.zoom) * k;
    if (tw.to.az !== undefined) this.view.az = tw.from.az + (tw.to.az - tw.from.az) * k;
    if (k >= 1) this.tw = null;
  }

  // ---- Labels --------------------------------------------------------------------------------

  private placeLabels(): void {
    const want: {
      html: string;
      at: THREE.Vector3;
      cls: string;
      center?: boolean;
      priority: number;
    }[] = [];
    const focusIds = new Set(
      [this.s.selected, this.hovered].filter((x) => x?.type === 'item').map((x) => x?.id),
    );
    const { planView, focused, allFloors, levelKey } = this.s;
    if (allFloors) {
      for (const l of this.plan.levels) {
        const rs = this.plan.rooms.filter((r) => r.levelKey === l.key);
        if (!rs.length) continue;
        const minX = Math.min(...rs.map((r) => r.x));
        const maxZ = Math.max(...rs.map((r) => r.z + r.d));
        want.push({
          html: esc(l.name),
          at: new THREE.Vector3(minX - 0.4, this.levelY(l.key) + 0.4, maxZ + 0.4),
          cls: 'map-label level',
          priority: LABEL_PRIORITY.level,
        });
      }
    } else {
      const size = this.info.text.roomSize;
      for (const r of this.plan.rooms) {
        if (r.levelKey !== levelKey || (focused && focused !== r.id)) continue;
        want.push({
          html:
            planView && size
              ? `${esc(r.name)}\n<small>${esc(size(r.w, r.d))}</small>`
              : esc(r.name),
          at: new THREE.Vector3(
            r.x + r.w / 2,
            planView ? 0 : this.outdoors(r) ? 1.1 : 1.45,
            r.z + (planView ? 0.3 : 0.1),
          ),
          cls: 'map-label',
          priority: LABEL_PRIORITY.room,
        });
      }
      const close = this.view.zoom > 1.8 || !!focused;
      if (focused || planView) {
        for (const it of this.plan.items) {
          if (this.itemLevel(it) !== levelKey || (focused && it.roomId !== focused)) continue;
          const n = this.info.countIn(it);
          if (!planView && n === null) continue;
          if ((planView && it.on) || this.unseen(it)) continue;
          const g = this.itemGroups.get(it.id);
          if (!g) continue;
          let html: string;
          if (planView) {
            const onIt = childrenOn(this.plan.items, it.id).map((c) => c.name);
            html = `<b>${esc(it.name)}</b>${n !== null ? `${esc(this.info.text.sep)}${n}` : ''}`;
            if (close && onIt.length)
              html += `\n${esc(onIt.map((x) => this.info.text.onIt(x)).join('\n'))}`;
            const first = close ? this.info.preview(it) : [];
            if (first.length) {
              const rest = this.info.insideCount(it) - first.length;
              html += `\n${esc(first.map((c) => `${c.name}${c.quantity > 1 ? ` ×${c.quantity}` : ''}`).join('\n'))}${rest > 0 ? `\n${esc(this.info.text.more(rest))}` : ''}`;
            }
          } else html = `${n}`;
          want.push({
            html,
            at: new THREE.Vector3(
              g.position.x,
              planView ? 0 : this.topOf(it) + g.position.y,
              g.position.z,
            ),
            cls: planView ? 'map-label small' : 'map-label count',
            center: planView,
            priority: focusIds.has(it.id) ? LABEL_PRIORITY.focus : LABEL_PRIORITY.contents,
          });
        }
      }
    }
    const w = this.stage.clientWidth;
    const h = this.stage.clientHeight;
    // Place and measure every label, then keep those that fit (declutter.ts): nothing is cut off
    // and no text is written over other text or the map's controls.
    const placed = want.map((l, i) => {
      let el = this.pool[i];
      if (!el) {
        el = document.createElement('div');
        this.labelsEl.append(el);
        this.pool[i] = el;
      }
      const v = l.at.clone().project(this.camera);
      el.className = l.cls;
      if (el._html !== l.html) {
        el.innerHTML = l.html;
        el._html = l.html;
      }
      el.hidden = false;
      const bw = el.offsetWidth;
      const bh = el.offsetHeight;
      // Never cut off at the edge: slide it in instead.
      const x = Math.min(Math.max(((v.x + 1) / 2) * w, bw / 2 + 6), w - bw / 2 - 6);
      const y = ((1 - v.y) / 2) * h;
      const top = l.center ? y - bh / 2 : y - bh;
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${l.center ? '-50%' : '-100%'})`;
      return {
        el,
        off: Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05,
        box: { x: x - bw / 2, y: top, w: bw, h: bh, priority: l.priority },
      };
    });
    const shown = declutter(
      placed.map((p) => p.box),
      { w, h },
      this.obstacles(),
    );
    placed.forEach((p, i) => {
      p.el.hidden = p.off || !shown[i];
    });
    for (let i = want.length; i < this.pool.length; i++) {
      const el = this.pool[i];
      if (el) el.hidden = true;
    }
  }

  /** The controls drawn over the map (marked `data-map-obstacle`), in the map's pixels. */
  private obstacles(): Rect[] {
    const s = this.stage.getBoundingClientRect();
    const out: Rect[] = [];
    for (const el of this.stage.querySelectorAll<HTMLElement>('[data-map-obstacle]')) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height)
        out.push({ x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height });
    }
    return out;
  }

  /** The map's top and bottom pixels taken by its controls, which a fit leaves clear. */
  private reserved(): { top: number; bottom: number } {
    const s = this.stage.getBoundingClientRect();
    let top = 0;
    let bottom = 0;
    for (const el of this.stage.querySelectorAll<HTMLElement>('[data-map-reserve]')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (el.dataset.mapReserve === 'top') top = Math.max(top, r.bottom - s.top);
      else if (r.top - s.top > s.height / 2) bottom = Math.max(bottom, s.bottom - r.top);
    }
    return { top: top + 8, bottom: bottom + 8 };
  }

  // ---- Selection, hover and focus: one painter decides each mesh's look ------------------------

  private baseOf(m: THREE.Mesh): THREE.Material {
    if (!m.userData.base) m.userData.base = m.material;
    return m.userData.base as THREE.Material;
  }

  private tinted(cache: Map<THREE.Material, THREE.Material>, src: THREE.Material, k: number) {
    let g = cache.get(src);
    if (!g) {
      const c = src.clone() as THREE.MeshStandardMaterial;
      if (c.emissive) {
        c.emissive = new THREE.Color(css('--amber') || '#F0B03A');
        c.emissiveIntensity = k;
      }
      g = c;
      cache.set(src, g);
    }
    return g;
  }

  private fade(src: THREE.Material): THREE.Material {
    let f = this.fadeMats.get(src);
    if (!f) {
      f = src.clone();
      f.transparent = true;
      f.opacity = 0.12;
      f.depthWrite = false;
      this.fadeMats.set(src, f);
    }
    return f;
  }

  private groupOfId(sel: Sel): THREE.Group | undefined {
    return sel.type === 'room' ? this.roomGroups.get(sel.id) : this.itemGroups.get(sel.id);
  }

  private paint(sel: Sel | null): void {
    if (!sel) return;
    const isSel = same(sel, this.s.selected);
    const isHov = same(sel, this.hovered) && sel.type === 'item';
    this.groupOfId(sel)?.traverse((o) => {
      if (!isMesh(o)) return;
      const pick = o.userData.pick as Pick | undefined;
      if (o.parent?.userData.pinKind || pick?.type === 'handle') return;
      if (sel.type === 'room' && pick?.type !== 'room') return;
      const dim = !!this.s.focused && this.roomIdOf(pick) !== this.s.focused;
      const b = this.baseOf(o);
      o.material = isSel
        ? this.tinted(this.glowMats, b, 0.35)
        : isHov
          ? this.tinted(this.hoverMats, b, 0.14)
          : dim
            ? this.fade(b)
            : b;
    });
  }

  /** Selects a room or thing (null clears), as a tap does. */
  select(sel: Sel | null, emit = true): void {
    const prev = this.s.selected;
    this.s.selected = sel && this.groupOfId(sel) ? sel : null;
    this.paint(prev);
    this.paint(this.s.selected);
    this.showBatches();
    if (this.wallHidden.size) this.applyPins();
    this.request();
    if (emit) this.emit();
  }

  private applyFocus(): void {
    for (const id of this.roomGroups.keys()) this.paint({ type: 'room', id });
    for (const id of this.itemGroups.keys()) this.paint({ type: 'item', id });
    this.showBatches();
    this.applyPins();
  }

  /** Into a room: the camera moves to it and everything else fades. `animate: false` starts
   * there, for a map that opens on a room (a place's page, #190). */
  drill(roomId: string, animate = true): void {
    const r = this.roomOf(roomId);
    if (!r) return;
    if (this.s.allFloors || r.levelKey !== this.s.levelKey) this.setLevel(r.levelKey, false);
    this.s.focused = roomId;
    this.applyFocus();
    this.fitTo(this.boundsOfRooms([r]), animate, this.roomTurn(roomId));
    this.emit();
  }

  /** Out of the room, back to the floor. */
  up(): void {
    this.s.focused = null;
    this.applyFocus();
    this.fitLevel();
    this.emit();
  }

  private applyPin(it: Item): void {
    for (const p of this.pinMeshes) {
      if (p.userData.item !== it.id) continue;
      const kind = p.userData.pinKind as MapAttentionKind;
      p.visible =
        this.shown[kind] && (!this.s.focused || it.roomId === this.s.focused) && !this.unseen(it);
    }
  }

  private applyPins(): void {
    for (const p of this.pinMeshes) {
      const it = this.itemOf(p.userData.item as string);
      const kind = p.userData.pinKind as MapAttentionKind;
      p.visible =
        !!it &&
        this.shown[kind] &&
        (!this.s.focused || it.roomId === this.s.focused) &&
        !this.unseen(it);
    }
    this.request();
  }

  // ---- Hover (mouse only): name, short ID and what's inside, without a click -------------------

  private doHover = (): void => {
    this.hoverPending = false;
    if (!this.hoverAt) return;
    const [x, y] = this.hoverAt;
    const p = this.pick(x, y);
    let sel: Sel | null = null;
    let html = '';
    if (this.s.allFloors) {
      const lvl =
        p && (p.type === 'room' ? this.roomOf(p.id)?.levelKey : this.itemLevel(this.itemOf(p.id)));
      const level = this.plan.levels.find((l) => l.key === lvl);
      if (level)
        html = `<b>${esc(level.name)}</b>${esc(this.info.text.sep)}${esc(this.info.text.openFloor)}`;
    } else if (p?.type === 'item') {
      const it = this.itemOf(p.id);
      if (it) {
        const n = this.info.countIn(it);
        sel = { type: 'item', id: it.id };
        // Names first: the code only for a printed label, as in every list.
        const code =
          it.labelPrinted && it.shortCode ? ` <small>${esc(printed(it.shortCode))}</small>` : '';
        const stairs = it.model === 'stairs' || it.model === 'stairwell';
        html = `<b>${esc(it.name)}</b>${code}${n !== null ? `<br>${esc(this.info.text.inside(n))}` : ''}${stairs ? `<br>${esc(this.info.text.changeFloor)}` : ''}`;
      }
    } else if (p?.type === 'room') {
      const r = this.roomOf(p.id);
      if (r) html = `<b>${esc(r.name)}</b>`;
    }
    this.setHover(sel);
    this.tip.hidden = !html;
    if (html) {
      this.tip.innerHTML = html;
      const rc = this.stage.getBoundingClientRect();
      this.tip.style.transform = `translate(${x - rc.left + 14}px, ${y - rc.top + 14}px)`;
    }
    // #301: in Arrange the selected room can be picked up by its floor.
    const grab =
      this.s.arranging &&
      this.s.tool === 'move' &&
      p?.type === 'room' &&
      same(this.s.selected, { type: 'room', id: p.id });
    this.canvas.style.cursor = grab ? 'grab' : p && p.type !== 'room' ? 'pointer' : '';
  };

  private setHover(sel: Sel | null): void {
    if (same(sel, this.hovered) || (!sel && !this.hovered)) return;
    const prev = this.hovered;
    this.hovered = sel;
    this.paint(prev);
    this.paint(this.hovered);
    this.showBatches();
    if (!sel && !this.hoverAt) this.tip.hidden = true;
    this.request();
  }

  // ---- Arranging ------------------------------------------------------------------------------

  setArranging(on: boolean): void {
    if (on && this.s.allFloors) this.setLevel(this.s.levelKey);
    this.s.arranging = on;
    for (const [id, h] of this.handles) h.visible = on && !this.roomOf(id)?.locked;
    for (const g of this.roomGroups.values()) {
      for (const c of g.children) if (c.userData.grid) c.visible = on || this.s.planView;
    }
    this.setTool('move');
    this.request();
    this.emit();
  }

  setTool(t: Tool): void {
    this.s.tool = t;
    this.events.onHint(t);
    this.emit();
  }

  /** A quarter turn of a thing, carrying what stands on it. */
  turnItem(id: string): void {
    const it = this.itemOf(id);
    if (!it) return;
    turn(this.plan.items, this.plan.rooms, it);
    this.changed();
    this.select({ type: 'item', id }, false);
  }

  /**
   * Arrange, from the keyboard (#301): the selected room one step the way an arrow key points, as
   * the view is turned (layout.ts arrowStep). Null when no room is selected while arranging;
   * `moved: false` when another room is in the way.
   */
  nudgeRoom(key: Arrow, fine = false): { room: Room; moved: boolean } | null {
    const sel = this.s.selected;
    const r = this.s.arranging && sel?.type === 'room' ? this.roomOf(sel.id) : undefined;
    if (!r || r.locked) return null;
    // D267: Shift-arrow moves it 10 cm, an arrow a metre.
    const { dx, dz } = arrowStep(key, this.view.az, this.s.planView, fine ? ROOM_STEP : ARROW_STEP);
    const moved = moveRoom(this.plan.rooms, r, { x: r.x + dx, z: r.z + dz });
    if (moved) {
      this.placeRoom(r);
      this.events.onChange();
    }
    return { room: r, moved };
  }

  /** A room moved (#301): its walls, floor and grid go with it, and everything in it, whose
   * places are the room's own; the floor's batches are made again where they now stand. */
  private placeRoom(r: Room): void {
    this.roomGroups.get(r.id)?.position.set(r.x, 0, r.z);
    for (const it of this.plan.items) if (it.roomId === r.id) this.placeItem(it);
    this.batchFloor(r.levelKey);
    this.request();
  }

  /** The plan changed under the engine (a room's kind, a model, a thing added or removed). */
  changed(): void {
    this.rebuild();
    this.events.onChange();
  }

  private ndc(x: number, y: number): THREE.Vector2 {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  private groundAt(x: number, y: number): THREE.Vector3 | null {
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    return this.ray.ray.intersectPlane(this.plane, new THREE.Vector3());
  }

  private pick(x: number, y: number): Pick | null {
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    // Batched things hide their own bodies, but the bodies still answer the ray.
    const objs: THREE.Object3D[] = [];
    for (const g of this.levelGroups.values()) {
      if (!g.visible) continue;
      g.traverse((o) => {
        const pick = o.userData.pick as Pick | undefined;
        if (isMesh(o) && pick && (o.visible || pick.type === 'item')) objs.push(o);
      });
    }
    for (const h of this.ray.intersectObjects(objs, false)) {
      const p = h.object.userData.pick as Pick;
      if (p.type === 'handle' && !this.s.arranging) continue;
      if (p.type === 'item') {
        const it = this.itemOf(p.id);
        if (it && this.unseen(it)) continue;
      }
      if (this.s.focused && p.type !== 'handle' && this.roomIdOf(p) !== this.s.focused) continue;
      return p;
    }
    return null;
  }

  /** A wall holder (#138) the pointer is on that can take `it`, and where on it (the map's own
   * coordinates): high up, it isn't over the floor point the pointer is over. */
  private wallHostAt(x: number, y: number, it: Item): { host: Item; at: THREE.Vector3 } | null {
    const mine = new Set([it.id, ...standingOn(this.plan.items, it.id)]);
    const objs: THREE.Object3D[] = [];
    for (const h of this.plan.items) {
      if (h.hang === undefined || mine.has(h.id) || this.unseen(h)) continue;
      if (this.itemLevel(h) !== this.s.levelKey || !canPutOn(this.plan.items, h, it)) continue;
      const body = this.bodyOf(h);
      if (body) objs.push(body);
    }
    if (!objs.length) return null;
    this.ray.setFromCamera(this.ndc(x, y), this.camera);
    const hit = this.ray.intersectObjects(objs, true)[0];
    const id = (hit?.object.userData.pick as Pick | undefined)?.id;
    const host = id ? this.itemOf(id) : undefined;
    return hit && host ? { host, at: hit.point } : null;
  }

  private snapshot() {
    const a = [...this.pts.values()];
    const [p, q] = a;
    if (p && q) {
      return {
        n: 2,
        d: Math.hypot(q.x - p.x, q.y - p.y),
        ang: Math.atan2(q.y - p.y, q.x - p.x),
        mx: (p.x + q.x) / 2,
        my: (p.y + q.y) / 2,
      };
    }
    return { n: 1, d: 0, ang: 0, mx: p?.x ?? 0, my: p?.y ?? 0 };
  }

  private listen(): void {
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn, opts));
    };
    const c = this.canvas;
    on(c, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse' || this.pts.size) return;
      this.hoverAt = [e.clientX, e.clientY];
      if (!this.hoverPending) {
        this.hoverPending = true;
        requestAnimationFrame(this.doHover);
      }
    });
    on(c, 'pointerleave', () => {
      this.hoverAt = null;
      this.setHover(null);
      this.tip.hidden = true;
    });
    on(c, 'pointerdown', (e) => this.down(e));
    // A held finger is a room picked up (#301), not the browser's menu.
    on(c, 'contextmenu', (e) => {
      if (this.s.arranging) e.preventDefault();
    });
    on(c, 'pointermove', (e) => this.move(e));
    on(c, 'pointerup', (e) => this.end(e));
    on(c, 'pointercancel', (e) => this.end(e));
    on(
      c,
      'wheel',
      (e) => {
        e.preventDefault();
        this.view.zoom = Math.max(0.2, Math.min(10, this.view.zoom * Math.exp(-e.deltaY * 0.0015)));
        this.request();
      },
      { passive: false },
    );
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.stage);
    this.cleanup.push(() => ro.disconnect());
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', this.applyColours);
    this.cleanup.push(() => mq.removeEventListener('change', this.applyColours));
    const mo = new MutationObserver(this.applyColours);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.cleanup.push(() => mo.disconnect());
  }

  private resize(): void {
    this.renderer.setSize(this.stage.clientWidth, this.stage.clientHeight, false);
    this.request();
  }

  private down(e: PointerEvent): void {
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // A pointer that is already gone can't be captured; the gesture still works.
    }
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.dropHold();
    this.tw = null;
    this.busy++;
    this.tip.hidden = true;
    this.plane.constant = -this.view.target.y;
    this.gesture = {
      start: performance.now(),
      moved: 0,
      sx: e.clientX,
      sy: e.clientY,
      prev: this.snapshot(),
    };
    if (this.pts.size > 1) {
      // A second finger: a pinch or a pan, never a drag (a room stays where it got to).
      if (this.drag?.type === 'room') {
        this.events.onHint(this.s.tool);
        if (this.drag.held) this.letGo();
      }
      this.drag = null;
      this.preview?.removeFromParent();
      this.preview = null;
      return;
    }
    this.drag = null;
    if (!this.s.arranging) return;
    this.plane.constant = 0;
    const g = this.groundAt(e.clientX, e.clientY);
    if (!g) return;
    if (this.s.tool === 'room' && !this.reviewing) {
      this.drag = { type: 'draw', from: g };
      return;
    }
    const p = this.pick(e.clientX, e.clientY);
    // A room already on the map stands still while a plan is checked, and so does what is in it.
    if (this.reviewing && (p?.type === 'item' || this.roomOf(p?.id)?.locked)) return;
    if (p?.type === 'handle') this.drag = { type: 'resize', id: p.id };
    else if (p?.type === 'room') {
      // #301: a selected room moves by its floor at once; any room does once its floor is held
      // still. A quick drag on a room pans the view, so one finger still moves about a map full
      // of rooms (and a phone's card, open over the map, isn't needed first).
      const r = this.roomOf(p.id);
      const off = r ? new THREE.Vector3(r.x - g.x, 0, r.z - g.z) : null;
      if (r && off && same(this.s.selected, { type: 'room', id: r.id }))
        this.drag = { type: 'room', id: r.id, off };
      else if (r && off)
        this.hold = { id: r.id, off, timer: window.setTimeout(() => this.pickUp(), HOLD_MS) };
    } else if (p?.type === 'item') {
      const grp = this.itemGroups.get(p.id);
      const it = this.itemOf(p.id);
      // #138: a thing on a wall moves in the plane at its own height, so it follows the pointer
      // along the walls rather than the floor far behind it.
      let at = g;
      if (it?.hang !== undefined) {
        this.plane.constant = -(this.levelY(this.s.levelKey) + it.hang);
        at = this.groundAt(e.clientX, e.clientY) ?? g;
      }
      if (grp)
        this.drag = {
          type: 'item',
          id: p.id,
          off: new THREE.Vector3(grp.position.x - at.x, 0, grp.position.z - at.z),
        };
    }
  }

  /** A room's floor held still long enough (#301): the room is picked up, and glows; its card
   * opens once it is put down. The canvas says which room it holds (`data-held-room`), for the
   * cursor and for a test to wait on. */
  private pickUp(): void {
    const h = this.hold;
    this.hold = null;
    if (!h || !this.gesture || this.pts.size !== 1 || this.gesture.moved >= 6) return;
    if (!this.s.arranging || this.s.tool !== 'move') return;
    this.drag = { type: 'room', id: h.id, off: h.off, held: true };
    this.select({ type: 'room', id: h.id }, false);
    this.canvas.style.cursor = 'grabbing';
    this.canvas.dataset.heldRoom = h.id;
  }

  /** A room picked up by a hold is put down: its card opens. */
  private letGo(): void {
    delete this.canvas.dataset.heldRoom;
    this.canvas.style.cursor = '';
    this.emit();
  }

  private dropHold(): void {
    if (!this.hold) return;
    window.clearTimeout(this.hold.timer);
    this.hold = null;
  }

  private move(e: PointerEvent): void {
    if (!this.pts.has(e.pointerId) || !this.gesture) return;
    this.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.gesture.moved = Math.max(
      this.gesture.moved,
      Math.hypot(e.clientX - this.gesture.sx, e.clientY - this.gesture.sy),
    );
    // Moved before the hold picked the room up: a pan.
    if (this.hold && this.gesture.moved >= 6) this.dropHold();
    if (this.drag && this.pts.size === 1) {
      // Alt (Option) held drags freely, to the centimetre (#137).
      this.dragTo(e.clientX, e.clientY, e.altKey);
      return;
    }
    const now = this.snapshot();
    const prev = this.gesture.prev;
    if (now.n === prev.n) {
      const a = this.groundAt(prev.mx, prev.my);
      const b = this.groundAt(now.mx, now.my);
      if (a && b) this.view.target.add(a.sub(b));
      if (now.n === 2 && prev.d > 0) {
        this.view.zoom = Math.max(0.2, Math.min(10, (this.view.zoom * now.d) / prev.d));
        if (!this.s.planView && now.ang !== prev.ang) {
          this.view.az -= now.ang - prev.ang;
          this.twisted = true;
        }
      }
    }
    this.gesture.prev = now;
    this.request();
  }

  private dragTo(x: number, y: number, free = false): void {
    const g = this.groundAt(x, y);
    const drag = this.drag;
    if (!g || !drag || !this.gesture) return;
    if (drag.type === 'item') {
      if (this.gesture.moved < 6) return;
      const it = this.itemOf(drag.id);
      if (!it) return;
      const f = fp(it);
      const c = g.clone().add(drag.off);
      const home = this.roomOf(it.roomId);
      const room = roomAt(this.plan.rooms, this.s.levelKey, c) ?? home;
      if (!room || !home) return;
      // Into another room: saving the session moves it there in Kept too (map-view.tsx).
      if (room.id !== it.roomId) rehome(this.plan.items, it, home, room);
      if (it.hang !== undefined) {
        // #138: a wall thing goes to the wall nearest the pointer, its walls built again when it
        // changes wall or room (they stand behind what hangs on them).
        const wall = wallOfTurn(it.rot);
        hangOn(this.plan.items, it, room, { x: c.x - room.x, z: c.z - room.z }, free);
        if (wall !== wallOfTurn(it.rot) || room.id !== home.id) {
          this.buildRoom(home);
          if (room.id !== home.id) this.buildRoom(room);
          this.paint({ type: 'room', id: home.id });
          this.paint({ type: 'room', id: room.id });
        }
        for (const t of [it, ...standingOn(this.plan.items, it.id).map((id) => this.itemOf(id))])
          this.placeItem(t);
        if (this.s.selected?.id !== it.id) this.select({ type: 'item', id: it.id });
        this.request();
        return;
      }
      // A wall holder under the pointer (a shelf, a tool wall, hooks: #138), else one under the
      // point of the floor it is over.
      const onWall = this.wallHostAt(x, y, it);
      const host = onWall?.host ?? hostAt(this.plan, this.s.levelKey, c, it);
      if (onWall) {
        c.x = onWall.at.x;
        c.z = onWall.at.z;
      }
      // #137: on a holder it lines up with the holder (an edge's line, an arm's place, a desk's
      // own middle); on the floor by its own step: a centimetre for a webcam, 10 cm for a sofa.
      if (host) dropOn(this.plan.items, it, host, { x: c.x - room.x, z: c.z - room.z }, free);
      else {
        const step = free ? 0.01 : snapStep(it.model);
        it.on = null;
        moveBy(
          this.plan.items,
          it,
          snap(c.x - room.x - f.w / 2, step) - it.x,
          snap(c.z - room.z - f.d / 2, step) - it.z,
        );
      }
      if (!it.on) {
        const bx = it.x;
        const bz = it.z;
        clampIn(it, room);
        for (const id of standingOn(this.plan.items, it.id)) {
          const t = this.itemOf(id);
          if (t) {
            t.x += it.x - bx;
            t.z += it.z - bz;
          }
        }
      }
      for (const t of [it, ...standingOn(this.plan.items, it.id).map((id) => this.itemOf(id))])
        this.placeItem(t);
      if (this.s.selected?.id !== it.id) this.select({ type: 'item', id: it.id });
    } else if (drag.type === 'room') {
      // Like a thing, it waits for a real drag: a tap on the selected room stays a tap. Picked up
      // by a hold, it follows from the first move.
      if (!drag.held && this.gesture.moved < 6) return;
      const r = this.roomOf(drag.id);
      if (!r) return;
      const want = { x: g.x + drag.off.x, z: g.z + drag.off.z };
      if (moveRoom(this.plan.rooms, r, want)) {
        this.placeRoom(r);
        this.events.onChange();
      }
      const short = Math.abs(want.x - r.x) > 0.5 || Math.abs(want.z - r.z) > 0.5;
      this.events.onHint(short ? 'blocked' : this.s.tool);
    } else if (drag.type === 'resize') {
      const r = this.roomOf(drag.id);
      if (!r) return;
      // D267: to the 10 cm, at least MIN_ROOM a side (50 cm, #372), never over a neighbour.
      if (!resizeRoom(this.plan.rooms, r, { x: g.x, z: g.z })) return;
      keepInside(this.plan.items, r);
      this.buildRoom(r);
      for (const i of this.plan.items.filter((x) => x.roomId === r.id)) this.placeItem(i);
      this.paint({ type: 'room', id: r.id });
      this.batchFloor(r.levelKey);
      this.events.onChange();
    } else if (drag.type === 'draw') {
      const a = drag.from;
      // D267: on the 10 cm grid; a drag shorter than a metre either way draws nothing.
      drag.rect = drawnRect(a, g);
      drag.big = Math.abs(g.x - a.x) >= 0.95 && Math.abs(g.z - a.z) >= 0.95;
      if (!this.preview) {
        this.preview = new THREE.Mesh(
          new THREE.BoxGeometry(1, 0.2, 1),
          new THREE.MeshStandardMaterial({
            color: css('--amber') || '#F0B03A',
            transparent: true,
            opacity: 0.45,
          }),
        );
        this.scene.add(this.preview);
      }
      this.preview.scale.set(drag.rect.w, 1, drag.rect.d);
      this.preview.position.set(drag.rect.x + drag.rect.w / 2, -0.1, drag.rect.z + drag.rect.d / 2);
      const bad = overlapsRoom(this.plan.rooms, drag.rect, null, this.s.levelKey);
      (this.preview.material as THREE.MeshStandardMaterial).color.set(
        css(bad ? '--danger' : '--amber') || '#F0B03A',
      );
      this.events.onHint(bad ? 'overlap' : 'room');
    }
    this.request();
  }

  private end(e: PointerEvent): void {
    if (!this.pts.has(e.pointerId) || !this.gesture) return;
    this.pts.delete(e.pointerId);
    this.dropHold();
    this.busy = Math.max(0, this.busy - 1);
    const gesture = this.gesture;
    if (this.drag && !this.pts.size) {
      const d = this.drag;
      this.drag = null;
      if (d.type === 'draw') {
        this.preview?.removeFromParent();
        this.preview = null;
        this.events.onHint(this.s.tool);
        if (d.rect && d.big && !overlapsRoom(this.plan.rooms, d.rect, null, this.s.levelKey)) {
          this.events.onDrawRoom(d.rect, this.s.levelKey);
        }
        this.request();
        return;
      }
      if (d.type === 'room') {
        this.events.onHint(this.s.tool);
        this.canvas.style.cursor = '';
        // Picked up by a hold: now it is put down, its card opens.
        if (d.held) this.letGo();
      }
      if (d.type === 'resize' || gesture.moved >= 6) {
        const keep = this.s.selected;
        this.rebuild();
        if (keep) this.select(keep, false);
        this.events.onChange();
        this.request();
        return;
      }
    }
    if (this.pts.size) {
      gesture.prev = this.snapshot();
      return;
    }
    if (this.twisted) {
      this.twisted = false;
      if (this.s.focused) writeTurn(this.s.focused, this.view.az);
    }
    if (performance.now() - gesture.start < 350 && gesture.moved < 8) {
      const p = this.pick(e.clientX, e.clientY);
      if (this.s.allFloors) {
        const lvl =
          p &&
          (p.type === 'room' ? this.roomOf(p.id)?.levelKey : this.itemLevel(this.itemOf(p.id)));
        if (lvl) this.setLevel(lvl);
        return;
      }
      const still =
        this.reviewing && (p?.type === 'item' || (p?.type === 'room' && this.roomOf(p.id)?.locked));
      const sel: Sel | null =
        p && p.type !== 'handle' && !still ? { type: p.type, id: p.id } : null;
      const key = sel ? `${sel.type}:${sel.id}` : '';
      const now = performance.now();
      if (sel && key === this.lastTap.key && now - this.lastTap.t < 320) {
        const rid = this.roomIdOf(sel);
        if (rid && this.s.focused !== rid) this.drill(rid);
      } else if (!same(sel, this.s.selected)) this.select(sel);
      this.lastTap = { t: now, key };
      // #238: a tap on furniture picks the compartment it hit, outside Arrange.
      const furn = sel?.type === 'item' && !this.s.arranging ? this.itemOf(sel.id) : undefined;
      if (furn?.compartments?.length) {
        this.events.onPart?.(furn.id, this.partAt(e.clientX, e.clientY, furn));
      }
    }
    this.request();
  }

  setPlanView(on: boolean, fit = true): void {
    if (on && this.s.allFloors) {
      this.s.allFloors = false;
      this.applyLevels();
      this.applyFocus();
    }
    this.s.planView = on;
    // #138: wall things become strips (or stop being them), batched again where they are.
    if (this.plan.items.some((i) => i.hang !== undefined)) {
      const keep = this.s.selected;
      this.rebuild();
      if (keep) this.select(keep, false);
    }
    for (const g of this.roomGroups.values()) {
      for (const c of g.children) if (c.userData.grid) c.visible = on || this.s.arranging;
    }
    for (const g of this.levelGroups.values()) {
      for (const c of g.children) if (c.userData.underlay) c.visible = on;
    }
    this.renderer.shadowMap.enabled = !on && this.shadows;
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) x.needsUpdate = true;
    });
    this.emit();
    if (!fit) return;
    const f = this.roomOf(this.s.focused);
    if (f) this.fitTo(this.boundsOfRooms([f]), false);
    else this.fitAll(false);
  }

  /** The room a newly drawn or added room should be selected as, once the plan has it. */
  selectRoom(id: string): void {
    this.select({ type: 'room', id });
  }
}

/** A short ID as printed on a label: `K7D‑2QX`. */
export const printed = (c: string) => `${c.slice(0, 3)}‑${c.slice(3)}`;
