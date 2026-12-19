import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import * as mgrs from 'mgrs';
import { circle as leafletCircle, layerGroup as leafletLayerGroup } from 'leaflet';
import { elintSamSvg, natoSizeAt } from '../../config/natoSymbols';
import { mezRadiusNm, mezRing } from './elintMez';
import './GciTracks.css';
import './HidcMapElintLabels.css';

const MEZ_SRC = 'hidc-elint-mez-src';
const MEZ_FILL_LAYER = 'hidc-elint-mez-fill';
const MEZ_LINE_LAYER = 'hidc-elint-mez-line';
const MEZ_COLOR = '#f87171';

// Zoomed out: hostile ground air-defence track (MIL-STD-2525 style), red diamond frame with the air-defence dome.
// Zoomed in (natoSizeAt, like the ground units): NATO symbol of the SAM system (config/natoSymbols.js).
const SAM_SYMBOL = (
  <svg className="hidc-elint-track__symbol" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2 L22 12 L12 22 L2 12 Z" fill="rgba(248,113,113,0.18)" stroke="#0b1220" strokeWidth="4" strokeLinejoin="round" />
    <path d="M12 2 L22 12 L12 22 L2 12 Z" fill="none" stroke={MEZ_COLOR} strokeWidth="2" strokeLinejoin="round" />
    <path d="M7.5 15 A4.5 4.5 0 0 1 16.5 15 Z" fill={MEZ_COLOR} />
  </svg>
);

function mezFeatures(contacts) {
  return {
    type: 'FeatureCollection',
    features: (contacts || []).flatMap((contact) => {
      const nm = mezRadiusNm(contact.label);
      if (!nm) return [];
      return [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [mezRing(contact.lon, contact.lat, nm)] },
        properties: { id: contact.id },
      }];
    }),
  };
}

/**
 * MEZ rings on the map itself (on the ground, under the aircraft tracks): MapLibre fill + dashed line layers,
 * Leaflet dashed circles. Added after the map `load` (touching sources earlier delays FrontlineMap's own setup).
 */
function useMezRings(map, engine, contacts) {
  useEffect(() => {
    if (!map) return undefined;

    if (engine === 'leaflet') {
      const group = leafletLayerGroup();
      (contacts || []).forEach((contact) => {
        const nm = mezRadiusNm(contact.label);
        if (!nm) return;
        leafletCircle([contact.lat, contact.lon], {
          radius: nm * 1852,
          color: MEZ_COLOR,
          weight: 1.5,
          opacity: 0.9,
          dashArray: '6 4',
          fillColor: MEZ_COLOR,
          fillOpacity: 0.07,
          interactive: false,
        }).addTo(group);
      });
      group.addTo(map);
      return () => group.remove();
    }

    let disposed = false;
    const apply = () => {
      if (disposed) return;
      const data = mezFeatures(contacts);
      const source = map.getSource(MEZ_SRC);
      if (source) {
        source.setData(data);
        return;
      }
      if (!data.features.length) return;
      map.addSource(MEZ_SRC, { type: 'geojson', data });
      map.addLayer({
        id: MEZ_FILL_LAYER,
        type: 'fill',
        source: MEZ_SRC,
        paint: { 'fill-color': MEZ_COLOR, 'fill-opacity': 0.07 },
      });
      map.addLayer({
        id: MEZ_LINE_LAYER,
        type: 'line',
        source: MEZ_SRC,
        paint: {
          'line-color': MEZ_COLOR,
          'line-width': 1.5,
          'line-opacity': 0.9,
          'line-dasharray': [4, 3],
        },
      });
    };
    // FrontlineMap keeps adding layers (zone fills...) after `load`: keep the rings above them, like the GCI layers.
    // The aircraft tracks are on their own overlay canvas, so they stay above the rings. The order check stops the
    // styledata -> moveLayer loop.
    const MEZ_LAYERS = [MEZ_FILL_LAYER, MEZ_LINE_LAYER];
    // Only the spawn / retrieve radius (FrontlineMap, "above all other map layers") stays above the rings.
    const TOP_LAYER = 'spawn-radius-fill-layer';
    const bringToTop = () => {
      if (disposed || MEZ_LAYERS.some((id) => !map.getLayer(id))) return;
      const before = map.getLayer(TOP_LAYER) ? TOP_LAYER : undefined;
      const order = map.style?._order;
      if (Array.isArray(order)) {
        const end = before ? order.indexOf(before) : order.length;
        if (MEZ_LAYERS.every((id, i) => order[end - MEZ_LAYERS.length + i] === id)) return;
      }
      MEZ_LAYERS.forEach((id) => map.moveLayer(id, before));
    };
    // `load` may already be over when this mounts: also try on every style change until FrontlineMap's own
    // layers exist (zones-hit-layer), then keep the rings in place.
    const onStyle = () => {
      if (disposed) return;
      if (!map.getSource(MEZ_SRC) && (map.loaded() || map.getLayer('zones-hit-layer'))) apply();
      bringToTop();
    };
    // New contacts (or the SAM filter off -> none): update the rings that already exist, MEZ included.
    if (map.getSource(MEZ_SRC)) apply();
    onStyle();
    map.on('load', onStyle);
    map.on('styledata', onStyle);
    return () => {
      disposed = true;
      map.off('load', onStyle);
      map.off('styledata', onStyle);
    };
  }, [map, engine, contacts]);

  // Layers go away with the map instance only (contacts change -> setData).
  useEffect(() => () => {
    if (!map || engine === 'leaflet') return;
    try {
      [MEZ_LINE_LAYER, MEZ_FILL_LAYER].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
      if (map.getSource(MEZ_SRC)) map.removeSource(MEZ_SRC);
    } catch {
      // map already removed
    }
  }, [map, engine]);
}

