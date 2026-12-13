import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Crosshair, Factory, MapPin, Plane, Search, Target, X } from 'lucide-react';
import * as api from '../../services/api';
import { t } from '../../utils/locale';
import { getCoords } from '../../utils/mapGeo';
import { isHiddenWeapon, weaponCategory, weaponDisplayName, weaponSearchNames } from '../../utils/weaponNames';
import { missionTitle } from './HidcMissionRows';
import './MapSearchBar.css';

/**
 * Search bar above the map layer filters: missions, munitions (airport stock), wiki guides, airports, zones and
 * production points. Picking a result selects it on the map (or opens the guide in the wiki).
 */

const MAX_PER_GROUP = 5;
const MAX_STOCK_AIRPORTS = 8;
const MIN_QUERY = 2;

/** "AIM-120C" and "aim 120" both become "aim120c" / "aim120": compare without spaces, dashes, underscores. */
function compact(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
}

function words(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Score of a text for the query: 3 = starts with it, 2 = contains it, 1 = every query word found, 0 = no match.
 * Text compared without punctuation, so "agm65" finds "AGM_65H".
 */
function matchScore(text, query) {
  const q = compact(query);
  if (!q) return 0;
  const c = compact(text);
  if (!c) return 0;
  if (c.startsWith(q)) return 3;
  if (c.includes(q)) return 2;
  const qWords = words(query);
  return qWords.length > 1 && qWords.every((word) => c.includes(word)) ? 1 : 0;
}

function bestScore(texts, query) {
  return texts.reduce((best, text) => Math.max(best, matchScore(text, query)), 0);
}

function localize(value, language) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value[language] || value.it || value.en || '';
}

function airportName(airport) {
  return airport?.displayName || airport?.name || String(airport?.id || '');
}

/** zone_125 -> "Zona 125" */
function zoneLabel(zone) {
  const id = String(zone?.id || zone?.name || '');
  const number = id.match(/\d+/)?.[0];
  return number ? t('map.rightPanel.ops.zone', { number: String(Number(number)) }) : id;
}

function formatQty(quantity) {
  return Number(quantity) >= 10000 ? '∞' : String(Number(quantity) || 0);
}

