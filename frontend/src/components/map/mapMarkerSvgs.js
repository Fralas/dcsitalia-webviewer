/**
 * SVG markup of the tactical-map markers (airports, Advanced Base / LOGI HUB, DBUILD sites, production points,
 * ships, CSAR). Pure functions shared by the map and the wiki guide (map legend), so both draw the same icons.
 */

export const SHIP_KIND_BLUE = 'blue';
export const SHIP_KIND_RED = 'red';
export const SHIP_KIND_CIVILIAN = 'civilian';
export const SHIP_KIND_BOARDED = 'boarded';
export const SHIP_COLOR_BLUE = '#60a5fa';
export const SHIP_COLOR_RED = '#ef4444';
export const SHIP_COLOR_CIVILIAN = '#f4f4f5';
export const SHIP_COLOR_BOARDED = '#22c55e';

export function buildDcsarPersonSvgMarkup(color = '#f8fafc') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
    <g fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="14" cy="5.5" r="2.2" />
      <path d="M14 8.8v7.2" />
      <path d="M9.8 13.5l4.2-2.1 4.2 2.1" />
      <path d="M11.3 26l2.1-7.3" />
      <path d="M16.7 26l-2.1-7.3" />
    </g>
  </svg>`;
}

// Airport markers, one family (coalition fill, dark outline): plain airport = circle, Advanced Base = diamond "A",
// LOGI HUB = hexagon "L" (not "H": reads as heliport);
// a build in progress (Advanced Base construction / LOGI HUB upgrade) adds a progress ring.
export const AIRPORT_BASE_FILL = { blue: '#2563eb', red: '#ef4444', neutral: '#e5e7eb' };
export const AIRPORT_BASE_KINDS = ['airport', 'advbase', 'logihub'];
export const AIRPORT_RING_STEPS = 12;
export const AIRPORT_RING_COLORS = { build: '#f59e0b', hub: '#22d3ee' };

export function buildAirportBaseSvg(kind, coalition) {
  const fill = AIRPORT_BASE_FILL[coalition] || AIRPORT_BASE_FILL.neutral;
  const glyph = coalition === 'neutral' ? '#0b1220' : '#ffffff';
  if (kind === 'airport') {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40"><circle cx="20" cy="20" r="12" fill="${fill}" stroke="#0b1220" stroke-width="2.5"/><circle cx="20" cy="20" r="3.6" fill="${glyph}"/></svg>`;
  }
  const shape = kind === 'logihub'
    ? '<polygon points="20,3 35,11.5 35,28.5 20,37 5,28.5 5,11.5"'
    : '<polygon points="20,2 38,20 20,38 2,20"';
  const letter = kind === 'logihub'
    ? 'M16 13 V27 H25'
    : 'M14.5 26.5 L20 13 L25.5 26.5 M16.6 21.8 H23.4';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">${shape} fill="${fill}" stroke="#0b1220" stroke-width="2.5" stroke-linejoin="round"/><path d="${letter}" stroke="${glyph}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;
}

export function buildAirportRingSvg(step, color) {
  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const arc = (step / AIRPORT_RING_STEPS) * circumference;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56"><circle cx="28" cy="28" r="${radius}" fill="none" stroke="rgba(0,0,0,0.6)" stroke-width="6"/><circle cx="28" cy="28" r="${radius}" fill="none" stroke="${color}" stroke-opacity="0.35" stroke-width="3" stroke-dasharray="3 3"/>${arc > 0 ? `<circle cx="28" cy="28" r="${radius}" fill="none" stroke="${color}" stroke-width="4" stroke-dasharray="${arc.toFixed(2)} ${circumference.toFixed(2)}" transform="rotate(-90 28 28)"/>` : ''}</svg>`;
}

// DBUILD markers, same family as the production points: outline glyph per module type (24-unit grid, dark halo,
// translucent dark fill) and four segments under it for the build state.
// built = BLUE glyph, full BLUE bar; active = BLUE glyph, amber segments for the crates delivered; draft = grey glyph,
// empty bar.
export const DBUILD_TYPES = ['farp', 'ewr', 'nasams', 'rapier', 'l118', 'mortar', 'generic'];
export const DBUILD_STATUSES = ['built', 'active', 'draft'];
export const DBUILD_SEGMENTS = 4;
export const DBUILD_COLORS = { glyph: '#60a5fa', draft: '#94a3b8', progress: '#f59e0b', empty: 'rgba(148,163,184,0.28)' };