const MARGIN_PX = 40;
const COPIED_MS = 1500;
// Popup size used to keep it inside the map (see .hidc-elint-popup width).
const POPUP_HALF_WIDTH_PX = 145;
const POPUP_HEIGHT_PX = 160;

function project(map, engine, lat, lon) {
  return engine === 'leaflet' ? map.latLngToContainerPoint([lat, lon]) : map.project([lon, lat]);
}

function buildFrames(map, engine, contacts) {
  const el = map.getContainer();
  const width = el.clientWidth;
  const height = el.clientHeight;
  const natoSize = natoSizeAt(map.getZoom());
  return (contacts || []).flatMap((contact) => {
    const { x, y } = project(map, engine, contact.lat, contact.lon);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
    if (x < -MARGIN_PX || y < -MARGIN_PX || x > width + MARGIN_PX || y > height + MARGIN_PX) return [];
    return [{ ...contact, x, y, width, natoSize }];
  });
}

function pad(value, length) {
  return String(value).padStart(length, '0');
}

// Integer units avoid results like 60.000' after rounding.
function formatDdm(value, positive, negative, degDigits) {
  const total = Math.round(Math.abs(value) * 60000);
  const minutes = (total % 60000) / 1000;
  return `${value >= 0 ? positive : negative} ${pad(Math.floor(total / 60000), degDigits)}°${pad(minutes.toFixed(3), 6)}'`;
}

function formatDms(value, positive, negative, degDigits) {
  const total = Math.round(Math.abs(value) * 360000);
  const seconds = (total % 6000) / 100;
  return `${value >= 0 ? positive : negative} ${pad(Math.floor(total / 360000), degDigits)}°${pad(Math.floor(total / 6000) % 60, 2)}'${pad(seconds.toFixed(2), 5)}"`;
}

function formatMgrs(lat, lon) {
  try {
    return mgrs.forward([lon, lat], 5).replace(/^(\d{1,2}[A-Z])([A-Z]{2})(\d{5})(\d{5})$/, '$1 $2 $3 $4');
  } catch {
    return '';
  }
}

