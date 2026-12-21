/**
 * DTC editor UI helpers: texts (it/en), editable fields per map layer, and
 * client-side geometry (threat rings, CAP racetracks) drawn around the engine's GeoJSON.
 */
import { AH64_LINE_TYPES, AH64_POINT_TYPES, F16_THREAT_PRESETS, F18_MEZ_PRESETS } from '@shared/dtc';

export const NM = 1852;
export const FT = 0.3048;

const TEXTS = {
  it: {
    title: 'DTC Editor',
    subtitle: 'Data Transfer Cartridge per F/A-18C, F-16C, AH-64D e F-14B(U) · Syria',
    library: 'Libreria',
    myCartridges: 'I miei DTC',
    sharedWithMe: 'Condivisi dalla squadriglia',
    newCartridge: 'Nuovo DTC',
    importFile: 'Importa .dtc',
    open: 'Apri',
    copy: 'Copia',
    download: 'Scarica',
    delete: 'Elimina',
    share: 'Condividi con',
    notShared: 'Non condiviso',
    noCartridges: 'Nessun DTC salvato.',
    noShared: 'Nessun DTC condiviso con te.',
    loginToSave: 'Accedi con Discord per salvare i DTC nella libreria e condividerli con la squadriglia. Puoi comunque creare, importare, modificare e scaricare un DTC.',
    aircraft: 'Velivolo',
    name: 'Nome',
    create: 'Crea',
    cancel: 'Annulla',
    back: 'Libreria',
    save: 'Salva',
    saveAsNew: 'Salva nella libreria',
    saved: 'Salvato',
    unsaved: 'Modifiche non salvate',
    readOnly: 'Sola lettura (condiviso): salva una copia per modificarlo',
    layers: 'Oggetti mappa',
    data: 'Tutti i parametri',
    collection: 'Gruppo',
    add: 'Aggiungi',
    addHintPoint: 'Clicca sulla mappa per piazzare',
    addHintLine: 'Clicca i punti della linea sulla mappa · Invio o doppio clic per finire · Esc annulla',
    addHintRect: 'Clicca due angoli opposti sulla mappa · Esc annulla',
    finish: 'Fine',
    selected: 'Oggetto selezionato',
    selectHint: 'Seleziona un oggetto sulla mappa o nell\'elenco. Trascina punti e vertici per spostarli.',
    removeItem: 'Elimina oggetto',
    removeVertex: 'Elimina vertice',
    addVertex: 'Aggiungi vertici',
    otherFields: 'Altri campi',
    confirmDelete: 'Eliminare questo DTC dalla libreria?',
    confirmLeave: 'Ci sono modifiche non salvate. Uscire comunque?',
    conflict: 'Il DTC è stato modificato altrove dopo che l\'hai aperto. Ricaricalo o salvalo come nuovo.',
    full: 'limite raggiunto',
    loading: 'Caricamento…',
    outside: 'Posizione fuori dalla mappa Syria',
    search: 'Cerca parametro…',
    uploadFlagNote: '"mirror_*" = "Do not upload tab data" in DCS: false carica la pagina nell\'aereo.',
    updated: 'Aggiornato',
    owner: 'Autore',
    notes: 'Note',
  },
  en: {
    title: 'DTC Editor',
    subtitle: 'Data Transfer Cartridges for the F/A-18C, F-16C, AH-64D and F-14B(U) · Syria',
    library: 'Library',
    myCartridges: 'My cartridges',
    sharedWithMe: 'Shared by my squadron',
    newCartridge: 'New DTC',
    importFile: 'Import .dtc',
    open: 'Open',
    copy: 'Copy',
    download: 'Download',
    delete: 'Delete',
    share: 'Share with',
    notShared: 'Not shared',
    noCartridges: 'No saved cartridges.',
    noShared: 'No cartridges shared with you.',
    loginToSave: 'Sign in with Discord to save cartridges in your library and share them with your squadron. You can still create, import, edit and download a DTC.',
    aircraft: 'Aircraft',
    name: 'Name',
    create: 'Create',
    cancel: 'Cancel',
    back: 'Library',
    save: 'Save',
    saveAsNew: 'Save to library',
    saved: 'Saved',
    unsaved: 'Unsaved changes',
    readOnly: 'Read only (shared): save a copy to edit it',
    layers: 'Map objects',
    data: 'All parameters',
    collection: 'Group',
    add: 'Add',
    addHintPoint: 'Click on the map to place',
    addHintLine: 'Click the line points on the map · Enter or double-click to finish · Esc cancels',
    addHintRect: 'Click two opposite corners on the map · Esc cancels',
    finish: 'Done',
    selected: 'Selected object',
    selectHint: 'Select an object on the map or in the list. Drag points and vertices to move them.',
    removeItem: 'Delete object',
    removeVertex: 'Delete vertex',
    addVertex: 'Add vertices',
    otherFields: 'Other fields',
    confirmDelete: 'Delete this cartridge from the library?',
    confirmLeave: 'There are unsaved changes. Leave anyway?',
    conflict: 'The cartridge was changed elsewhere after you opened it. Reload it or save it as new.',
    full: 'limit reached',
    loading: 'Loading…',
    outside: 'Position outside the Syria map',
    search: 'Search parameter…',
    uploadFlagNote: '"mirror_*" = "Do not upload tab data" in DCS: false loads the page into the jet.',
    updated: 'Updated',
    owner: 'Owner',
    notes: 'Notes',
  },
};