/** Lines of text of a wiki page content, without markdown marks, for a short match preview. */
function wikiSnippet(content, query) {
  const text = String(content || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // links / images: keep the text only
    .replace(/[#*_>`~]+/g, '')
    .replace(/[|\s]+/g, ' ');
  const q = String(query || '').trim().toLowerCase();
  const at = text.toLowerCase().indexOf(q);
  if (at < 0) return '';
  const start = Math.max(0, at - 30);
  return `${start > 0 ? '…' : ''}${text.slice(start, at + q.length + 50).trim()}…`;
}

export default function MapSearchBar({
  language = 'it',
  airports = [],
  zones = [],
  productionPoints = [],
  missions = [],
  onSelectAirport,
  onSelectZone,
  onSelectProductionPoint,
  onFocusPoint,
  onOpenWiki,
  onSelectMission,
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [wikiPages, setWikiPages] = useState(null);
  const [expandedWeapon, setExpandedWeapon] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  // Wiki pages: loaded once, the first time the bar is used.
  useEffect(() => {
    if (!open || wikiPages) return undefined;
    let cancelled = false;
    api.getWikiPages()
      .then((response) => { if (!cancelled) setWikiPages(Array.isArray(response?.pages) ? response.pages : []); })
      .catch(() => { if (!cancelled) setWikiPages([]); });
    return () => { cancelled = true; };
  }, [open, wikiPages]);

  // Click outside closes the results.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // Munitions: weapon -> airports holding it, from the airport stock already loaded for the map.
  // Grouped by display name: DCS ids of the same weapon (AIM_9 / AIM-9M) make one row, stock summed per base.
  const weaponIndex = useMemo(() => {
    const byName = new Map();
    airports.forEach((airport) => {
      (airport?.data?.weapons || []).forEach((entry) => {
        const quantity = Number(entry?.quantity) || 0;
        if (!entry?.item || quantity <= 0 || isHiddenWeapon(entry.item)) return;
        const name = weaponDisplayName(entry.item);
        const row = byName.get(name) || { item: name, name, category: weaponCategory(entry.item), searchNames: new Set(), stock: new Map() };
        weaponSearchNames(entry.item).forEach((alias) => row.searchNames.add(alias));
        row.stock.set(airport.id, { airport, quantity: (row.stock.get(airport.id)?.quantity || 0) + quantity });
        byName.set(name, row);
      });
    });
    return [...byName.values()].map(({ stock, searchNames, ...row }) => ({
      ...row,
      searchNames: [...searchNames],
      airports: [...stock.values()].sort((a, b) => b.quantity - a.quantity),
    }));
  }, [airports]);

  const groups = useMemo(() => {
    const q = query.trim();
    if (q.length < MIN_QUERY) return [];
    const ranked = (rows) => rows
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, undefined, { numeric: true }))
      .slice(0, MAX_PER_GROUP);

    const missionRows = ranked(missions.map((mission) => {
      const label = missionTitle(mission);
      return {
        key: `mission:${mission.id}`,
        kind: 'mission',
        label,
        meta: `+${mission.xp} XP`,
        mission,
        score: bestScore([label, mission.type, mission.zoneId, mission.target, t(`map.rightPanel.ops.missions.desc.${mission.type}`)], q),
      };
    }));

    const weaponRows = ranked(weaponIndex.map((row) => ({
      key: `weapon:${row.item}`,
      kind: 'weapon',
      label: row.name,
      meta: t(row.airports.length === 1 ? 'map.search.weaponBase' : 'map.search.weaponBases', { count: row.airports.length }),
      weapon: row,
      score: bestScore([row.name, `${row.category} ${row.name}`, ...row.searchNames], q),
    })));

    const wikiRows = ranked((wikiPages || []).map((page) => {
      const title = localize(page.title, language) || page.id;
      const summary = localize(page.summary, language);
      const content = localize(page.content, language);
      const headScore = bestScore([title, summary], q);
      const bodyScore = headScore > 0 ? 0 : (String(content).toLowerCase().includes(q.toLowerCase()) ? 1 : 0);
      return {
        key: `wiki:${page.id}`,
        kind: 'wiki',
        label: title,
        meta: headScore > 0 ? summary : wikiSnippet(content, q),
        pageId: page.id,
        score: headScore ? headScore + 1 : bodyScore,
      };
    }));

    const airportRows = ranked(airports.map((airport) => ({
      key: `airport:${airport.id}`,
      kind: 'airport',
      label: airportName(airport),
      meta: [airport.icao, airport.herculesBase ? 'LOGI HUB' : null].filter(Boolean).join(' · '),
      airport,
      score: bestScore([airportName(airport), airport.name, airport.icao, airport.id], q),
    })));

    const zoneRows = ranked(zones.map((zone) => ({
      key: `zone:${zone.id}`,
      kind: 'zone',
      label: zoneLabel(zone),
      meta: [zone.status, ...(zone.tasks || [])].filter(Boolean).join(' · '),
      zone,
      score: bestScore([zoneLabel(zone), zone.id, zone.name, `zona ${String(zone.id || '').match(/\d+/)?.[0] || ''}`], q),
    })));

    const ppRows = ranked(productionPoints.map((pp) => {
      const id = String(pp.id || pp.zone_name || '');
      const number = id.match(/\d+/)?.[0];
      const label = number ? `PP ${number}` : id;
      return {
        key: `pp:${id}`,
        kind: 'pp',
        label,
        meta: [pp.owner, pp.built === false ? t('map.search.ppNotBuilt') : null].filter(Boolean).join(' · '),
        pp,
        score: bestScore([label, id, `production point ${number || ''}`], q),
      };
    }));

    return [
      { key: 'missions', title: t('map.search.groups.missions'), icon: Target, rows: missionRows },
      { key: 'weapons', title: t('map.search.groups.weapons'), icon: Crosshair, rows: weaponRows },
      { key: 'wiki', title: t('map.search.groups.wiki'), icon: BookOpen, rows: wikiRows },
      { key: 'airports', title: t('map.search.groups.airports'), icon: Plane, rows: airportRows },
      { key: 'zones', title: t('map.search.groups.zones'), icon: MapPin, rows: zoneRows },
      { key: 'pp', title: t('map.search.groups.pp'), icon: Factory, rows: ppRows },
    ].filter((group) => group.rows.length > 0);
  }, [query, missions, weaponIndex, wikiPages, airports, zones, productionPoints, language]);

  const flatRows = useMemo(() => groups.flatMap((group) => group.rows), [groups]);

  useEffect(() => { setActiveIndex(0); setExpandedWeapon(''); }, [query]);

  const close = () => {
    setOpen(false);
    inputRef.current?.blur();
  };

  const focusOn = (key, entry) => {
    const coords = getCoords(entry);
    if (coords) onFocusPoint?.({ key, ...coords });
  };

  const pick = (row) => {
    if (!row) return;
    switch (row.kind) {
      case 'weapon':
        setExpandedWeapon((current) => (current === row.weapon.item ? '' : row.weapon.item));
        return;
      case 'wiki':
        onOpenWiki?.(row.pageId);
        break;
      case 'airport':
        onSelectAirport?.(row.airport.id);
        break;
      case 'zone':
        onSelectZone?.(row.zone.id);
        break;
      case 'pp':
        onSelectProductionPoint?.(row.pp.id);
        focusOn(`pp:${row.pp.id}`, row.pp);
        break;
      case 'mission': {
        const { mission } = row;
        // Also open that mission in the operations panel ("Missione" tab).
        onSelectMission?.(mission.id);
        if (mission.lat != null && mission.lon != null) focusOn(`point:${mission.zoneId}`, mission);
        else if (mission.type === 'ADVBASE' || mission.type === 'HUB') {
          const airport = airports.find((entry) => [entry.name, entry.displayName, entry.id]
            .some((alias) => compact(alias) === compact(mission.zoneId)));
          if (airport) onSelectAirport?.(airport.id);
        } else if (mission.type !== 'CAP') onSelectZone?.(mission.zoneId);
        break;
      }
      default:
        return;
    }
    close();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      if (query) setQuery('');
      else close();
      return;
    }
    if (!flatRows.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % flatRows.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + flatRows.length) % flatRows.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      pick(flatRows[activeIndex]);
    }
  };

  const showResults = open && query.trim().length >= MIN_QUERY;
  let rowIndex = -1;

  return (
    <div className={`map-search${showResults ? ' is-open' : ''}`} ref={rootRef}>
      <label className="map-search__field">
        <Search className="map-search__icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          className="map-search__input"
          value={query}
          placeholder={t('map.search.placeholder')}
          aria-label={t('map.search.placeholder')}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
        {query && (
          <button
            type="button"
            className="map-search__clear"
            aria-label={t('map.search.clear')}
            onClick={() => { setQuery(''); inputRef.current?.focus(); }}
          >
            <X aria-hidden="true" />
          </button>
        )}
      </label>

      {showResults && (
        <div className="map-search__results" role="listbox">
          {groups.length === 0 && (
            <p className="map-search__empty">{t('map.search.empty', { query: query.trim() })}</p>
          )}
          {groups.map(({ key, title, icon: Icon, rows }) => (
            <section key={key} className="map-search__group">
              <h4 className="map-search__group-title">
                <Icon aria-hidden="true" />
                {title}
              </h4>
              {rows.map((row) => {
                rowIndex += 1;
                const index = rowIndex;
                const expanded = row.kind === 'weapon' && expandedWeapon === row.weapon.item;
                return (
                  <div key={row.key}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={index === activeIndex}
                      className={`map-search__row${index === activeIndex ? ' is-active' : ''}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => pick(row)}
                    >
                      <span className="map-search__row-label">{row.label}</span>
                      {row.meta && <span className="map-search__row-meta">{row.meta}</span>}
                      {row.kind === 'weapon' && (
                        <ChevronDown className={`map-search__chevron${expanded ? ' is-open' : ''}`} aria-hidden="true" />
                      )}
                    </button>
                    {expanded && (
                      <div className="map-search__stock">
                        {row.weapon.airports.slice(0, MAX_STOCK_AIRPORTS).map(({ airport, quantity }) => (
                          <button
                            type="button"
                            key={airport.id}
                            className="map-search__stock-row"
                            onClick={() => { onSelectAirport?.(airport.id); close(); }}
                          >
                            <span>{airportName(airport)}</span>
                            <span className="map-search__stock-qty">{formatQty(quantity)}</span>
                          </button>
                        ))}
                        {row.weapon.airports.length > MAX_STOCK_AIRPORTS && (
                          <p className="map-search__stock-more">
                            {t('map.search.moreBases', { count: row.weapon.airports.length - MAX_STOCK_AIRPORTS })}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
