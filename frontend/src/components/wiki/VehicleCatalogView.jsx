import { useMemo, useState } from 'react';
import { Lock, MousePointerClick, Search } from 'lucide-react';
import { buildDbuildMarkerSvg } from '../map/mapMarkerSvgs';
import { MapIcon, NatoSymbol } from './GuideKit';
import { VEHICLE_GROUPS, VEHICLES } from './vehicleCatalog';

function loc(value, lang) {
  if (value && typeof value === 'object') return value[lang] || value.en || value.it || '';
  return String(value || '');
}

function Placeholder({ vehicle }) {
  const svg = vehicle.glyph && vehicle.glyph !== 'asw' ? buildDbuildMarkerSvg(vehicle.glyph, 'built') : null;
  return (
    <div className="vc-card__placeholder" aria-hidden="true">
      {svg ? <MapIcon svg={svg} size={88} /> : <span>{vehicle.name}</span>}
    </div>
  );
}

/**
 * Asset cards. `only` limits the catalogue to some groups (e.g. ['dbuild'] in the DBUILD guide), `exclude` hides
 * groups that live in another guide. With a single group the search bar and filters are left out.
 */
export default function VehicleCatalogView({ lang = 'it', only = null, exclude = null }) {
  const [groupId, setGroupId] = useState('all');
  const [query, setQuery] = useState('');
  const l = (it, en) => (lang === 'it' ? it : en);
  const allowedGroups = useMemo(
    () => VEHICLE_GROUPS.filter((group) => (!only || only.includes(group.id)) && !(exclude || []).includes(group.id)),
    [only, exclude],
  );
  const showToolbar = allowedGroups.length > 1;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const allowed = new Set(allowedGroups.map((group) => group.id));
    return VEHICLES.filter((vehicle) => {
      if (!allowed.has(vehicle.group)) return false;
      if (groupId !== 'all' && vehicle.group !== groupId) return false;
      if (!q) return true;
      const blob = `${vehicle.name} ${vehicle.subtitle || ''} ${loc(vehicle.text, lang)}`.toLowerCase();
      return blob.includes(q);
    });
  }, [groupId, query, lang, allowedGroups]);

  const groups = allowedGroups.filter((group) => visible.some((vehicle) => vehicle.group === group.id));

  return (
    <div className="vc">
      {showToolbar && (
      <div className="vc__toolbar">
        <label className="vc__search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={l('Cerca un mezzo (es. MBT, drone, cassa)…', 'Search an asset (e.g. MBT, drone, crate)…')}
          />
        </label>
        <nav className="vc__filters" aria-label={l('Categorie', 'Categories')}>
          <button type="button" className={`vc__filter${groupId === 'all' ? ' is-active' : ''}`} onClick={() => setGroupId('all')}>
            {l('Tutti', 'All')}
          </button>
          {allowedGroups.map((group) => (
            <button
              key={group.id}
              type="button"
              className={`vc__filter${groupId === group.id ? ' is-active' : ''}`}
              onClick={() => setGroupId(group.id)}
            >
              {loc(group.label, lang)}
            </button>
          ))}
        </nav>
      </div>
      )}

      {groups.length === 0 && <p className="vc__empty">{l('Nessun mezzo trovato.', 'No asset found.')}</p>}

      {groups.map((group) => (
        <section key={group.id} className="vc__group">
          {showToolbar && (
            <header className="vc__group-head">
              <h3>{loc(group.label, lang)}</h3>
              <p>{loc(group.blurb, lang)}</p>
            </header>
          )}
          <div className="vc__grid">
            {visible.filter((vehicle) => vehicle.group === group.id).map((vehicle) => (
              <article key={vehicle.id} className="vc-card">
                <div className="vc-card__media">
                  {vehicle.image
                    ? <img src={vehicle.image} alt={vehicle.name} loading="lazy" className={/\.jpe?g(\?|$)/i.test(vehicle.image) ? 'is-photo' : undefined} />
                    : <Placeholder vehicle={vehicle} />}
                  <span className={`vc-card__cost${vehicle.cost == null ? ' is-variable' : ''}`}>
                    {vehicle.cost == null ? l('costo in menu', 'cost in menu') : (vehicle.cost === 0 ? l('gratis', 'free') : `${vehicle.cost} pt`)}
                  </span>
                  {vehicle.level != null && (
                    <span className="vc-card__level" title={l('Livello pilota richiesto', 'Required pilot level')}>
                      <Lock aria-hidden="true" />LV {vehicle.level}
                    </span>
                  )}
                </div>
                <div className="vc-card__body">
                  <div className="vc-card__title-row">
                    <div>
                      <h4>{vehicle.name}</h4>
                      {vehicle.subtitle && <span className="vc-card__subtitle">{vehicle.subtitle}</span>}
                    </div>
                    {vehicle.nato && (
                      <span className="vc-card__nato" title={l('Simbolo sulla mappa', 'Map symbol')}>
                        <NatoSymbol fn={vehicle.nato} size={20} label={l('Simbolo sulla mappa', 'Map symbol')} />
                      </span>
                    )}
                  </div>
                  <p className="vc-card__text">{loc(vehicle.text, lang)}</p>
                  <p className="vc-card__stats">{loc(vehicle.stats, lang)}</p>
                  {vehicle.costNote && <p className="vc-card__stats">{loc(vehicle.costNote, lang)}</p>}
                  <p className="vc-card__where">
                    <MousePointerClick aria-hidden="true" />
                    {loc(vehicle.where, lang)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

    </div>
  );
}