export function texts(language) {
  return TEXTS[language === 'it' ? 'it' : 'en'];
}

/** Colour per layer kind (and a few layers with a meaning of their own). */
export function layerColor(layerId, kind) {
  if (/THREAT|MEZ|TGT/.test(layerId)) return '#ef4444';
  if (layerId === 'NFZ') return '#f97316';
  if (layerId === 'PFZ') return '#eab308';
  if (layerId === 'FLOT' || layerId === 'Lines') return '#38bdf8';
  if (layerId === 'FAOR' || layerId === 'Areas') return '#a78bfa';
  if (kind === 'orbit') return '#22d3ee';
  if (kind === 'polyline' || kind === 'polygon') return '#34d399';
  return '#ffbb00';
}

/** How a new object of this layer is drawn on the map. */
export function drawMode(layer) {
  if (layer.kind === 'polygon') return 'rect';
  if (layer.kind === 'polyline') return 'line';
  return 'point';
}

// ------------------------------------------------------------- fields ---

const opts = (values) => values.map((v) => (typeof v === 'object' ? v : { value: v, label: String(v) }));

/**
 * Editable fields of an object, by aircraft + layer. Each: { key, label: [it, en], type, options?, apply?, unit?, scale? }.
 * type: text | number | select | bool. `scale` converts the stored value for display (e.g. metres -> NM).
 * `apply(value, item)` returns the fields to write when the value changes (presets fill several fields).
 */
