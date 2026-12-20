import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { promisify } from 'util';

/**
 * Road pathfinding for BLUE ground orders (fastest route on the DCS road network).
 *
 * The graph is the DCS road file of the terrain (junctions and lines), extracted by
 * DCS SERVER/TOOLS/roads/roads_extract.py --graph into backend/data/roads/<terrain>-graph.json.gz.
 * Loaded once, on first use, into typed arrays (~600k junctions, ~740k lines for Syria). Every line keeps its real
 * ends: at a junction the route goes from the end of one line to the start of the next (they do not touch, gaps of
 * tens of metres), never through the junction centre, which only links the lines and guides the search.
 *
 * route(start, waypoints) returns the points DCS must drive, [lat, lon, road] (road 1 = on the road):
 *  - each leg (start -> waypoint 1 -> waypoint 2 ...) is the fastest of: straight cross-country, or cross-country to a
 *    nearby road, along the roads (A*, cost = time by road class), cross-country to the waypoint;
 *  - the points are the road geometry simplified (junctions and bends kept), so DCS follows the same roads;
 *  - the start point itself is not included (DCS starts from the live position of each group).
 */

const KMH = { motorway: 70, primary: 60, secondary: 45, link: 40, track: 30 };
const OFFROAD_KMH = 15;      // cross-country: the road wins unless it is a long detour
const ENTRY_M = 2000;        // roads farther than this from a point are not considered for it
const ENTRY_EDGES = 6;       // nearest lines tried as road entry / exit per point
const ON_ROAD_M = 25;        // a waypoint this close to the road is on the road (no off-road tail)
const MAX_EXPANSIONS = 600000;
const SIMPLIFY_M = 8;
const MAX_POINTS = 300;      // per group, all legs together
const CELL_DEG = 0.01;

const M_PER_DEG = 111320;
const DEFAULT_FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../data/roads/syria-graph.json.gz');
const gunzip = promisify(zlib.gunzip);

let graph = null;
let loading = null;

const distM = (lat1, lon1, lat2, lon2) => {
  const k = Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return Math.hypot((lat2 - lat1) * M_PER_DEG, (lon2 - lon1) * M_PER_DEG * k);
};

async function load(file) {
  const raw = await fs.promises.readFile(file);
  const text = file.endsWith('.gz') ? (await gunzip(raw)).toString('utf8') : raw.toString('utf8');
  const data = JSON.parse(text);
  const nodeCount = data.n.length / 2;
  const nodeLat = new Float64Array(nodeCount);
  const nodeLon = new Float64Array(nodeCount);
  for (let i = 0; i < nodeCount; i += 1) {
    nodeLat[i] = data.n[2 * i] / 1e5;
    nodeLon[i] = data.n[2 * i + 1] / 1e5;
  }
  const edgeCount = data.e.length;
  const edgeFrom = new Int32Array(edgeCount);
  const edgeTo = new Int32Array(edgeCount);
  const edgeSpeed = new Float32Array(edgeCount); // m/s
  const edgeLen = new Float32Array(edgeCount);
  const geomStart = new Int32Array(edgeCount + 1);
  let total = 0;
  for (const e of data.e) total += (e.length - 3) / 2;
  const lat = new Float64Array(total);
  const lon = new Float64Array(total);
  let p = 0;
  data.e.forEach((e, id) => {
    const [a, b, cls] = e;
    edgeFrom[id] = a;
    edgeTo[id] = b;
    edgeSpeed[id] = (KMH[data.classes[cls]] || 30) / 3.6;
    geomStart[id] = p;
    let x = 0;
    let y = 0;
    for (let i = 3; i < e.length; i += 2) {
      x += e[i]; y += e[i + 1];
      lon[p] = x / 1e5; lat[p] = y / 1e5; p += 1;
    }
    let len = 0;
    for (let i = geomStart[id] + 1; i < p; i += 1) len += distM(lat[i - 1], lon[i - 1], lat[i], lon[i]);
    edgeLen[id] = len;
  });
  geomStart[edgeCount] = p;
  // Adjacency (CSR): edges touching each node.
  const degree = new Int32Array(nodeCount + 1);
  for (let id = 0; id < edgeCount; id += 1) { degree[edgeFrom[id] + 1] += 1; degree[edgeTo[id] + 1] += 1; }
  for (let i = 0; i < nodeCount; i += 1) degree[i + 1] += degree[i];
  const adj = new Int32Array(degree[nodeCount]);
  const fill = degree.slice(0, nodeCount);
  for (let id = 0; id < edgeCount; id += 1) { adj[fill[edgeFrom[id]]++] = id; adj[fill[edgeTo[id]]++] = id; }
  // Grid of the cells crossed by each line (bounding box), for the nearest-road queries.
  const cells = new Map();
  for (let id = 0; id < edgeCount; id += 1) {
    let s = Infinity; let n = -Infinity; let w = Infinity; let ea = -Infinity;
    for (let i = geomStart[id]; i < geomStart[id + 1]; i += 1) {
      if (lat[i] < s) s = lat[i]; if (lat[i] > n) n = lat[i];
      if (lon[i] < w) w = lon[i]; if (lon[i] > ea) ea = lon[i];
    }
    for (let ci = Math.floor(s / CELL_DEG); ci <= Math.floor(n / CELL_DEG); ci += 1) {
      for (let cj = Math.floor(w / CELL_DEG); cj <= Math.floor(ea / CELL_DEG); cj += 1) {
        const key = ci * 100000 + cj;
        const list = cells.get(key);
        if (list) list.push(id); else cells.set(key, [id]);
      }
    }
  }
  let maxSpeed = 0;
  for (let id = 0; id < edgeCount; id += 1) if (edgeSpeed[id] > maxSpeed) maxSpeed = edgeSpeed[id];
  return { nodeCount, nodeLat, nodeLon, edgeFrom, edgeTo, edgeSpeed, edgeLen, geomStart, lat, lon, degree, adj, cells, maxSpeed };
}

