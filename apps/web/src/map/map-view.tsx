/**
 * The location map (1.x, D237): the third layout of a location's page beside List and Grid
 * (M11). Loaded on demand with three.js and its models (vite.config.ts), never precached: the map
 * needs a connection (M10 stays out).
 *
 * The scene is MapEngine's (engine/engine.ts, the approved prototype's engine); this component draws
 * the controls around it (the breadcrumb, 3D or plan, Arrange, the pin chips, the floor buttons
 * like a lift, zoom, turn and home), the card, "Places on this level" for screen readers (M9), and
 * "What's in …" below. Arrange edits a copy of the plan; Done saves the session in one PUT (and
 * moves anything dragged into another room there in Kept first), Cancel throws it away. With a
 * room selected in Arrange, the arrow keys move it a metre at a time and say where it went (#301).
 *
 * Try the map (apps/docs/src/components/try-map/demo.ts) draws these controls, the card and What's
 * in again in plain DOM around the same engine: a change here goes there too (#301).
 *
 * On a place's page (`scope`, #190) the map opens on that place (./scope.ts): its floor, its room
 * focused, or its room with it (or what holds it) selected, with a note when it isn't drawn or
 * its room is on no floor; a place the map doesn't have gets a note and a link instead of a map.
 */
import {
  formatRoomSide,
  isMapModel,
  type MapRoomKind,
  type MapShapeKey,
  type MapSurface,
  mToCm,
  ROOM_KIND_SURFACE,
} from '@kept/shared';
import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isApiError } from '@/api/client';
import { inventoryApi, inventoryKeys } from '@/api/inventory/queries';
import { mapApi, mapKeys, useFloorPlan, useLocationMap } from '@/api/map/queries';
import type {
  FloorPlanView,
  MapAttentionKind,
  MapView as MapData,
  MapThingView,
} from '@/api/map/types';
import { useOfferUndo } from '@/components/history/undo';
import { ErrorState, LoadingRows, Notice, useErrorText } from '@/components/page';
import { useLocationAccess } from '@/components/schedules/access';
import { buttonClass } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { isolate } from '@/lib/bidi';
import { useFormat } from '@/lib/format';
import { numberLocale, usePrefs } from '@/lib/prefs';
import { useLengths } from '@/lib/units';
import { type CardSel, MapCard } from './card';
import {
  type EngineState,
  type EngineStats,
  type Hint,
  MapEngine,
  type Quality,
  type Underlay,
} from './engine/engine';
import { modelStats } from './engine/models';
import { BlockedLine, EmptyMap, PlanState, usePlanAi } from './floor-plan/notices';
import { PlanPanel } from './floor-plan/panel';
import {
  addCount,
  applyBodyOf,
  editProposal,
  fromEngine,
  moveFloor,
  type Proposal,
  proposalRooms,
  proposedLevels,
  type Review,
  rescale,
  startReview,
  turnRooms,
} from './floor-plan/review';
import { StartPlanSheet } from './floor-plan/start-sheet';
import {
  type Arrow,
  bodyOf,
  contentsOf,
  countIn,
  flagsOf,
  isArrow,
  OWN_ARROWS,
  type Plan,
  planOf,
  putOn,
  type Room,
  reshape,
  setHang,
  sizeRoom,
  takeOff,
  thingItem,
} from './layout';
import { addOn, type ListQuery, type ListShow, whereOf } from './list';
import { type PlaceScope, type ScopeAt, scopeOn } from './scope';
import { WhatsIn } from './whats-in';
import './map.css';

const QUALITY_KEY = 'kept.map.quality';

function storedQuality(): Quality {
  try {
    return localStorage.getItem(QUALITY_KEY) === 'simple' ? 'simple' : 'detailed';
  } catch {
    return 'detailed';
  }
}

const clone = (p: Plan): Plan => ({
  levels: p.levels.map((l) => ({ ...l })),
  rooms: p.rooms.map((r) => ({ ...r })),
  items: p.items.map((i) => ({ ...i })),
});

export default function LocationMap({
  locationId,
  name,
  scope,
}: {
  locationId: string;
  name: string;
  scope?: PlaceScope;
}) {
  const map = useLocationMap(locationId);
  if (map.isPending) return <LoadingRows />;
  if (map.error) return <ErrorState error={map.error} onRetry={() => void map.refetch()} />;
  const at = scope ? scopeOn(map.data, scope) : null;
  if (scope && at?.at === 'off') return <OffMap scope={scope} name={name} />;
  return (
    <MapBody
      key={locationId}
      data={map.data}
      locationId={locationId}
      name={name}
      scope={scope && at ? { ...scope, at } : null}
    />
  );
}

/** A place the map doesn't have: what the map draws, and the way to the location's map. */
function OffMap({ scope, name }: { scope: PlaceScope; name: string }) {
  const place = scope.name;
  return (
    <Notice
      title={
        <Trans>
          <bdi>{place}</bdi> isn’t on the map
        </Trans>
      }
      action={
        <Link
          to="/loc/$id"
          params={{ id: scope.locationAddress }}
          search={{ view: 'map' }}
          className={buttonClass('secondary', 'small')}
        >
          <Trans>
            Open the map of <bdi>{name}</bdi>
          </Trans>
        </Link>
      }
    >
      <Trans>
        The map draws a location’s floors, the rooms on them and what stands in each room.
      </Trans>
    </Notice>
  );
}

/** The notes above a place's map: it isn't drawn (and what it is in), or its room is on no floor. */
function ScopeNotes({ scope, data }: { scope: PlaceScope & { at: ScopeAt }; data: MapData }) {
  const { at } = scope;
  if (at.at === 'off' || at.at === 'floor') return null;
  const place = scope.name;
  const room = data.rooms.find((r) => r.id === at.roomId)?.name ?? '';
  const holder =
    at.at === 'inside' && at.holderId
      ? (data.nodes.find((n) => n.id === at.holderId)?.name ?? room)
      : room;
  return (
    <>
      {at.at === 'inside' ? (
        <Notice>
          <Trans>
            <bdi>{place}</bdi> isn’t drawn on the map. It’s in <bdi>{holder}</bdi>.
          </Trans>
        </Notice>
      ) : null}
      {at.noFloor ? (
        <Notice>
          <Trans>
            <bdi>{room}</bdi> isn’t on a floor yet. Move it into a floor to put it on one.
          </Trans>
        </Notice>
      ) : null}
    </>
  );
}

