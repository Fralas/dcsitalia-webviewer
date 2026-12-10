import { useEffect, useRef, useState } from 'react';
import { ElintPopup } from './HidcMapElintLabels';
import { formatSpottedAge, groundUnitTitle } from './useGroundContactsLayer';
import './HidcMapElintLabels.css';

/**
 * Coordinates of a RED ground unit spotted by DFOW (useGroundContactsLayer onSelect), to copy: same popup as the
 * ELINT SAM sites (DDM / DMS / MGRS). Follows the unit while the map moves; Esc or a click elsewhere closes it.
 */
export default function HidcGroundContactPopup({ map, unit, language = 'it', onClose }) {
  const [frame, setFrame] = useState(null);
  const rootRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!map || !unit) {
      setFrame(null);
      return undefined;
    }
    const sync = () => {
      const { x, y } = map.project([unit.lon, unit.lat]);
      const age = formatSpottedAge(unit.spottedAt, Date.now(), language);
      const label = [groundUnitTitle(unit, language), unit.category, age].filter(Boolean).join(' · ');
      setFrame({ id: unit.id, label, lat: unit.lat, lon: unit.lon, x, y, width: map.getContainer().clientWidth });
    };
    const events = ['move', 'zoom', 'resize'];
    events.forEach((name) => map.on(name, sync));
    sync();
    return () => events.forEach((name) => map.off(name, sync));
  }, [map, unit, language]);

  useEffect(() => {
    if (!unit) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') onCloseRef.current?.();
    };
    // The click that opened the popup is stopped on the map container, so it never gets here.
    const onClick = (event) => {
      if (!rootRef.current?.contains(event.target)) onCloseRef.current?.();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [unit]);

  if (!frame) return null;
  return (
    <div className="hidc-elint-labels" ref={rootRef}>
      <ElintPopup key={frame.id} frame={frame} language={language} onClose={() => onCloseRef.current?.()} />
    </div>
  );
}
