import { t } from '../../utils/locale';
import './AirportBuildStatus.css';

function BuildRow({ label, count, max }) {
  const safeMax = Math.max(0, Number(max) || 0);
  const safeCount = Math.max(0, Number(count) || 0);
  const done = safeMax > 0 && safeCount >= safeMax;
  const share = safeMax > 0 ? Math.min(1, safeCount / safeMax) : 0;
  return (
    <li className={`airport-build__row${done ? ' is-done' : ''}`}>
      <span className="airport-build__label">{label}</span>
      <span className="airport-build__bar" aria-hidden="true">
        <span className="airport-build__fill" style={{ width: `${Math.round(share * 100)}%` }} />
      </span>
      <span className="airport-build__count">{safeCount}/{safeMax}</span>
    </li>
  );
}

/** Advanced Base construction / LOGI HUB upgrade progress of an airport (getAirportBaseInfo). */
export default function AirportBuildStatus({ baseInfo }) {
  if (!baseInfo) return null;
  const { build, hub, progress } = baseInfo;
  if (!build && !hub) return null;

  const rows = build
    ? build
    : [
      { label: t('map.airportBase.trunks'), count: hub.trunks, max: hub.trunksRequired },
      { label: t('map.airportBase.production'), count: hub.production, max: hub.productionRequired },
    ];
  const percent = progress != null ? Math.round(progress * 100) : null;

  return (
    <section className={`airport-build${hub ? ' airport-build--hub' : ''}`}>
      <header className="airport-build__head">
        <span>{t(build ? 'map.airportBase.buildTitle' : 'map.airportBase.hubTitle')}</span>
        {percent != null && <strong>{percent}%</strong>}
      </header>
      <ul className="airport-build__rows">
        {rows.map((row) => <BuildRow key={row.label} {...row} />)}
      </ul>
      <p className="airport-build__note">{t('map.airportBase.updateNote')}</p>
    </section>
  );
}
