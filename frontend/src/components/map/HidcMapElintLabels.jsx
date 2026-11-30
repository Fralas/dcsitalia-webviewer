import { useEffect, useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import * as mgrs from 'mgrs';
import './HidcMapElintLabels.css';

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
  return (contacts || []).flatMap((contact) => {
    const { x, y } = project(map, engine, contact.lat, contact.lon);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return [];
    if (x < -MARGIN_PX || y < -MARGIN_PX || x > width + MARGIN_PX || y > height + MARGIN_PX) return [];
    return [{ ...contact, x, y, width }];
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

function ElintPopup({ frame, language, onClose }) {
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

/** Small red labels of the SAM sites located by ELINT (both map engines). Click: coordinates to copy. */
export default function HidcMapElintLabels({ map, contacts, engine = 'maplibre', language = 'it' }) {
  const [frames, setFrames] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const rootRef = useRef(null);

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
      {frames.map((frame) => (
        <button
          key={frame.id}
          type="button"
          className={`hidc-elint-labels__item${frame.id === selectedId ? ' hidc-elint-labels__item--selected' : ''}`}
          style={{ left: `${frame.x}px`, top: `${frame.y}px` }}
          onClick={() => setSelectedId((current) => (current === frame.id ? null : frame.id))}
        >
          {frame.label}
        </button>
      ))}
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