/** Loads the graph (once). Resolves to false when the file is missing. */
export function ensureLoaded(file = process.env.GROUND_ROAD_GRAPH || DEFAULT_FILE) {
  if (graph) return Promise.resolve(true);
  if (!loading) {
    loading = load(file)
      .then((g) => { graph = g; return true; })
      .catch((error) => { loading = null; console.warn('[roadRouter] graph not loaded:', error.message); return false; });
  }
  return loading;
}

export const isLoaded = () => Boolean(graph);

// Nearest point of up to ENTRY_EDGES lines within ENTRY_M: [{ edge, seg, t, along, lat, lon, d }].
function nearestEdges(g, pLat, pLon) {
  const k = Math.cos(pLat * (Math.PI / 180));
  const r = Math.ceil(ENTRY_M / (CELL_DEG * M_PER_DEG * k)) + 1;
  const ci = Math.floor(pLat / CELL_DEG);
  const cj = Math.floor(pLon / CELL_DEG);
  const best = new Map();
  for (let di = -r; di <= r; di += 1) {
    for (let dj = -r; dj <= r; dj += 1) {
      const list = g.cells.get((ci + di) * 100000 + cj + dj);
      if (!list) continue;
      for (const edge of list) {
        if (best.has(edge)) continue;
        let hit = null;
        for (let i = g.geomStart[edge]; i < g.geomStart[edge + 1] - 1; i += 1) {
          const ax = (g.lon[i] - pLon) * M_PER_DEG * k; const ay = (g.lat[i] - pLat) * M_PER_DEG;
          const bx = (g.lon[i + 1] - pLon) * M_PER_DEG * k; const by = (g.lat[i + 1] - pLat) * M_PER_DEG;
          const dx = bx - ax; const dy = by - ay;
          const l2 = dx * dx + dy * dy;
          const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
          const d = Math.hypot(ax + dx * t, ay + dy * t);
          if (!hit || d < hit.d) hit = { seg: i, t, d };
        }
        if (!hit || hit.d > ENTRY_M) { best.set(edge, null); continue; }
        const i = hit.seg;
        let along = 0;
        for (let j = g.geomStart[edge] + 1; j <= i; j += 1) along += distM(g.lat[j - 1], g.lon[j - 1], g.lat[j], g.lon[j]);
        along += hit.t * distM(g.lat[i], g.lon[i], g.lat[i + 1], g.lon[i + 1]);
        best.set(edge, {
          edge, seg: i, t: hit.t, along, d: hit.d,
          lat: g.lat[i] + (g.lat[i + 1] - g.lat[i]) * hit.t,
          lon: g.lon[i] + (g.lon[i + 1] - g.lon[i]) * hit.t,
        });
      }
    }
  }
  return [...best.values()].filter(Boolean).sort((a, b) => a.d - b.d).slice(0, ENTRY_EDGES);
}

// Points of a line between its projection hit and one end (toEnd: towards edgeTo), hit excluded, end included.
function partial(g, hit, toEnd) {
  const out = [];
  if (toEnd) for (let i = hit.seg + 1; i < g.geomStart[hit.edge + 1]; i += 1) out.push([g.lat[i], g.lon[i]]);
  else for (let i = hit.seg; i >= g.geomStart[hit.edge]; i -= 1) out.push([g.lat[i], g.lon[i]]);
  return out;
}