// Shapes of each glyph: closed shapes get the dark fill, lines only the stroke.
export const DBUILD_GLYPHS = {
  farp: { shapes: ['<circle cx="12" cy="12" r="9.5"/>'], lines: ['M8.5 7.5v9M15.5 7.5v9M8.5 12h7'] },
  ewr: { // radar dish
    shapes: ['<path d="M3.5 10.5a7.5 7.5 0 0 0 10 10Z"/>'],
    lines: ['M8.5 15.5l3.5-3.5', 'M3.5 21h5', 'M16.5 13.5a6 6 0 0 0-6-6', 'M20.5 13.5a10 10 0 0 0-10-10'],
  },
  nasams: { shapes: ['<path d="M7.5 3l2.5 3.5V17l1.5 3.5h-8L5 17V6.5Z"/>', '<path d="M16.5 3l2.5 3.5V17l1.5 3.5h-8L14 17V6.5Z"/>'], lines: [] },
  rapier: { shapes: ['<path d="M12 2l3 4V16.5l2 4.5h-10l2-4.5V6Z"/>'], lines: [] },
  l118: {
    shapes: ['<path d="M6 13.5L19.8 3.6l1.6 2.2L8.1 16.4Z"/>', '<circle cx="7.5" cy="17" r="3.8"/>'],
    lines: ['M11 18.5l10 2.8'],
  },
  mortar: { shapes: ['<path d="M8.5 18.5L14 3.5l3 1.1-5.5 15Z"/>'], lines: ['M3.5 21h11', 'M15.2 11.5l4.3 9.5'] },
  generic: { shapes: ['<path d="M4 21V10l8-6.5 8 6.5v11Z"/>'], lines: ['M10 21v-5.5h4V21'] },
};

export function dbuildMarkerType(buildType) {
  const type = String(buildType || '').toLowerCase();
  return DBUILD_TYPES.includes(type) ? type : 'generic';
}

export function dbuildMarkerStatus(status) {
  if (status === 'built') return 'built';
  if (status === 'draft') return 'draft';
  return 'active';
}

/** Segments filled for an active build (0..DBUILD_SEGMENTS), from the share of crates delivered. */
export function dbuildMarkerStep(progress) {
  return Math.round(Math.max(0, Math.min(1, Number(progress) || 0)) * DBUILD_SEGMENTS);
}

