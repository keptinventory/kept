/**
 * The location map's types (1.x, D237), as `apps/server/src/map/{view,service}.ts` answer them.
 * Layout positions and sizes are whole centimetres; the map draws in metres.
 */
import type {
  ExtractionStatus,
  FloorPlanStatus,
  MapRoomKind,
  MapSurface,
  PlanDrafts,
  PlanExtraction,
} from '@kept/shared';

export type MapRoomLayout = {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: MapRoomKind;
  surface: MapSurface;
};

export type MapNodeLayout = {
  x: number;
  z: number;
  rot: number;
  model: string | null;
  hostId: string | null;
  /** A thing on a wall (#138): how high its middle hangs, in centimetres; null when it stands.
   * Missing from a map read before #138. */
  height?: number | null;
  /** Kept put it here by itself (a room photo's accepted thing, #194): the next arrange shows it
   * to nudge. Optional: older servers and the demo leave it out. */
  placedByKept?: boolean;
};

export type MapLevelView = { id: string | null; name: string | null };

export type MapRoomView = {
  id: string;
  name: string;
  shortCode: string | null;
  /** It carries a printed label: the amber tape, else no code in a list. Optional: an older
   * server leaves it out (no tape then). */
  labelPrinted?: boolean;
  levelId: string | null;
  kindKey: string;
  layout: MapRoomLayout | null;
};

export type MapNodeView = {
  id: string;
  subject: 'place' | 'thing';
  name: string;
  shortCode: string | null;
  /** It carries a printed label: the amber tape, else no code in a list. Optional: an older
   * server leaves it out (no tape then). */
  labelPrinted?: boolean;
  roomId: string;
  /** The nearest room or node above it in Kept's tree. */
  parentId: string;
  kindKey: string | null;
  typeKey: string | null;
  isContainer: boolean;
  quantity: number;
  layout: MapNodeLayout | null;
  /** Furniture made from a place template (#238): its grid as it stands and its compartments.
   * Missing from a server before 1.14.4. */
  grid?: { columns: number; rows: number; kind: 'grid' | 'levels' | 'drawers' } | null;
  compartments?: MapCompartment[];
  /** A rack (#373): its units and the gear mounted in it. Missing from a server before 1.14.7. */
  rack?: MapRack | null;
  /** #484: a thing's real outside in millimetres, drawn at that size; null for a place or a thing
   * with none, missing from a server before 1.14.9. */
  size?: { w: number; d: number; h: number } | null;
};

/** A rack on the map (#373): each piece of gear at its unit, counted from the bottom. */
export type MapRack = {
  units: number;
  numbering: 'bottom' | 'top';
  mount: 'floor' | 'wall';
  gear: {
    id: string;
    name: string;
    u: number;
    units: number;
    face: 'front' | 'rear';
    full: boolean;
  }[];
};

/** A compartment of furniture on the map (#238): where it sits on the furniture's grid. */
export type MapCompartment = {
  id: string;
  name: string;
  shortCode: string | null;
  labelPrinted: boolean;
  n: number;
  row: number;
  col: number;
  rows: number;
  cols: number;
};

export type MapThingView = {
  id: string;
  name: string;
  shortCode: string | null;
  /** It carries a printed label: the amber tape, else no code in a list. Optional: an older
   * server leaves it out (no tape then). */
  labelPrinted?: boolean;
  quantity: number;
  parentId: string;
  /** Its built-in type (its own or its nearest built-in parent's), for its shape (D249). */
  typeKey: string | null;
  /** A custom type's own name ("Television"). */
  typeName: string | null;
  isContainer: boolean;
  /** The compartment of its furniture it is in (#238); missing from an older server. */
  compartmentId?: string | null;
};

export type MapAttentionKind = 'low' | 'lent' | 'due';

export type MapAttention = {
  subjectId: string;
  kind: MapAttentionKind;
  title: string | null;
  sourceType: string | null;
  state: string | null;
  dueOn: string | null;
  person: string | null;
  quantity: number | null;
  min: number | null;
};

/** GET /api/v1/locations/:id/map */
export type MapView = {
  locationId: string;
  canArrange: boolean;
  version: string | null;
  /** 1.14.3 (D266): floor plans being read or waiting for review, newest first; members and up
   * only (absent from an older server). */
  openPlans?: OpenPlan[];
  levels: MapLevelView[];
  rooms: MapRoomView[];
  nodes: MapNodeView[];
  things: MapThingView[];
  more: number;
  attention: MapAttention[];
};

/** PUT /api/v1/locations/:id/layout: the whole layout of one arrange session. */
export type LayoutBody = {
  version: string | null;
  rooms: ({ id: string } & MapRoomLayout)[];
  nodes: {
    id: string;
    x: number;
    z: number;
    rot: number;
    model: string;
    hostId: string | null;
    /** #138: centimetres, for a thing on a wall; null for everything standing. */
    height: number | null;
  }[];
};

// ---- Floor plan to map (1.14.3, D266; apps/server/src/map/floor-plans.ts) ----------------------

export type OpenPlan = { id: string; status: FloorPlanStatus };

/** GET /api/v1/floor-plans/:id */
export type FloorPlanView = {
  id: string;
  locationId: string;
  status: FloorPlanStatus;
  turn: number;
  keepPlan: boolean;
  createdAt: string;
  /** The read's latest attempt. */
  read: {
    status: ExtractionStatus;
    reason: string | null;
    pausedUntil: string | null;
    attempt: number;
  } | null;
  /** The upload, for the underlay (POST /api/v1/files/:id/url) while the review is open. */
  file: { id: string; attachmentId: string; mime: string } | null;
  /** The image the model read, which its boxes are fractions of. */
  image: { w: number; h: number } | null;
  answer: PlanExtraction | null;
  drafts: PlanDrafts | null;
};

/** POST /api/v1/locations/:id/floor-plans */
export type StartPlanBody = {
  fileId: string;
  sha256?: string;
  turn?: 0 | 90 | 180 | 270;
  /** The file's own name, for the document it can be kept as. */
  name?: string;
};

/** POST /api/v1/floor-plans/:id/apply: whole centimetres, MAP_LIMITS. */
export type ApplyPlanBody = {
  version: string | null;
  keepPlan: boolean;
  floors: { key: string; id: string | null; name: string }[];
  rooms: {
    key: string;
    floorKey: string | null;
    placeId: string | null;
    name: string;
    kind: MapRoomKind;
    surface: MapSurface;
    x: number;
    z: number;
    w: number;
    d: number;
  }[];
};

export type ApplyPlanResult = {
  version: string | null;
  rooms: { key: string; id: string }[];
  floors: { key: string; id: string }[];
};
