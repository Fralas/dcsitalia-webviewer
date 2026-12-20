import { useEffect, useState } from 'react';
import { t } from '../../utils/locale';
import './HidcMapAirportBaseLabels.css';

// Builds in progress show from further out than the plain base type.
const BUILD_MIN_ZOOM = 7;
const TYPE_MIN_ZOOM = 9;
// From this zoom the label lists every requirement (HEMTT 1/2, P20 4/4, ...).
const DETAIL_MIN_ZOOM = 10;
const LABEL_GAP_PX = 11;

function getMapSize(map, engine) {
  if (engine === 'leaflet') {
    const size = map.getSize?.();
    return { width: size?.x || 0, height: size?.y || 0 };
  }
  const canvas = map.getCanvas?.();
  return { width: canvas?.clientWidth || 0, height: canvas?.clientHeight || 0 };
}

function projectPoint(map, engine, lat, lon) {
  if (engine === 'leaflet') {
    const point = map.latLngToContainerPoint([lat, lon]);
    return { x: point.x, y: point.y };
  }
  return map.project([lon, lat]);
}

function subscribeMapView(map, engine, onChange) {
  const events = engine === 'leaflet' ? ['move', 'zoom', 'resize'] : ['move', 'zoom', 'resize', 'pitch', 'rotate'];
  events.forEach((name) => map.on(name, onChange));
  return () => events.forEach((name) => map.off(name, onChange));
}

function detailRows(info) {
  if (info.build) return info.build;
  if (info.hub) {
    return [
      { label: 'TRUNKS', count: info.hub.trunks, max: info.hub.trunksRequired },
      { label: 'PP', count: info.hub.production, max: info.hub.productionRequired },
    ];
  }
  return null;
}

function labelFor(info) {
  const percent = info.progress != null ? Math.round(info.progress * 100) : 0;
  if (info.build) return { tone: 'building', text: t('map.airportBase.shortBuilding', { percent }) };
  if (info.hub) return { tone: 'hub-progress', text: t('map.airportBase.shortHub', { percent }) };
  if (info.kind === 'logihub') return { tone: 'logihub', text: `${t('map.airportBase.logihub')}${info.code ? ` ${info.code}` : ''}` };
  if (info.kind === 'advbase') return { tone: 'advbase', text: `ADV BASE${info.code ? ` ${info.code}` : ''}` };
  return null;
}

function buildFrames(map, engine, airports, selectedAirportId) {
  const zoom = map.getZoom();
  if (zoom < BUILD_MIN_ZOOM) return [];
  const { width, height } = getMapSize(map, engine);
  if (!width || !height) return [];
  const showDetail = zoom >= DETAIL_MIN_ZOOM;

  return (airports || []).flatMap((airport) => {
    const info = airport?.baseInfo;
    if (!info) return [];
    const inProgress = Boolean(info.build || info.hub);
    const selected = selectedAirportId && airport.id === selectedAirportId;
    if (!inProgress && zoom < TYPE_MIN_ZOOM && !selected) return [];
    const label = labelFor(info);
    if (!label) return [];

    const lat = Number(airport?.coordinates?.lat);
    const lon = Number(airport?.coordinates?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const point = projectPoint(map, engine, lat, lon);
    if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return [];
    if (point.x < -80 || point.y < -40 || point.x > width + 80 || point.y > height + 40) return [];

    return [{
      id: airport.id,
      x: point.x,
      y: point.y + LABEL_GAP_PX,
      tone: label.tone,
      text: label.text,
      progress: info.progress,
      rows: showDetail || selected ? detailRows(info) : null,
    }];
  });
}

/** Under-marker labels for Advanced Bases, LOGI HUBs and builds in progress (airport.baseInfo). */
export default function HidcMapAirportBaseLabels({ map, airports, selectedAirportId = null, visible = true, engine = 'maplibre' }) {
  const [frames, setFrames] = useState([]);

  useEffect(() => {
    if (!map || !visible) {
      setFrames([]);
      return undefined;
    }
    const sync = () => setFrames(buildFrames(map, engine, airports, selectedAirportId));
    sync();
    return subscribeMapView(map, engine, sync);
  }, [map, engine, airports, selectedAirportId, visible]);

  if (!visible || frames.length === 0) return null;

  return (
    <div className="hidc-airport-base-labels" aria-hidden="true">
      {frames.map((frame) => (
        <div
          key={frame.id}
          className={`hidc-airport-base-labels__label hidc-airport-base-labels__label--${frame.tone}`}
          style={{ left: `${frame.x}px`, top: `${frame.y}px` }}
        >
          <span className="hidc-airport-base-labels__title">{frame.text}</span>
          {frame.progress != null && (frame.tone === 'building' || frame.tone === 'hub-progress') && (
            <span className="hidc-airport-base-labels__bar">
              <span style={{ width: `${Math.round(frame.progress * 100)}%` }} />
            </span>
          )}
          {frame.rows && (
            <span className="hidc-airport-base-labels__rows">
              {frame.rows.map((row) => (
                <span
                  key={row.label}
                  className={row.max > 0 && row.count >= row.max ? 'is-done' : ''}
                >
                  {row.label} {row.count}/{row.max}
                </span>
              ))}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