export function buildDbuildMarkerSvg(type, status, step = 0) {
  const glyph = DBUILD_GLYPHS[type] || DBUILD_GLYPHS.generic;
  const color = status === 'draft' ? DBUILD_COLORS.draft : DBUILD_COLORS.glyph;
  const shapes = glyph.shapes.join('');
  const lines = glyph.lines.map((d) => `<path d="${d}"/>`).join('');
  const halo = `<g fill="none" stroke="#0b1220" stroke-opacity="0.75" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${shapes}${lines}</g>`;
  const body = `<g fill="#0b1220" fill-opacity="0.35" stroke="${color}" stroke-width="2.2" stroke-linejoin="round">${shapes}</g>`
    + `<g fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${lines}</g>`;
  let filled = 0;
  if (status === 'built') filled = DBUILD_SEGMENTS;
  else if (status === 'active') filled = step;
  const segmentFill = status === 'built' ? DBUILD_COLORS.glyph : DBUILD_COLORS.progress;
  const segments = Array.from({ length: DBUILD_SEGMENTS }, (_, index) => (
    `<rect x="${(6.5 + index * 7.5).toFixed(1)}" y="37.5" width="5.5" height="5" rx="2" fill="${index < filled ? segmentFill : DBUILD_COLORS.empty}" stroke="#0b1220" stroke-width="1.3"/>`
  )).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="46" viewBox="0 0 40 46"><g transform="translate(8 3)">${halo}${body}</g>${segments}</svg>`;
}

// Production point marker: muted factory (coalition colour, dark halo), stock pips underneath, amber badge while
// upgrading.
export const PP_MARKER_COLORS = { 'pp-blue': '#60a5fa', 'pp-red': '#f87171', 'pp-white': '#94a3b8' };
// Pips under the factory = stock: one pip per level (each level holds PP_STOCK_PER_LEVEL crates), a pip lights up
// for every full PP_STOCK_PER_LEVEL in stock. Level 1: one pip (empty or full); level 2: one lit at 6, two at 12...
export const PP_STOCK_PER_LEVEL = 6;
export const PP_MARKER_MAX_PIPS = 5;

export function productionPointPips(pp) {
  const level = Math.floor(Number(pp?.level) || 0);
  const pips = Math.max(1, Math.min(PP_MARKER_MAX_PIPS, level));
  const maxStock = Number(pp?.max_stock ?? pp?.maxStock) || 0;
  const perPip = maxStock > 0 ? maxStock / pips : PP_STOCK_PER_LEVEL;
  const stock = Math.max(0, Number(pp?.stock) || 0);
  const filled = Math.min(pips, Math.floor(stock / perPip));
  return { pips, filled, upgrading: pp?.upgrading === true || pp?.upgrading === 1 };
}

export function productionPointMarkerImageId(kind, { pips, filled, upgrading }) {
  return `pp-marker-${PP_MARKER_COLORS[kind] ? kind : 'pp-white'}-${filled}-${pips}${upgrading ? '-u' : ''}`;
}

export const PP_FACTORY_PATH = 'M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z';

export function buildProductionPointMarkerSvg(kind, { pips: count, filled, upgrading }) {
  const color = PP_MARKER_COLORS[kind] || PP_MARKER_COLORS['pp-white'];
  const width = 40;
  const spacing = 10;
  const firstX = width / 2 - ((count - 1) * spacing) / 2;
  const pips = Array.from({ length: count }, (_, index) => {
    const fill = index < filled ? color : 'rgba(148,163,184,0.28)';
    return `<circle cx="${(firstX + index * spacing).toFixed(1)}" cy="40" r="3.9" fill="${fill}" stroke="#0b1220" stroke-width="1.4"/>`;
  }).join('');
  const factory = `<g transform="translate(8 2) scale(1)"><path d="${PP_FACTORY_PATH}" fill="none" stroke="#0b1220" stroke-opacity="0.75" stroke-width="5" stroke-linejoin="round"/><path d="${PP_FACTORY_PATH}" fill="#0b1220" fill-opacity="0.35" stroke="${color}" stroke-width="2.4" stroke-linejoin="round"/></g>`;
  // Upgrade in progress: amber badge with an up chevron on the factory's top-right corner.
  const upgrade = upgrading
    ? '<circle cx="32" cy="7" r="6" fill="#f59e0b" stroke="#0b1220" stroke-width="1.6"/><path d="M29.2 8.6 L32 5.8 L34.8 8.6" fill="none" stroke="#0b1220" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="46" viewBox="0 0 ${width} 46">${factory}${upgrade}${pips}</svg>`;
}

export function getShipKind(kind) {
  const raw = String(kind || '').trim().toLowerCase();
  if (raw === SHIP_KIND_BLUE || raw === 'allied') return SHIP_KIND_BLUE;
  if (raw === SHIP_KIND_RED || raw === 'enemy') return SHIP_KIND_RED;
  if (raw === SHIP_KIND_BOARDED) return SHIP_KIND_BOARDED;
  return SHIP_KIND_CIVILIAN;
}

export function getShipColor(kind) {
  const resolved = getShipKind(kind);
  if (resolved === SHIP_KIND_BOARDED) return SHIP_COLOR_BOARDED;
  if (resolved === SHIP_KIND_BLUE) return SHIP_COLOR_BLUE;
  if (resolved === SHIP_KIND_RED) return SHIP_COLOR_RED;
  return SHIP_COLOR_CIVILIAN;
}

export function buildShipSvgMarkup(kind) {
  const color = getShipColor(kind);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
    <path d="M16 2.8 L24.4 13.4 L22.6 29.2 L9.4 29.2 L7.6 13.4 Z" fill="none" stroke="#0b1220" stroke-width="4.2" stroke-linejoin="round"/>
    <path d="M16 2.8 L24.4 13.4 L22.6 29.2 L9.4 29.2 L7.6 13.4 Z" fill="${color}" stroke="#f8fafc" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M16 9.4 L18.8 15.4 L18.2 22.6 L13.8 22.6 L13.2 15.4 Z" fill="#0b1220" fill-opacity="0.38"/>
    <circle cx="16" cy="13.2" r="1.25" fill="#0b1220"/>
  </svg>`;
}
