import { useMemo, useState } from 'react';
import { House, Search, X } from 'lucide-react';
import { GUIDE_CATEGORIES } from './guides';

function loc(value, lang) {
  if (value && typeof value === 'object') return value[lang] || value.en || value.it || '';
  return String(value || '');
}

function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * The wiki sidebar, the same on the wiki home and in every guide: a home link, a search that filters the
 * list (titles, summaries, keywords and section titles) and the guides grouped by category.
 * `activeId` is the open guide; empty means the home.
 */
export default function GuideSidebar({ activeId = '', lang = 'it', onSelectGuide, onHome }) {
  const l = (it, en) => (lang === 'it' ? it : en);
  const [query, setQuery] = useState('');

  const haystacks = useMemo(() => Object.fromEntries(
    GUIDE_CATEGORIES.flatMap((category) => category.guides).map((guide) => [guide.id, normalize([
      guide.title.it, guide.title.en, guide.summary.it, guide.summary.en, guide.keywords,
      ...guide.sections(l, lang).map((section) => section.title),
    ].join(' '))]),
  ), [lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const matches = (guide) => terms.every((term) => haystacks[guide.id].includes(term));
  const groups = GUIDE_CATEGORIES
    .map((category) => ({ ...category, shown: terms.length ? category.guides.filter(matches) : category.guides }))
    .filter((category) => category.shown.length > 0);

  return (
    <aside className="wk-nav" aria-label={l('Guide', 'Guides')}>
      <div className="wk-nav__search">
        <Search aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={l('Cerca nella wiki', 'Search the wiki')}
          aria-label={l('Cerca nella wiki', 'Search the wiki')}
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label={l('Cancella ricerca', 'Clear search')}>
            <X />
          </button>
        )}
      </div>

      <button
        type="button"
        className={`wk-nav__item wk-nav__item--home${activeId ? '' : ' is-active'}`}
        aria-current={activeId ? undefined : 'page'}
        onClick={onHome}
      >
        <House aria-hidden="true" />
        <span className="wk-nav__label">{l('Panoramica', 'Overview')}</span>
      </button>

      <div className="wk-nav__groups">
        {groups.map((category) => (
          <div key={category.id} className="wk-nav__group">
            <p className="wk-nav__group-title">{loc(category.title, lang)}</p>
            <ul className="wk-nav__list">
              {category.shown.map((entry) => {
                const EntryIcon = entry.icon;
                const active = entry.id === activeId;
                return (
                  <li key={entry.id}>
                    <button
                      type="button"
                      className={`wk-nav__item${active ? ' is-active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => { setQuery(''); onSelectGuide(entry.id); }}
                    >
                      <EntryIcon aria-hidden="true" />
                      <span className="wk-nav__label">{loc(entry.title, lang)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 && (
          <p className="wk-nav__empty">{l('Nessun risultato.', 'No results.')}</p>
        )}
      </div>
    </aside>
  );
}