function coordinateRows({ lat, lon }) {
  return [
    { key: 'DDM', value: `${formatDdm(lat, 'N', 'S', 2)} ${formatDdm(lon, 'E', 'W', 3)}` },
    { key: 'DMS', value: `${formatDms(lat, 'N', 'S', 2)} ${formatDms(lon, 'E', 'W', 3)}` },
    { key: 'MGRS', value: formatMgrs(lat, lon) },
  ].filter((row) => row.value);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // navigator.clipboard needs HTTPS: fall back for plain http / LAN access.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

// Also used by the DFOW ground units popup (HidcGroundContactPopup.jsx).
export function ElintPopup({ frame, language, onClose }) {
  const [copied, setCopied] = useState(null);
  const timerRef = useRef(null);
  const it = language === 'it';

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const handleCopy = async (row) => {
    if (!(await copyText(row.value))) return;
    setCopied(row.key);
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(null), COPIED_MS);
  };

  const below = frame.y < POPUP_HEIGHT_PX;
  const left = Math.max(POPUP_HALF_WIDTH_PX, Math.min(frame.x, frame.width - POPUP_HALF_WIDTH_PX));

  return (
    <div
      className={`hidc-elint-popup${below ? ' hidc-elint-popup--below' : ''}`}
      style={{ left: `${left}px`, top: `${frame.y}px` }}
      role="dialog"
      aria-label={frame.label}
    >
      <div className="hidc-elint-popup__head">
        <strong>{frame.label}</strong>
        <button type="button" onClick={onClose} aria-label={it ? 'Chiudi' : 'Close'}>
          <X size={12} />
        </button>
      </div>
      {coordinateRows(frame).map((row) => (
        <button
          key={row.key}
          type="button"
          className="hidc-elint-popup__row"
          onClick={() => handleCopy(row)}
          title={it ? 'Copia' : 'Copy'}
        >
          <span className="hidc-elint-popup__format">{row.key}</span>
          <span className="hidc-elint-popup__value">
            {copied === row.key ? (it ? 'Copiato!' : 'Copied!') : row.value}
          </span>
          {copied === row.key ? <Check size={12} /> : <Copy size={12} />}
        </button>
      ))}
    </div>
  );
}

/**
 * SAM sites located by ELINT as a GCI would see them (both map engines): hostile ground air-defence track,
 * data block with the system, MEZ ring on the map. Click on the track: coordinates to copy.
 */
export default function HidcMapElintLabels({ map, contacts, engine = 'maplibre', language = 'it' }) {
  const [frames, setFrames] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const rootRef = useRef(null);
  useMezRings(map, engine, contacts);

  useEffect(() => {
    if (!map || !contacts?.length) {
      setFrames([]);
      return undefined;
    }
    const sync = () => setFrames(buildFrames(map, engine, contacts));
    const events = ['move', 'zoom', 'resize'];
    events.forEach((name) => map.on(name, sync));
    sync();
    return () => events.forEach((name) => map.off(name, sync));
  }, [map, engine, contacts]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setSelectedId(null);
    };
    // Plain click only: dragging the map keeps the popup open.
    const onClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [selectedId]);

  if (frames.length === 0) return null;
  const selected = frames.find((frame) => frame.id === selectedId);

  return (
    <div className="hidc-elint-labels" ref={rootRef}>
      {frames.map((frame) => {
        const nato = frame.natoSize > 0 ? elintSamSvg(frame.label, frame.natoSize) : null;
        return (
          <button
            key={frame.id}
            type="button"
            className={`hidc-elint-track${frame.id === selectedId ? ' hidc-elint-track--selected' : ''}`}
            style={{
              left: `${frame.x}px`,
              top: `${frame.y}px`,
              ...(nato ? { width: `${Math.ceil(nato.w)}px`, height: `${Math.ceil(nato.h)}px` } : null),
            }}
            onClick={() => setSelectedId((current) => (current === frame.id ? null : frame.id))}
            aria-label={frame.label}
          >
            {nato ? (
              // Generated by milsymbol from a fixed code table (no contact data in it).
              // eslint-disable-next-line react/no-danger
              <span className="hidc-elint-track__symbol" aria-hidden="true" dangerouslySetInnerHTML={{ __html: nato.svg }} />
            ) : SAM_SYMBOL}
            <span
              className="gci-label is-red hidc-elint-track__data"
              style={nato ? { transform: `translate(${Math.ceil(nato.w / 2) + 4}px, -8px)` } : undefined}
            >
              {frame.label}
            </span>
          </button>
        );
      })}
      {selected && (
        <ElintPopup
          key={selected.id}
          frame={selected}
          language={language}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