export function layerFields(aircraftId, layerId, collectionKey) {
  const note = { key: 'note', label: ['Note', 'Note'], type: 'text' };
  const altM = { key: 'alt', label: ['Elevazione', 'Elevation'], type: 'number', unit: 'm' };
  switch (`${aircraftId}/${layerId}`) {
    case 'f-16c/NAV_PTS':
      return [
        { key: 'type', label: ['Tipo', 'Type'], type: 'select', options: opts(['STPT', 'IP', 'TGT']) },
        altM,
        { key: 'routeAltitude', label: ['Quota rotta', 'Route altitude'], type: 'number' },
        { key: 'speed', label: ['Velocità', 'Speed'], type: 'number' },
        note,
      ];
    case 'f-16c/DEST':
      return [{ key: 'text', label: ['Testo', 'Text'], type: 'text' }, altM, note];
    case 'f-16c/GEO_LINES':
      return [
        { key: 'L1', label: ['Linea L1', 'Line L1'], type: 'bool' },
        { key: 'L2', label: ['Linea L2', 'Line L2'], type: 'bool' },
        { key: 'L3', label: ['Linea L3', 'Line L3'], type: 'bool' },
        { key: 'L4', label: ['Linea L4', 'Line L4'], type: 'bool' },
        altM,
        note,
      ];
    case 'f-16c/THREAT_PTS':
      return [
        {
          key: 'def_num',
          label: ['Minaccia', 'Threat'],
          type: 'select',
          options: F16_THREAT_PRESETS.map((p, i) => ({ value: i + 1, label: p.name })),
          apply: (value) => {
            const p = F16_THREAT_PRESETS[Number(value) - 1];
            return p ? { def_num: Number(value), threatName: p.name, radius: p.detectionRange, alt: p.altitude, text: p.default_text } : {};
          },
        },
        { key: 'text', label: ['Testo', 'Text'], type: 'text', max: 3 },
        { key: 'radius', label: ['Raggio', 'Radius'], type: 'number', unit: 'NM', scale: NM },
        { key: 'alt', label: ['Quota minaccia', 'Threat altitude'], type: 'number', unit: 'm' },
        { key: 'ring', label: ['Anello', 'Ring'], type: 'bool' },
      ];
    case 'fa-18c/NAV_PTS':
      return [
        { key: 'wypt_num', label: ['Numero', 'Number'], type: 'number', readOnly: true },
        altM,
        { key: 'text_note', label: ['Testo', 'Text'], type: 'text' },
        note,
      ];
    case 'fa-18c/GPS_WYPT':
      return [{ key: 'text', label: ['Testo', 'Text'], type: 'text' }, altM, note];
    case 'fa-18c/CAP_PTS':
      return [
        { key: 'course', label: ['Rotta', 'Course'], type: 'number', unit: '°' },
        { key: 'length', label: ['Lunghezza', 'Length'], type: 'number', unit: 'NM', scale: NM },
        { key: 'diameter', label: ['Diametro', 'Diameter'], type: 'number', unit: 'NM', scale: NM },
        { key: 'turn_direction', label: ['Virata', 'Turn'], type: 'select', options: opts(['Left', 'Right']) },
        note,
      ];
    case 'fa-18c/CORRIDORS':
    case 'fa-18c/FAOR':
    case 'fa-18c/FLOT':
      return [note];
    case 'fa-18c/MEZ_THRTS':
      return [
        {
          key: 'threat_type',
          label: ['Minaccia', 'Threat'],
          type: 'select',
          options: [{ value: 'Custom', label: 'Custom' }, ...F18_MEZ_PRESETS.map((p) => ({ value: p.name, label: p.name }))],
          apply: (value) => {
            const p = F18_MEZ_PRESETS.find((x) => x.name === value);
            return p
              ? { threat_type: p.name, text: p.default_text, threat_ring_radius: p.detectionRange / NM, threat_level: p.lvl }
              : { threat_type: 'Custom' };
          },
        },
        { key: 'text', label: ['Testo', 'Text'], type: 'text', max: 3 },
        { key: 'threat_ring_radius', label: ['Raggio', 'Radius'], type: 'number', unit: 'NM' },
        { key: 'threat_level', label: ['Livello', 'Level'], type: 'select', options: opts([1, 2, 3]) },
      ];
    case 'ah-64d/WPTHZ':
    case 'ah-64d/CTRLM':
    case 'ah-64d/TGT':
      return [
        {
          key: 'id',
          label: ['Tipo', 'Type'],
          type: 'select',
          options: (AH64_POINT_TYPES[layerId] || []).map((p) => ({ value: p.id, label: p.text })),
          apply: (value, item) => {
            const id = Number(value);
            // Waypoints with a type above 6 are hazards (W -> H), like the DCS page.
            const letter = layerId === 'WPTHZ' ? (id > 6 ? 'H' : 'W') : String(item.text || '').charAt(0);
            return { id, text: `${letter}${String(item.text || '').slice(1)}` };
          },
        },
        { key: 'text', label: ['Identificativo', 'Ident'], type: 'text', readOnly: true },
        altM,
        note,
      ];
    case 'ah-64d/Lines':
      return [
        {
          key: 'type_num',
          label: ['Tipo', 'Type'],
          type: 'select',
          options: AH64_LINE_TYPES.map((t, i) => ({ value: i + 1, label: t })),
          apply: (value, item) => ({ type_num: Number(value), text: Number(value) === 7 ? String(item.text || '').slice(0, 3) : '' }),
        },
        { key: 'text', label: ['Testo PL', 'PL text'], type: 'text', max: 3 },
        note,
      ];
    case 'ah-64d/Areas':
    case 'ah-64d/PFZ':
    case 'ah-64d/NFZ':
      return [note];
    case 'f-14bu/waypoints':
      return [
        { key: 'name', label: ['Nome', 'Name'], type: 'text', max: 8 },
        { key: 'elev', label: ['Elevazione', 'Elevation'], type: 'number', unit: 'ft' },
        { key: 'spd', label: ['Velocità', 'Speed'], type: 'number' },
        { key: 'tot', label: ['TOT', 'TOT'], type: 'text' },
      ];
    case 'f-14bu/additional_points':
      return [
        { key: 'name', label: ['Nome', 'Name'], type: 'text', max: 8 },
        { key: 'elev', label: ['Elevazione', 'Elevation'], type: 'number', unit: 'ft' },
      ];
    case 'f-14bu/lines':
      return [{ key: 'closed', label: ['Chiusa', 'Closed'], type: 'bool' }];
    default:
      return [note];
  }
}