function MapBody({
  data,
  locationId,
  name,
  scope,
}: {
  data: MapData;
  locationId: string;
  name: string;
  /** A place's page: where the map opens, worked out once the map is here. */
  scope: (PlaceScope & { at: ScopeAt }) | null;
}) {
  const { t } = useLingui();
  const { locale, digits, region } = usePrefs();
  const f = useFormat();
  const lengths = useLengths();
  const qc = useQueryClient();
  const access = useLocationAccess();
  const confirm = useConfirm();
  const errorText = useErrorText();
  const offerUndo = useOfferUndo();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const debug = search.debug === 'map';

  const names = useMemo(() => ({ noFloor: t`Not on a floor`, location: name }), [t, name]);
  const serverPlan = useMemo(() => planOf(data, names), [data, names]);
  const contents = useMemo(() => contentsOf(data), [data]);
  const contentsRef = useRef(contents);
  contentsRef.current = contents;

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngine | null>(null);
  const selKey = useRef('');
  const [plan, setPlanState] = useState<Plan>(serverPlan);
  // A place's page opens on the place's floor; anything else on the first.
  const scopeLevel = scope && scope.at.at !== 'off' ? scope.at.levelKey : null;
  const startLevel =
    scopeLevel && serverPlan.levels.some((l) => l.key === scopeLevel)
      ? scopeLevel
      : (serverPlan.levels[0]?.key ?? '_');
  const [es, setEs] = useState<EngineState>({
    levelKey: startLevel,
    allFloors: false,
    focused: null,
    selected: null,
    planView: false,
    arranging: false,
    tool: 'move',
  });
  const [hint, setHint] = useState<Hint>('move');
  /** What the last arrow key did to a room (#301), for screen readers. */
  const [said, setSaid] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quality, setQualityState] = useState<Quality>(storedQuality);
  const [shadows, setShadows] = useState(true);
  const [pins, setPins] = useState<Record<MapAttentionKind, boolean>>({
    low: true,
    lent: true,
    due: true,
  });
  const [stats, setStats] = useState<EngineStats | null>(null);
  const [detail, setDetail] = useState(false);
  const [inner, setInner] = useState<string | null>(null);
  /** #238: the compartment of the selected furniture picked on the map or its card. */
  const [part, setPart] = useState<string | null>(null);
  const [glError, setGlError] = useState(false);
  const [version, setVersion] = useState(data.version);

  // ---- Floor plan to map (1.14.3, D266) -------------------------------------------------------
  const planAi = usePlanAi(locationId, name);
  const [startOpen, setStartOpen] = useState(false);
  const [planId, setPlanId] = useState<string | null>(data.openPlans?.[0]?.id ?? null);
  const openPlan = useFloorPlan(planId);
  const [review, setReviewState] = useState<Review | null>(null);
  const reviewRef = useRef<Review | null>(null);
  reviewRef.current = review;
  /** A change the engine made itself (a drag): not pushed back into it. */
  const fromEngineChange = useRef(false);
  /** After a conflict, the map is loaded again and the review placed on it. */
  const placeAgain = useRef(false);
  /** The level to show once the review's plan (with any new floor) is in the engine. */
  const levelAfter = useRef<string | null>(null);
  const [keepPlan, setKeepPlan] = useState(false);
  const [showPlan, setShowPlan] = useState(true);
  const [underlayUrl, setUnderlayUrl] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** The image picked in this session, per plan: the underlay before the server's display is. */
  const previews = useRef(new Map<string, string>());
  const reviewWords = useMemo(
    () => ({ room: (n: number) => t`Room ${n}`, floor: (n: number) => t`Floor ${n}` }),
    [t],
  );
  const setReview = (r: Review | null, fromEngine = false) => {
    fromEngineChange.current = fromEngine;
    setReviewState(r);
  };

  const words = useMemo(
    () => ({
      onIt: (x: string) => t`on it: ${x}`,
      more: (n: number) => t`+${n} more`,
      inside: (n: number) => t`${n} inside`,
      openFloor: t`click to open`,
      changeFloor: t`click to change floor`,
      sep: f.sep,
      // #372: under a room's name in the plan view, to the centimetre; in feet and inches in
      // imperial (#385).
      roomSize: (wm: number, dm: number) => {
        if (lengths.imperial) {
          const w = lengths.span(mToCm(wm));
          const d = lengths.span(mToCm(dm));
          return t`${w} × ${d}`;
        }
        const tag = numberLocale(locale, digits, region);
        const w = formatRoomSide(mToCm(wm), tag);
        const d = formatRoomSide(mToCm(dm), tag);
        return t`${w} × ${d} m`;
      },
    }),
    [t, locale, digits, f.sep, lengths, region],
  );

  // The map fills the screen below where it starts, down to the tab bar (and its raised Capture
  // button) on a phone: the whole map and its controls without scrolling. Before the engine is made,
  // so its first fit already frames the floor in that box.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const size = () => {
      const view = window.visualViewport?.height ?? window.innerHeight;
      const top = stage.getBoundingClientRect().top + window.scrollY;
      const bar = document.querySelector<HTMLElement>('[data-tab-bar]');
      const below = bar && bar.getClientRects().length > 0 ? bar.offsetHeight + 24 : 0;
      stage.style.height = `${Math.max(320, Math.round(view - top - below - 12))}px`;
    };
    size();
    window.addEventListener('resize', size);
    window.visualViewport?.addEventListener('resize', size);
    return () => {
      window.removeEventListener('resize', size);
      window.visualViewport?.removeEventListener('resize', size);
    };
  }, []);

  // What the engine starts from when it is made, a frame after this mount: the latest of each.
  const startWith = useRef({ plan: serverPlan, quality, pins, shadows });
  startWith.current = { plan: serverPlan, quality, pins, shadows };

  // The engine: made once, fed new plans after a save or a reload; it reads its other inputs
  // through refs and setters. It is made after the map's controls have painted, not in the commit
  // that adds them: starting WebGL (its shaders, its lighting, its first frame) takes seconds on
  // a device drawing without a GPU, and meanwhile the page couldn't paint — the controls, or a
  // tour's step pointing at them, waited behind it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: made once per mount
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const labels = labelsRef.current;
    const tip = tipRef.current;
    if (!stage || !canvas || !labels || !tip) return;
    let engine: MapEngine | null = null;
    const make = () => {
      const start = startWith.current;
      let made: MapEngine;
      try {
        made = new MapEngine({
          stage,
          canvas,
          labels,
          tip,
          plan: clone(start.plan),
          quality: start.quality,
          levelKey: startLevel,
          info: {
            countIn: (it) => countIn(contentsRef.current, it),
            flags: (id) => flagsOf(contentsRef.current, id),
            preview: (it) =>
              (contentsRef.current.under.get(it.id) ?? []).slice(0, 2).map((x) => ({
                name: x.name,
                quantity: x.quantity,
              })),
            insideCount: (it) => (contentsRef.current.under.get(it.id) ?? []).length,
            text: words,
          },
          events: {
            onState: (s) => {
              // A new selection starts as the strip.
              const key = s.selected ? `${s.selected.type}:${s.selected.id}` : '';
              if (key !== selKey.current) {
                selKey.current = key;
                setDetail(false);
                setInner(null);
                setPart(null);
              }
              setEs(s);
            },
            onChange: () => {
              setDirty(true);
              setPlanState(clone(made.plan));
              // A proposal dragged or resized: back into the review, not pushed again.
              const r = reviewRef.current;
              if (r) {
                const next = fromEngine(r, made.plan.rooms);
                if (next !== r) setReview(next, true);
              }
            },
            onDrawRoom: (rect, levelKey) => void drawRoom(rect, levelKey),
            onPart: (itemId, partId) => {
              setPart(partId);
              // #373: a piece of gear in a rack opens as the thing it is.
              const rack = made.plan.items.find((i) => i.id === itemId)?.rack;
              if (rack && partId) {
                setInner(partId);
                setDetail(true);
              } else setInner(null);
            },
            onHint: setHint,
            ...(debug ? { onStats: setStats } : {}),
          },
        });
      } catch (e) {
        console.warn(e);
        setGlError(true);
        return;
      }
      engine = made;
      engineRef.current = made;
      // Pins and shadows changed before it was made.
      made.setPins(start.pins);
      if (!start.shadows) made.setShadows(false);
      // A place's page: into its room at once, the place (or what holds it) or the room selected.
      const at = scope?.at;
      if (at && at.at !== 'off' && at.at !== 'floor') {
        made.drill(at.roomId, false);
        const item = at.at === 'node' ? at.nodeId : at.at === 'inside' ? at.holderId : null;
        made.select(item ? { type: 'item', id: item } : { type: 'room', id: at.roomId });
      }
      setEs(made.state);
    };
    // A frame callback runs before that frame paints; a task queued from it runs after.
    let timer: number | undefined;
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(make, 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  // A new map from the server (a save, an undo elsewhere, a refetch): not while arranging.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the server's map changes
  useEffect(() => {
    setVersion(data.version);
    if (es.arranging) return;
    const next = clone(serverPlan);
    setPlanState(next);
    engineRef.current?.setPlan(clone(serverPlan));
  }, [serverPlan, data.version]);

  useEffect(() => {
    engineRef.current?.setPins(pins);
  }, [pins]);

  // #238: the selected furniture's compartments outlined, the picked one lit; none in Arrange.
  const partItem =
    es.selected?.type === 'item' && !es.arranging
      ? plan.items.find((i) => i.id === es.selected?.id && i.compartments?.length)?.id
      : undefined;
  useEffect(() => {
    engineRef.current?.setPart(partItem ?? null, partItem ? part : null);
  }, [partItem, part]);

  // A plan someone opened (here or on another visit) comes back with the map.
  useEffect(() => {
    if (planId === null && data.openPlans?.[0]) setPlanId(data.openPlans[0].id);
  }, [data.openPlans, planId]);

  /** The server's map with the review's proposals on it: the rest stands still (spec §5.3). */
  const composed = useCallback(
    (r: Review) => {
      const base = clone(serverPlan);
      const used = new Set(r.proposals.flatMap((p) => (p.on && p.use ? [p.use] : [])));
      base.rooms = base.rooms.filter((x) => !used.has(x.id)).map((x) => ({ ...x, locked: true }));
      base.items = base.items.filter((i) => !used.has(i.roomId));
      const floors = base.levels.filter((l) => l.id !== null).length;
      base.levels = [...base.levels, ...proposedLevels(r, reviewWords, floors)];
      base.rooms.push(...proposalRooms(r));
      return base;
    },
    [serverPlan, reviewWords],
  );

  // The review into the engine: its proposals, and the plan image under them in the plan view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pushed on the review's own changes
  useEffect(() => {
    const e = engineRef.current;
    if (!e || !review) return;
    if (fromEngineChange.current) {
      fromEngineChange.current = false;
      return;
    }
    const keep = e.state.selected;
    e.setPlan(composed(review));
    const turn = (openPlan.data?.turn ?? 0) / 90;
    const odd = turn % 2 === 1;
    const underlays: Underlay[] =
      showPlan && underlayUrl
        ? review.underlays.map((u) => ({
            url: underlayUrl,
            levelKey: u.levelKey,
            cx: u.cx,
            cz: u.cz,
            w: odd ? u.h : u.w,
            h: odd ? u.w : u.h,
            quarter: u.quarter + turn,
            skewDeg: u.skewDeg,
          }))
        : [];
    e.setUnderlays(underlays);
    if (levelAfter.current) {
      e.setLevel(levelAfter.current);
      levelAfter.current = null;
      // The plan's rooms and the floor's own, framed together.
      e.home();
    }
    if (keep && e.plan.rooms.some((x) => x.id === keep.id)) e.select(keep, false);
  }, [review, showPlan, underlayUrl]);

  // After a conflict: the map as it is now, the rooms placed on it again, names and choices kept.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the server's map changes
  useEffect(() => {
    const r = reviewRef.current;
    const view = openPlan.data;
    if (!placeAgain.current || !r || !view) return;
    placeAgain.current = false;
    setVersion(data.version);
    const fresh = startReview(
      view,
      serverPlan,
      data,
      engineRef.current?.state.levelKey ?? '_',
      reviewWords,
    );
    if (!fresh) return;
    const was = new Map(r.proposals.map((p) => [p.key, p]));
    let next: Review = { ...fresh, quarter: r.quarter };
    for (const p of fresh.proposals) {
      const old = was.get(p.key);
      if (old) next = editProposal(next, p.key, { on: old.on, name: old.name, kind: old.kind });
    }
    setReview(next);
  }, [serverPlan, data.version]);

  const engine = engineRef.current;
  const levelName = plan.levels.find((l) => l.key === es.levelKey)?.name ?? '';
  const placedByKept = plan.items.filter((i) => i.placedByKept).slice(0, 12);
  const focusedRoom = es.focused ? plan.rooms.find((r) => r.id === es.focused) : undefined;
  const sel: CardSel | null = es.selected;

  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey: mapKeys.map(locationId) });
    await qc.invalidateQueries({ queryKey: inventoryKeys.places.all });
  }, [qc, locationId]);

  // ---- Arranging -----------------------------------------------------------------------------

  const mutate = (fn: (p: Plan) => void) => {
    const e = engineRef.current;
    if (!e) return;
    fn(e.plan);
    e.changed();
  };

  async function drawRoom(rect: { x: number; z: number; w: number; d: number }, levelKey: string) {
    const e = engineRef.current;
    if (!e) return;
    const level = e.plan.levels.find((l) => l.key === levelKey);
    const n = e.plan.rooms.filter((r) => r.levelKey === levelKey).length + 1;
    try {
      const created = await inventoryApi.createPlace(locationId, {
        name: t`Room ${n}`,
        kindKey: 'room',
        parentId: level?.id ?? null,
      });
      const room: Room = {
        id: created.id,
        levelKey,
        name: created.name,
        shortCode: created.shortCode,
        kindKey: 'room',
        ...rect,
        kind: 'room',
        surface: ROOM_KIND_SURFACE.room,
      };
      e.plan.rooms.push(room);
      e.changed();
      e.setTool('move');
      e.selectRoom(room.id);
      void qc.invalidateQueries({ queryKey: inventoryKeys.places.all });
    } catch (err) {
      toast({ title: t`Couldn’t add the room`, description: errorText(err), tone: 'danger' });
    }
  }

  async function addFloor() {
    const e = engineRef.current;
    if (!e) return;
    const n = e.plan.levels.filter((l) => l.id !== null).length + 1;
    try {
      const floor = await inventoryApi.createPlace(locationId, {
        name: t`Floor ${n}`,
        kindKey: 'floor',
        parentId: null,
      });
      const room = await inventoryApi.createPlace(locationId, {
        name: t`Room 1`,
        kindKey: 'room',
        parentId: floor.id,
      });
      const key = floor.id;
      e.plan.levels.push({ key, id: floor.id, name: floor.name, short: String(n) });
      e.plan.rooms.push({
        id: room.id,
        levelKey: key,
        name: room.name,
        shortCode: room.shortCode,
        kindKey: 'room',
        x: 0,
        z: 0,
        w: 4,
        d: 4,
        kind: 'room',
        surface: 'wood',
      });
      e.changed();
      e.setLevel(key);
      void qc.invalidateQueries({ queryKey: inventoryKeys.places.all });
    } catch (err) {
      toast({ title: t`Couldn’t add the floor`, description: errorText(err), tone: 'danger' });
    }
  }

  /** Shapes someone picked in this session, kept if the thing goes off the map and back on. */
  const chosen = useRef(new Map<string, MapShapeKey>());

  /** D249: a shape someone chose stays (in this session, or on the saved map); otherwise the
   * first suggestion from its type and name, said on the card ("from its type") when Kept is
   * sure, a guess to check when not. */
  const chosenShape = (id: string): MapShapeKey | null => {
    const stored = data.nodes.find((n) => n.id === id)?.layout?.model;
    return chosen.current.get(id) ?? (isMapModel(stored) ? stored : null);
  };

  function addThing(roomId: string, x: MapThingView) {
    mutate((p) => {
      const room = p.rooms.find((r) => r.id === roomId);
      if (room) p.items.push(thingItem(x, room, chosenShape(x.id)));
    });
    engineRef.current?.select({ type: 'item', id: x.id });
  }

  function setShape(id: string, model: MapShapeKey) {
    mutate((p) => {
      const it = p.items.find((i) => i.id === id);
      if (!it) return;
      chosen.current.set(id, model);
      // A wall shape hangs it (#138); what it can no longer carry goes on the floor (#137).
      reshape(p.items, p.rooms, it, model);
    });
    engineRef.current?.select({ type: 'item', id });
  }

  /** #137: Put on…, Take off and Add on it. Map only: Kept's places don't change. */
  function putThingOn(id: string, hostId: string) {
    mutate((p) => {
      const it = p.items.find((i) => i.id === id);
      const host = p.items.find((i) => i.id === hostId);
      if (it && host) putOn(p.items, it, host);
    });
    engineRef.current?.select({ type: 'item', id });
  }

  function takeThingOff(id: string) {
    mutate((p) => {
      const it = p.items.find((i) => i.id === id);
      if (it) takeOff(p.items, p.rooms, it);
    });
    engineRef.current?.select({ type: 'item', id });
  }

  /** #152: things not on the map yet go on it and on the holder in the same change. */
  function addOnIt(hostId: string, ids: string[]) {
    mutate((p) => addOn(p, data, hostId, ids, chosenShape));
    engineRef.current?.select({ type: 'item', id: hostId });
  }

  /** #138: Height. Map only, like the rest of the session. */
  function setHeight(id: string, h: number) {
    mutate((p) => {
      const it = p.items.find((i) => i.id === id);
      if (it) setHang(it, h);
    });
    engineRef.current?.select({ type: 'item', id });
  }

  function removeItem(id: string) {
    mutate((p) => {
      p.items = p.items.filter((i) => i.id !== id);
      for (const c of p.items) if (c.on === id) c.on = null;
    });
    engineRef.current?.select(null);
  }

  function setRoom(id: string, change: { kind?: MapRoomKind; surface?: MapSurface }) {
    mutate((p) => {
      const r = p.rooms.find((x) => x.id === id);
      if (!r) return;
      if (change.kind) {
        r.kind = change.kind;
        r.surface = ROOM_KIND_SURFACE[change.kind];
      }
      if (change.surface) r.surface = change.surface;
    });
    engineRef.current?.select({ type: 'room', id });
  }

  /** #372: a room's width and length typed on its card (centimetres), never over a neighbour. */
  function setRoomSize(id: string, size: { w: number; d: number }): 'ok' | 'same' | 'overlap' {
    const e = engineRef.current;
    const r = e?.plan.rooms.find((x) => x.id === id);
    if (!e || !r) return 'same';
    const done = sizeRoom(e.plan, r, size);
    if (done === 'ok') {
      e.changed();
      e.select({ type: 'room', id });
    }
    return done;
  }

  async function startArranging() {
    if (!engineRef.current) return;
    setDirty(false);
    engineRef.current.setArranging(true);
  }

  async function cancelArranging() {
    if (
      dirty &&
      !(await confirm({
        title: t`Throw away these changes?`,
        body: t`The map goes back to how it was. Rooms and floors you added stay in Kept.`,
        confirmLabel: t`Throw away`,
        destructive: true,
      }))
    )
      return;
    const e = engineRef.current;
    if (!e) return;
    e.setArranging(false);
    e.setPlan(clone(serverPlan));
    setPlanState(clone(serverPlan));
    setDirty(false);
    void refresh();
  }

  async function done() {
    const e = engineRef.current;
    if (!e) return;
    if (!dirty) {
      e.setArranging(false);
      return;
    }
    setSaving(true);
    const events: string[] = [];
    try {
      // Anything dragged into another room moves there in Kept too.
      // Where Kept has each node now: its room on the server's map, or for a thing put on the map
      // in this session, the room it is in.
      const was = new Map(serverPlan.items.map((i) => [i.id, i.roomId]));
      for (const it of e.plan.items) {
        if (!was.has(it.id)) was.set(it.id, whereOf(serverPlan, data, it.id).roomId ?? it.roomId);
      }
      const byRoom = new Map<string, string[]>();
      for (const it of e.plan.items) {
        const before = was.get(it.id);
        if (!before || before === it.roomId) continue;
        if (it.subject === 'thing')
          byRoom.set(it.roomId, [...(byRoom.get(it.roomId) ?? []), it.id]);
        else {
          const place = await inventoryApi.place(it.id);
          const moved = await inventoryApi.updatePlace(
            it.id,
            { parentId: it.roomId },
            place.rowVersion,
          );
          events.push(...moved.auditEvents);
        }
      }
      for (const [roomId, thingIds] of byRoom) {
        const moved = await inventoryApi.move({ thingIds, to: { placeId: roomId } });
        events.push(...moved.auditEvents);
      }
      const saved = await mapApi.saveLayout(locationId, bodyOf(e.plan, version));
      events.push(...saved.auditEvents);
      setVersion(saved.body.version);
      e.setArranging(false);
      setDirty(false);
      offerUndo({ title: t`Map arranged` }, events, { onUndone: () => void refresh() });
      await refresh();
    } catch (err) {
      const reason = isApiError(err)
        ? (err.details as { reason?: string } | undefined)?.reason
        : undefined;
      toast({
        title:
          reason === 'arranged_since'
            ? t`Someone arranged this map since you opened it`
            : t`Couldn’t save the map`,
        description: errorText(err),
        tone: 'danger',
      });
      if (reason === 'arranged_since') {
        e.setArranging(false);
        setDirty(false);
        await refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  // ---- Floor plan to map (D266) -------------------------------------------------------------

  async function beginReview(view: FloorPlanView) {
    const e = engineRef.current;
    if (!e) return;
    const r = startReview(view, serverPlan, data, es.levelKey, reviewWords);
    if (!r) return;
    let url = previews.current.get(view.id) ?? null;
    if (!url && view.file?.mime.startsWith('image/')) {
      try {
        url = (await inventoryApi.fileUrl(view.file.id, 'display')).url;
      } catch {
        url = null;
      }
    }
    setUnderlayUrl(url);
    setShowPlan(true);
    setKeepPlan(false);
    setReviewMessage(null);
    setDirty(false);
    e.select(null);
    e.setReviewing(true);
    e.setArranging(true);
    e.setPlanView(true, false);
    levelAfter.current = r.floors[0]?.levelKey ?? null;
    setReview(r);
  }

  function endReview() {
    const e = engineRef.current;
    setReview(null);
    setUnderlayUrl(null);
    setReviewMessage(null);
    if (!e) return;
    e.setReviewing(false);
    e.setUnderlays([]);
    e.setArranging(false);
    e.setPlan(clone(serverPlan));
    setDirty(false);
  }

  const nameOfLevel = (key: string) => plan.levels.find((l) => l.key === key)?.name ?? '';

  async function addRooms() {
    const r = reviewRef.current;
    if (!r) return;
    setAdding(true);
    setReviewMessage(null);
    const floors = serverPlan.levels.filter((l) => l.id !== null).length;
    try {
      const saved = await mapApi.applyPlan(
        r.planId,
        applyBodyOf(r, version, keepPlan, reviewWords, floors, nameOfLevel),
      );
      const n = addCount(r);
      setVersion(saved.body.version);
      endReview();
      setPlanId(null);
      offerUndo(
        {
          title: plural(n, {
            one: 'Added # room from the plan',
            other: 'Added # rooms from the plan',
          }),
        },
        saved.auditEvents,
        { onUndone: () => void refresh() },
      );
      await refresh();
    } catch (err) {
      const reason = isApiError(err)
        ? (err.details as { reason?: string } | undefined)?.reason
        : undefined;
      if (reason === 'arranged_since' || reason === 'changed_since') {
        // The map changed under the review (an arrange, or a room it would use was put on the
        // map or moved): loaded again, the rooms placed on it, names and choices kept.
        setReviewMessage(
          t`Someone arranged this map since you started. Load it again; your rooms stay to add.`,
        );
        placeAgain.current = true;
        await refresh();
      } else if (reason === 'not_ready') {
        // Someone else added this plan's rooms, or discarded it, meanwhile.
        endReview();
        setPlanId(null);
        toast({ title: t`Someone else added or discarded this plan.`, tone: 'danger' });
        await refresh();
      } else if (reason === 'rooms_overlap') {
        setReviewMessage(t`Rooms can’t overlap.`);
      } else {
        toast({ title: t`Couldn’t save the map`, description: errorText(err), tone: 'danger' });
      }
    } finally {
      setAdding(false);
    }
  }

  async function discardPlan() {
    const id = planId;
    if (!id) return;
    if (
      !(await confirm({
        title: t`Discard this plan?`,
        body: t`Nothing is added. The plan is deleted.`,
        confirmLabel: t`Discard`,
        destructive: true,
      }))
    )
      return;
    try {
      await mapApi.discardPlan(id);
      if (reviewRef.current) endReview();
      setPlanId(null);
      void qc.invalidateQueries({ queryKey: mapKeys.map(locationId) });
    } catch (err) {
      toast({ title: t`Couldn’t save the map`, description: errorText(err), tone: 'danger' });
    }
  }

  async function retryPlan() {
    const id = planId;
    if (!id) return;
    try {
      qc.setQueryData(mapKeys.plan(id), await mapApi.retryPlan(id));
    } catch (err) {
      toast({ title: t`Couldn’t read this plan.`, description: errorText(err), tone: 'danger' });
    }
  }

  const editReview = (fn: (r: Review) => Review) => {
    const r = reviewRef.current;
    if (r) setReview(fn(r));
  };

  function setQuality(q: Quality) {
    setQualityState(q);
    try {
      localStorage.setItem(QUALITY_KEY, q);
    } catch {
      // Remembering the choice is a convenience: the map works without it.
    }
    engineRef.current?.setQuality(q);
  }

  // ---- The list's state, in the address -------------------------------------------------------

  const query: ListQuery = {
    q: typeof search.find === 'string' ? search.find : '',
    floor: typeof search.floor === 'string' ? search.floor : 'all',
    show: search.show === 'attention' ? 'attention' : 'room',
  };
  const setQuery = (next: Partial<ListQuery>, replace = false) => {
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({
        ...prev,
        ...(next.q !== undefined ? { find: next.q || undefined } : {}),
        ...(next.floor !== undefined
          ? { floor: next.floor === 'all' ? undefined : next.floor }
          : {}),
        ...(next.show !== undefined
          ? { show: next.show === 'room' ? undefined : (next.show satisfies ListShow) }
          : {}),
      }),
      replace,
    });
  };

  const showOnMap = (target: CardSel, innerId: string | null = null) => {
    const e = engineRef.current;
    if (!e) return;
    const roomId =
      target.type === 'room' ? target.id : plan.items.find((i) => i.id === target.id)?.roomId;
    const room = plan.rooms.find((r) => r.id === roomId);
    if (room && (es.allFloors || room.levelKey !== es.levelKey)) e.setLevel(room.levelKey);
    else if (es.focused && es.focused !== roomId) e.up();
    e.select(target);
    setInner(innerId);
    if (innerId) setDetail(true);
    stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  /** A list row: a node shows itself; a thing shows the node or room it is in, with its card. */
  const pickThing = (id: string) => {
    if (plan.items.some((i) => i.id === id)) return showOnMap({ type: 'item', id });
    const thing = data.things.find((x) => x.id === id);
    if (!thing) return;
    const parent = thing.parentId;
    if (plan.items.some((i) => i.id === parent)) showOnMap({ type: 'item', id: parent }, id);
    else showOnMap({ type: 'room', id: parent }, id);
  };

  /** #301: where an arrow key moved the selected room, said on the screen's own terms. */
  const movedWords: Record<Arrow, (room: string) => string> = {
    ArrowUp: (room) => t`Moved ${room} up.`,
    ArrowDown: (room) => t`Moved ${room} down.`,
    ArrowLeft: (room) => t`Moved ${room} left.`,
    ArrowRight: (room) => t`Moved ${room} right.`,
  };
  const nudge = (ev: KeyboardEvent): boolean => {
    if (ev.defaultPrevented) return false;
    if (!isArrow(ev.key) || ev.altKey || ev.ctrlKey || ev.metaKey) return false;
    // Not from a control that has arrow keys of its own (a field, a slider, a list, a dialog).
    if ((ev.target as HTMLElement | null)?.closest?.(OWN_ARROWS)) return false;
    // D267: Shift-arrow moves the room 10 cm, an arrow a metre.
    const done = engineRef.current?.nudgeRoom(ev.key, ev.shiftKey);
    if (!done) return false;
    ev.preventDefault();
    const words = done.moved
      ? movedWords[ev.key](isolate(done.room.name))
      : t`Rooms can’t overlap.`;
    // A held key moves the room on but is said once. The same words again (a second step the
    // same way) are said again: they differ by a space.
    if (!ev.repeat) setSaid((prev) => (prev === words ? `${words}\u00a0` : words));
    return true;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: nudge reads the engine through its ref
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (es.arranging && es.selected?.type === 'room' && nudge(ev)) return;
      if ((ev.target as HTMLElement | null)?.closest?.('input, textarea')) return;
      if (ev.key !== 'Escape') return;
      const e = engineRef.current;
      if (inner) setInner(null);
      else if (detail) setDetail(false);
      else if (es.selected) e?.select(null);
      else if (es.focused) e?.up();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [inner, detail, es.selected, es.focused, es.arranging]);

  const levels = plan.levels;
  const placesHere = plan.rooms.filter((r) => r.levelKey === es.levelKey);
  const pinWords: Record<MapAttentionKind, { long: string; short: string }> = {
    low: { long: t`Low stock`, short: t`Low` },
    lent: { long: t`Lent out`, short: t`Lent` },
    due: { long: t`Due soon`, short: t`Due` },
  };
  const hints: Record<Hint, string> = {
    move: t`Drag anything to move it. Drop small things on a counter, desk, shelf or box; wall things go on the nearest wall. To move a room, hold its floor, then drag. Drag its amber corner to resize it.`,
    room: t`Drag on empty ground to draw a new room on this floor.`,
    overlap: t`Rooms can’t overlap. Draw on empty ground.`,
    blocked: t`Rooms can’t overlap.`,
  };
  const reviewHint = t`Dashed rooms are from the plan and not added yet. Drag to move one; drag its corner to resize it.`;
  const planOpen =
    openPlan.data && ['reading', 'ready', 'failed'].includes(openPlan.data.status)
      ? openPlan.data
      : null;
  const emptyMap =
    !review && !es.arranging && data.canArrange && data.rooms.length === 0 && !planOpen;
  const proposalsHere = review
    ? review.proposals.filter(
        (p: Proposal) =>
          p.on && !p.skip && (review.floors[p.floor]?.levelKey ?? '_') === es.levelKey,
      )
    : [];

  return (
    <div className="kmap grid gap-6">
      {scope ? <ScopeNotes scope={scope} data={data} /> : null}
      <section
        className="kmap-stage"
        ref={stageRef}
        data-card={sel || review ? 'true' : 'false'}
        aria-label={t`Map of ${name}`}
      >
        <canvas ref={canvasRef} />
        <div ref={labelsRef} className="kmap-labels" aria-hidden="true" />
        <div ref={tipRef} className="kmap-tip" hidden />
        {glError ? (
          <div className="absolute inset-0 grid place-items-center p-6 text-center text-ink-2">
            <Trans>This browser can’t draw the map. The list below has everything on it.</Trans>
          </div>
        ) : null}
        {/* #330: the controls along the top and the card. Where the card is a sheet at the
            bottom (map.css), they stack in one column, so the card stops below Arrange's tools
            and Done and Cancel stay reachable; on a wide map the column isn't a box at all. */}
        <div className="kmap-stack">
          <div className="kmap-bar" data-map-reserve="top">
            <nav data-map-obstacle className="kmap-crumb" aria-label={t`Where you are on the map`}>
              <button type="button" onClick={() => engine?.showAll()}>
                {name}
              </button>
              {!es.allFloors && levels.length > 1 ? (
                <>
                  <span aria-hidden="true">›</span>
                  <button type="button" onClick={() => engine?.up()}>
                    {levelName}
                  </button>
                </>
              ) : null}
              {focusedRoom ? (
                <>
                  <span aria-hidden="true">›</span>
                  <span>{focusedRoom.name}</span>
                </>
              ) : null}
            </nav>
            <fieldset
              data-map-obstacle
              data-tour="map-view"
              className="kmap-seg"
              aria-label={t`View`}
            >
              <button
                type="button"
                aria-pressed={!es.planView}
                onClick={() => engine?.setPlanView(false)}
              >
                <Trans>3D</Trans>
              </button>
              <button
                type="button"
                aria-pressed={es.planView}
                onClick={() => engine?.setPlanView(true)}
              >
                <Trans>Plan</Trans>
              </button>
            </fieldset>
            {data.canArrange ? (
              review ? (
                <button
                  type="button"
                  className="kmap-btn primary"
                  disabled={adding || addCount(review) === 0}
                  onClick={() => void addRooms()}
                >
                  {adding ? (
                    <Trans>Saving…</Trans>
                  ) : (
                    plural(addCount(review), { one: 'Add # room', other: 'Add # rooms' })
                  )}
                </button>
              ) : es.arranging ? (
                <button
                  type="button"
                  className="kmap-btn primary"
                  disabled={saving}
                  onClick={() => void done()}
                >
                  {saving ? <Trans>Saving…</Trans> : <Trans>Done</Trans>}
                </button>
              ) : (
                <button
                  type="button"
                  data-map-obstacle
                  data-tour="map-arrange"
                  className="kmap-btn"
                  onClick={() => void startArranging()}
                >
                  <Trans>Arrange</Trans>
                </button>
              )
            ) : null}
            <fieldset
              data-map-obstacle
              data-tour="map-pins"
              className="kmap-chips"
              aria-label={t`Pins`}
            >
              {(['low', 'lent', 'due'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  className="kmap-chip"
                  aria-pressed={pins[k]}
                  onClick={() => setPins((p) => ({ ...p, [k]: !p[k] }))}
                >
                  <span className={`kmap-dot ${k}`} aria-hidden="true" />
                  <span className="kmap-long">{pinWords[k].long}</span>
                  <span className="kmap-short">{pinWords[k].short}</span>
                </button>
              ))}
            </fieldset>
          </div>
          {review ? (
            <div className="kmap-tools" data-map-obstacle data-map-reserve="top">
              <fieldset className="kmap-seg" aria-label={t`Arrange tool`}>
                <button type="button" aria-pressed="true">
                  <Trans>Move</Trans>
                </button>
              </fieldset>
              {underlayUrl ? (
                <Switch
                  className="kmap-switch min-h-11 gap-2 text-[13px]"
                  isSelected={showPlan}
                  onChange={setShowPlan}
                >
                  <Trans>Show the plan</Trans>
                </Switch>
              ) : null}
              <button
                type="button"
                className="kmap-btn"
                onClick={() => editReview((r) => turnRooms(r, serverPlan))}
              >
                <Trans>Turn the rooms</Trans>
              </button>
              <button type="button" className="kmap-btn" onClick={() => void discardPlan()}>
                <Trans>Discard</Trans>
              </button>
              <div className="kmap-hint">{reviewHint}</div>
            </div>
          ) : es.arranging ? (
            <div className="kmap-tools" data-map-obstacle data-map-reserve="top">
              <fieldset className="kmap-seg" aria-label={t`Arrange tool`}>
                <button
                  type="button"
                  aria-pressed={es.tool === 'move'}
                  onClick={() => engine?.setTool('move')}
                >
                  <Trans>Move</Trans>
                </button>
                <button
                  type="button"
                  aria-pressed={es.tool === 'room'}
                  onClick={() => engine?.setTool('room')}
                >
                  <Trans>Draw a room</Trans>
                </button>
              </fieldset>
              <button type="button" className="kmap-btn" onClick={() => void addFloor()}>
                <Trans>Add a floor</Trans>
              </button>
              {!planOpen ? (
                <button
                  type="button"
                  className="kmap-btn"
                  disabled={planAi.ai.kind !== 'on'}
                  aria-describedby={planAi.ai.kind !== 'on' ? 'kplan-blocked' : undefined}
                  onClick={() => setStartOpen(true)}
                >
                  <Trans>From a plan</Trans>
                </button>
              ) : null}
              <button type="button" className="kmap-btn" onClick={() => void cancelArranging()}>
                <Trans>Cancel</Trans>
              </button>
              <div className="kmap-hint">{hints[hint]}</div>
              {planAi.ai.kind !== 'on' && !planOpen ? (
                <div id="kplan-blocked" className="kmap-hint">
                  <BlockedLine ai={planAi.ai} announce={false} />
                </div>
              ) : null}
              {planOpen ? (
                <PlanState
                  plan={planOpen}
                  onCheck={() => void beginReview(planOpen)}
                  onRetry={() => void retryPlan()}
                  onDiscard={() => void discardPlan()}
                  onChoose={() => setStartOpen(true)}
                  onDraw={() => engine?.setTool('room')}
                />
              ) : null}
              {placedByKept.length > 0 ? (
                // #194: things Kept put on the floor from room photos, to move where they stand.
                <div className="kmap-hint">
                  <Trans>Placed by Kept from room photos: move them where they stand.</Trans>{' '}
                  {placedByKept.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      className="kmap-btn"
                      onClick={() => showOnMap({ type: 'item', id: i.id })}
                    >
                      <bdi>{i.name}</bdi>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : planOpen ? (
            <div className="kmap-tools" data-map-obstacle data-map-reserve="top">
              <PlanState
                plan={planOpen}
                onCheck={() => void beginReview(planOpen)}
                onRetry={() => void retryPlan()}
                onDiscard={() => void discardPlan()}
                onChoose={() => setStartOpen(true)}
                onDraw={() => {
                  void startArranging();
                  engine?.setTool('room');
                }}
              />
            </div>
          ) : null}
          {review ? (
            <PlanPanel
              review={review}
              location={name}
              levels={serverPlan.levels}
              newFloorName={(i) =>
                reviewWords.floor(serverPlan.levels.filter((l) => l.id).length + i + 1)
              }
              selected={es.selected?.type === 'room' ? es.selected.id : null}
              onSelect={(key) => {
                const fl = review.proposals.find((p) => p.key === key);
                const lvl = fl ? review.floors[fl.floor]?.levelKey : undefined;
                if (lvl && lvl !== es.levelKey) engine?.setLevel(lvl);
                engine?.select({ type: 'room', id: key });
              }}
              onEdit={(key, change) => editReview((r) => editProposal(r, key, change))}
              onFloor={(index, levelKey) => {
                editReview((r) => moveFloor(r, serverPlan, index, levelKey));
                levelAfter.current = levelKey;
              }}
              onRescale={(key, w, d) => editReview((r) => rescale(r, serverPlan, key, w, d))}
              keepPlan={keepPlan}
              onKeepPlan={setKeepPlan}
              message={reviewMessage}
            />
          ) : sel ? (
            <MapCard
              sel={sel}
              plan={plan}
              view={data}
              countsOn={access(data.locationId).moduleOn('counts')}
              contents={contents}
              level={plan.levels.find((l) => l.key === es.levelKey)}
              focused={es.focused}
              arranging={es.arranging}
              inner={inner}
              setInner={(id) => {
                setInner(id);
                if (id) setDetail(true);
              }}
              part={part}
              setPart={setPart}
              detail={detail}
              setDetail={setDetail}
              onClose={() => engine?.select(null)}
              onSelect={(s) => engine?.select(s)}
              onOpenRoom={(id) => engine?.drill(id)}
              onGoLevel={(key) => engine?.setLevel(key)}
              onTurn={(id) => engine?.turnItem(id)}
              onShape={setShape}
              onRemove={removeItem}
              onRoomKind={(id, kind) => setRoom(id, { kind })}
              onSurface={(id, surface) => setRoom(id, { surface })}
              onRoomSize={setRoomSize}
              onAdd={addThing}
              onPutOn={putThingOn}
              onTakeOff={takeThingOff}
              onAddOn={addOnIt}
              onHeight={setHeight}
              chosenShape={chosenShape}
              here={scope?.placeId ?? null}
            />
          ) : null}
        </div>
        {emptyMap ? (
          <EmptyMap
            ai={planAi.ai}
            onStart={() => setStartOpen(true)}
            onArrange={() => void startArranging()}
          />
        ) : null}
        <div className="kmap-ctl" data-map-obstacle data-map-reserve="bottom">
          {levels.length > 1 ? (
            <fieldset className="kmap-floors" aria-label={t`Floor`} data-tour="map-floors">
              {[...levels].reverse().map((l) => (
                <button
                  key={l.key}
                  type="button"
                  style={{ ['--o' as string]: String(levels.indexOf(l)) }}
                  aria-label={l.name}
                  title={l.name}
                  aria-pressed={!es.allFloors && l.key === es.levelKey}
                  onClick={() => engine?.setLevel(l.key)}
                >
                  {l.short}
                </button>
              ))}
              <button
                type="button"
                className="all"
                style={{ ['--o' as string]: '99' }}
                aria-label={t`All floors`}
                title={t`All floors`}
                aria-pressed={es.allFloors}
                onClick={() => engine?.showAll()}
              >
                <Trans>All</Trans>
              </button>
            </fieldset>
          ) : null}
          <button type="button" aria-label={t`Zoom in`} onClick={() => engine?.zoomBy(1.4)}>
            +
          </button>
          <button type="button" aria-label={t`Zoom out`} onClick={() => engine?.zoomBy(1 / 1.4)}>
            −
          </button>
          {es.planView ? null : (
            <>
              <button type="button" aria-label={t`Turn left`} onClick={() => engine?.turnBy(1)}>
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 12a8 8 0 1 0 2.4-5.7" />
                  <path d="M4 4v4h4" />
                </svg>
              </button>
              <button
                type="button"
                className="kmap-turn-end"
                aria-label={t`Turn right`}
                onClick={() => engine?.turnBy(-1)}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M20 12a8 8 0 1 1-2.4-5.7" />
                  <path d="M20 4v4h-4" />
                </svg>
              </button>
            </>
          )}
          <button type="button" aria-label={t`Show the whole floor`} onClick={() => engine?.home()}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 11l8-7 8 7v9H4z" />
            </svg>
          </button>
        </div>
        <div className="kmap-readout" data-map-obstacle data-map-reserve="bottom">
          {debug && stats ? (
            <div>
              <b>{stats.fps ?? '–'}</b> fps, worst{' '}
              <b>{stats.worst ? stats.worst.toFixed(0) : '–'}</b> ms, <b>{stats.calls}</b> draw
              calls, {(stats.triangles / 1000).toFixed(0)}k tris
              <br />
              {quality === 'detailed'
                ? `${stats.models} models, ${(stats.bytes / 1024).toFixed(0)} KB${stats.loading ? `, loading ${stats.loading}` : ''}${stats.failed ? `, ${stats.failed} failed` : ''}`
                : 'simple: nothing downloaded'}
              , first draw <b>{stats.firstDraw ? stats.firstDraw.toFixed(0) : '–'}</b> ms
            </div>
          ) : null}
          <div className="kmap-toggles">
            <Switch
              className="min-h-8 gap-2 text-[12.5px]"
              isSelected={quality === 'detailed'}
              onChange={(on) => setQuality(on ? 'detailed' : 'simple')}
            >
              <Trans>Detailed models</Trans>
            </Switch>
            {debug ? (
              <Switch
                className="min-h-8 gap-2 text-[12.5px]"
                isSelected={shadows}
                onChange={(on) => {
                  setShadows(on);
                  engine?.setShadows(on);
                }}
              >
                shadows
              </Switch>
            ) : null}
          </div>
        </div>
        <p className="sr-only" role="status" aria-live="polite">
          {said}
        </p>
      </section>

      {/* M9: the map for screen readers and keyboards, as a list beside it. */}
      <section className="sr-only focus-within:not-sr-only" aria-label={t`Places on this level`}>
        <h2 className="m-0 font-semibold text-[16px]">
          <Trans>Places on this level</Trans>
        </h2>
        <ul className="m-0 grid list-none gap-1 p-0">
          {placesHere.map((r) => {
            const inRoom = plan.items.filter((i) => i.roomId === r.id && !i.on);
            return (
              <li key={r.id}>
                <button
                  type="button"
                  className="kmap-nm"
                  onClick={() => showOnMap({ type: 'room', id: r.id })}
                >
                  {r.name}
                </button>
                {inRoom.length ? (
                  <ul className="kmap-crows">
                    {inRoom.map((i) => (
                      <li key={i.id}>
                        <button type="button" onClick={() => showOnMap({ type: 'item', id: i.id })}>
                          {i.name}
                          {countIn(contents, i) !== null
                            ? `${f.sep}${f.num(countIn(contents, i) ?? 0)}`
                            : ''}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
          {proposalsHere.map((p) => {
            const room = p.name;
            const w = lengths.imperial
              ? lengths.span(mToCm(p.w))
              : f.num(Math.round(p.w * 10) / 10);
            const d = lengths.imperial
              ? lengths.span(mToCm(p.d))
              : f.num(Math.round(p.d * 10) / 10);
            return (
              <li key={p.key}>
                <button
                  type="button"
                  className="kmap-nm"
                  onClick={() => engine?.select({ type: 'room', id: p.key })}
                >
                  {lengths.imperial ? (
                    <Trans>
                      <bdi>{room}</bdi>, from the plan, not added, {w} by {d}
                    </Trans>
                  ) : (
                    <Trans>
                      <bdi>{room}</bdi>, from the plan, not added, {w} by {d} metres
                    </Trans>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <StartPlanSheet
        isOpen={startOpen}
        onOpenChange={setStartOpen}
        locationId={locationId}
        provider={planAi.provider}
        onStarted={(view, preview) => {
          if (preview) previews.current.set(view.id, preview);
          qc.setQueryData(mapKeys.plan(view.id), view);
          setPlanId(view.id);
        }}
      />

      <WhatsIn
        name={name}
        plan={plan}
        view={data}
        contents={contents}
        query={query}
        setQuery={setQuery}
        onRoom={(id) => showOnMap({ type: 'room', id })}
        onThing={pickThing}
      />
      <p className="text-small text-ink-3">
        <Trans>
          Furniture, plants and the AC units are free models from Poly Haven (CC0), shrunk for
          phones. Turn off Detailed models to download none.
        </Trans>
      </p>
      {debug ? <p className="text-small text-ink-3">{JSON.stringify(modelStats())}</p> : null}
    </div>
  );
}