function edgePoints(g, edge, fromNode) {
  const out = [];
  const s = g.geomStart[edge];
  const e = g.geomStart[edge + 1];
  if (g.edgeFrom[edge] === fromNode) for (let i = s; i < e; i += 1) out.push([g.lat[i], g.lon[i]]);
  else for (let i = e - 1; i >= s; i -= 1) out.push([g.lat[i], g.lon[i]]);
  return out;
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const { k, v } = this;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]]; i = p;
    }
  }
  pop() {
    const { k, v } = this;
    const top = v[0];
    const lk = k.pop(); const lv = v.pop();
    if (k.length) {
      k[0] = lk; v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; const r = l + 1; let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]]; i = m;
      }
    }
    return top;
  }
  peekKey() { return this.k[0]; }
}

// One leg: [[lat, lon, road], ...] from a (excluded) to b (included).
function leg(g, a, b) {
  const off = OFFROAD_KMH / 3.6;
  const straight = distM(a.lat, a.lon, b.lat, b.lon) / off;
  const entries = nearestEdges(g, a.lat, a.lon);
  const exits = nearestEdges(g, b.lat, b.lon);
  const exitTail = (hit) => (hit.d > ON_ROAD_M ? hit.d / off : 0);
  let best = straight;
  let bestPath = null; // { kind: 'same' | 'graph', ... }

  // Entry and exit on the same line: along the line between the two hits.
  for (const en of entries) {
    for (const ex of exits) {
      if (en.edge !== ex.edge) continue;
      const cost = en.d / off + Math.abs(ex.along - en.along) / g.edgeSpeed[en.edge] + exitTail(ex);
      if (cost < best) { best = cost; bestPath = { kind: 'same', en, ex }; }
    }
  }

  // A* over the junctions; seeds are the ends of the entry lines, goals the ends of the exit lines.
  const dist = new Map();
  const prev = new Map(); // node -> [prevNode | -1, edge, entry]
  const heap = new Heap();
  const h = (n) => distM(g.nodeLat[n], g.nodeLon[n], b.lat, b.lon) / g.maxSpeed;
  for (const en of entries) {
    const sp = g.edgeSpeed[en.edge];
    for (const [node, along] of [[g.edgeFrom[en.edge], en.along], [g.edgeTo[en.edge], g.edgeLen[en.edge] - en.along]]) {
      const c = en.d / off + along / sp;
      if (c < (dist.get(node) ?? Infinity)) { dist.set(node, c); prev.set(node, [-1, en.edge, en]); heap.push(c + h(node), node); }
    }
  }
  const goals = new Map(); // node -> [{ ex, cost }]
  for (const ex of exits) {
    const sp = g.edgeSpeed[ex.edge];
    for (const [node, along] of [[g.edgeFrom[ex.edge], ex.along], [g.edgeTo[ex.edge], g.edgeLen[ex.edge] - ex.along]]) {
      const list = goals.get(node) || [];
      list.push({ ex, cost: along / sp + exitTail(ex) });
      goals.set(node, list);
    }
  }
  let expansions = 0;
  let goal = null;
  while (heap.size && heap.peekKey() < best && expansions < MAX_EXPANSIONS) {
    const u = heap.pop();
    const du = dist.get(u);
    expansions += 1;
    for (const gl of goals.get(u) || []) {
      if (du + gl.cost < best) { best = du + gl.cost; goal = { node: u, ex: gl.ex }; bestPath = { kind: 'graph' }; }
    }
    for (let i = g.degree[u]; i < g.degree[u + 1]; i += 1) {
      const edge = g.adj[i];
      const v = g.edgeFrom[edge] === u ? g.edgeTo[edge] : g.edgeFrom[edge];
      const c = du + g.edgeLen[edge] / g.edgeSpeed[edge];
      if (c < (dist.get(v) ?? Infinity)) { dist.set(v, c); prev.set(v, [u, edge, null]); heap.push(c + h(v), v); }
    }
  }

  const out = [];
  const exitPoints = (ex) => {
    out.push([ex.lat, ex.lon, 1]);
    if (ex.d > ON_ROAD_M) out.push([b.lat, b.lon, 0]);
    else out[out.length - 1] = [b.lat, b.lon, 1];
  };
  if (!bestPath) {
    out.push([b.lat, b.lon, 0]);
  } else if (bestPath.kind === 'same') {
    const { en, ex } = bestPath;
    out.push([en.lat, en.lon, 1]);
    const forward = ex.along >= en.along;
    const s = forward ? en.seg + 1 : en.seg;
    const e = forward ? ex.seg : ex.seg + 1;
    if (forward) for (let i = s; i <= e; i += 1) out.push([g.lat[i], g.lon[i], 1]);
    else for (let i = s; i >= e; i -= 1) out.push([g.lat[i], g.lon[i], 1]);
    exitPoints(ex);
  } else {
    const chain = [];
    let n = goal.node;
    let entry = null;
    while (n >= 0) {
      const [p, edge, en] = prev.get(n);
      chain.push({ node: n, from: p, edge });
      if (p < 0) { entry = en; break; }
      n = p;
    }
    chain.reverse();
    const first = chain[0];
    out.push([entry.lat, entry.lon, 1]);
    for (const q of partial(g, entry, g.edgeTo[entry.edge] === first.node)) out.push([q[0], q[1], 1]);
    for (let i = 1; i < chain.length; i += 1) {
      for (const q of edgePoints(g, chain[i].edge, chain[i].from)) out.push([q[0], q[1], 1]);
    }
    const ex = goal.ex;
    const fromEnd = g.edgeTo[ex.edge] === goal.node;
    const back = partial(g, ex, fromEnd).reverse(); // line end ... hit (exclusive)
    for (const q of back) out.push([q[0], q[1], 1]);
    exitPoints(ex);
  }
  return out;
}