/** Fields the generic "other fields" list never shows (positions, ids, nested structures). */
export const HIDDEN_FIELDS = new Set(['x', 'y', 'lat', 'lon', 'id', 'num', 'number', 'points', 'vertices', 'caption_pos', 'center_pos']);

// ----------------------------------------------------------- geometry ---

const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/** Point at `distance` metres and `bearing` degrees from [lon, lat] (great circle). */
export function destination([lon, lat], bearing, distance) {
  const d = distance / R;
  const b = rad(bearing);
  const p1 = rad(lat);
  const l1 = rad(lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [deg(l2), deg(p2)];
}

export function circleRing(center, radius, steps = 72) {
  const ring = [];
  for (let i = 0; i <= steps; i += 1) ring.push(destination(center, (i * 360) / steps, radius));
  return ring;
}

/**
 * CAP racetrack: first leg from the point along `course` for `length`, turns of `diameter`
 * on the `turn` side, like the Hornet SA page draws it.
 */
export function racetrack(start, course, length, diameter, turn = 'Left') {
  const side = turn === 'Right' ? 90 : -90;
  const r = Math.max(diameter, 1) / 2;
  const end = destination(start, course, Math.max(length, 1));
  const c1 = destination(end, course + side, r);
  const c0 = destination(start, course + side, r);
  const pts = [start, end];
  const arc = (c, from, sweep) => {
    for (let i = 1; i <= 24; i += 1) pts.push(destination(c, from + (sweep * i) / 24, r));
  };
  // Around the far turn centre: from the side opposite to `side`, sweeping towards the return leg.
  arc(c1, course + side + 180, side > 0 ? 180 : -180);
  pts.push(destination(start, course + side, 2 * r));
  arc(c0, course + side, side > 0 ? 180 : -180);
  return pts;
}

/** Decorations (rings, racetracks) for the engine's point features. */
export function decorations(collection) {
  const features = [];
  collection.features.forEach((f) => {
    const p = f.properties;
    if (p.role !== 'point') return;
    if (p.radiusMeters > 0) {
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: circleRing(f.geometry.coordinates, p.radiusMeters) },
        properties: { ...p, role: 'ring' },
      });
    }
    if (p.kind === 'orbit') {
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: racetrack(f.geometry.coordinates, p.course, p.lengthMeters, p.diameterMeters, p.turn) },
        properties: { ...p, role: 'ring' },
      });
    }
  });
  return { type: 'FeatureCollection', features };
}

export const refKey = (ref) => (ref ? `${ref.layer}|${ref.collection}|${ref.index}` : '');
