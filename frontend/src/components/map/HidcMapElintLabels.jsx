import { useEffect, useState } from 'react';
import './HidcMapElintLabels.css';

const MARGIN_PX = 40;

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
    return [{ id: contact.id, label: contact.label, x, y }];
  });
}

/** Small red labels of the SAM sites located by ELINT (both map engines). */
export default function HidcMapElintLabels({ map, contacts, engine = 'maplibre' }) {
  const [frames, setFrames] = useState([]);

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

  if (frames.length === 0) return null;

  return (
    <div className="hidc-elint-labels" aria-hidden="true">
      {frames.map((frame) => (
        <span
          key={frame.id}
          className="hidc-elint-labels__item"
          style={{ left: `${frame.x}px`, top: `${frame.y}px` }}
        >
          {frame.label}
        </span>
      ))}
    </div>
  );
}