// Douglas-Peucker on runs of the same road flag (the switch points are always kept).
function simplify(points, tol) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1; keep[points.length - 1] = 1;
  for (let i = 1; i < points.length; i += 1) if (points[i][2] !== points[i - 1][2]) { keep[i] = 1; keep[i - 1] = 1; }
  const k = Math.cos(points[0][0] * (Math.PI / 180));
  const stack = [];
  let s = 0;
  for (let i = 1; i < points.length; i += 1) if (keep[i]) { stack.push([s, i]); s = i; }
  while (stack.length) {
    const [i, j] = stack.pop();
    const ax = points[i][1] * k; const ay = points[i][0];
    const dx = points[j][1] * k - ax; const dy = points[j][0] - ay;
    const den = dx * dx + dy * dy;
    let bi = -1; let bd = 0;
    for (let m = i + 1; m < j; m += 1) {
      const px = points[m][1] * k - ax; const py = points[m][0] - ay;
      const t = den > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / den)) : 0;
      const d = Math.hypot(px - dx * t, py - dy * t) * M_PER_DEG;
      if (d > bd) { bd = d; bi = m; }
    }
    if (bd > tol) { keep[bi] = 1; stack.push([i, bi], [bi, j]); }
  }
  return points.filter((_, i) => keep[i]);
}

// Back-and-forth at junctions: in the DCS file a line can run past the junction where the next one starts, so the
// route reaches its end and comes back along the same line. Drop the point of such U-turns.
function despike(points) {
  const out = [];
  for (const p of points) {
    out.push(p);
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3);
      if (!b[2]) break;
      const k = Math.cos(b[0] * (Math.PI / 180));
      const ux = (b[1] - a[1]) * k; const uy = b[0] - a[0];
      const vx = (c[1] - b[1]) * k; const vy = c[0] - b[0];
      const lu = Math.hypot(ux, uy) * M_PER_DEG; const lv = Math.hypot(vx, vy) * M_PER_DEG;
      const cos = (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1);
      // Nearly straight back (the next point lies on the same line): always; a sharper corner: only when short.
      if (lu < 0.5 || cos < -0.94 || (cos < -0.5 && Math.min(lu, lv) < 80)) out.splice(out.length - 2, 1);
      else break;
    }
  }
  return out;
}

const round = (p) => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6, p[2]];

/**
 * Fastest route from `start` through `waypoints` ({ lat, lon }). Returns { points, waypointIndex } where points are
 * [lat, lon, road] and waypointIndex[i] is the index in points of waypoint i. Null when the graph is not loaded.
 * `cache` (a Map) lets several groups with the same waypoints share the legs after the first.
 */
export function route(start, waypoints, cache = null) {
  const g = graph;
  if (!g) return null;
  const legs = [];
  let from = start;
  waypoints.forEach((wp, i) => {
    const key = i > 0 ? `${from.lat},${from.lon}>${wp.lat},${wp.lon}` : null;
    let pts = key && cache ? cache.get(key) : null;
    if (!pts) {
      pts = despike(leg(g, from, wp));
      if (key && cache) cache.set(key, pts);
    }
    legs.push(pts);
    from = wp;
  });
  let tol = SIMPLIFY_M;
  for (;;) {
    const points = [];
    const waypointIndex = [];
    for (const pts of legs) {
      points.push(...simplify(pts, tol));
      waypointIndex.push(points.length - 1);
    }
    if (points.length <= MAX_POINTS || tol > 500) return { points: points.map(round), waypointIndex };
    tol *= 2;
  }
}
