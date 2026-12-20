import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock, Search, X } from 'lucide-react';
import GuideReader from './wiki/GuideReader';
import { GUIDES, isGuideId } from './wiki/guides';
import './WikiPage.css';
import './wiki/WikiGuides.css';

const DEFAULT_LANGUAGE = 'en';
const UI_COPY = {
  en: {
    wikiKicker: 'Reference',
    wikiTitle: 'Wiki',
    wikiLede: 'Everything you need to fight the campaign: simple guides with drawings, the map icons, and every asset you can spawn with its cost.',
    searchPlaceholder: 'Search a topic: FARP, DMAS, crates, Gepard...',
    searchClear: 'Clear search',
    guidesTitle: 'Guides',
    guidesSubtitle: 'Read them in order if you are new, or jump to the topic you need.',
    startHere: 'Start here',
    readGuide: 'Read',
    minutesShort: 'min',
    quickLinks: 'Quick links',
    quickVehicles: 'Assets & costs',
    quickMap: 'Map icons',
    quickDmas: 'DMAS codes',
    quickLogistics: 'Order crates',
    noResults: 'Nothing found. Try another word.',
  },
  it: {
    wikiKicker: 'Riferimento',
    wikiTitle: 'Wiki',
    wikiLede: 'Tutto quello che serve per combattere la campagna: guide semplici con disegni, le icone della mappa e tutti i mezzi che puoi spawnare con il loro costo.',
    searchPlaceholder: 'Cerca un argomento: FARP, DMAS, casse, Gepard...',
    searchClear: 'Cancella ricerca',
    guidesTitle: 'Guide',
    guidesSubtitle: 'Se sei nuovo leggile in ordine, altrimenti salta all\'argomento che ti serve.',
    startHere: 'Inizia da qui',
    readGuide: 'Leggi',
    minutesShort: 'min',
    quickLinks: 'Accesso rapido',
    quickVehicles: 'Mezzi e costi',
    quickMap: 'Icone mappa',
    quickDmas: 'Codici DMAS',
    quickLogistics: 'Ordinare casse',
    noResults: 'Nessun risultato. Prova con un\'altra parola.',
  },
};

function localizeText(value, language) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value[language] || value.en || value.it || '';
  }
  return String(value || '');
}

/** ?page=<guide id> opens a guide (the map search bar links here). Anything else shows the wiki home. */
function readGuideParam() {
  if (typeof window === 'undefined') return '';
  const page = new URLSearchParams(window.location.search).get('page') || '';
  return isGuideId(page) ? page : '';
}

function writeWikiPageParam(pageId) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (pageId) url.searchParams.set('page', pageId);
  else url.searchParams.delete('page');
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history.pushState({}, '', next);
}

function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export default function WikiPage({ language = DEFAULT_LANGUAGE }) {
  const ui = UI_COPY[language] || UI_COPY.en;
  const [activeGuideId, setActiveGuideId] = useState(readGuideParam);
  const [wikiSearch, setWikiSearch] = useState('');

  const searchQuery = normalizeSearchText(wikiSearch).trim();
  const visibleGuides = useMemo(() => {
    if (!searchQuery) return GUIDES;
    const terms = searchQuery.split(/\s+/).filter(Boolean);
    return GUIDES.filter((guide) => {
      const haystack = normalizeSearchText([
        guide.title.it, guide.title.en, guide.summary.it, guide.summary.en, guide.keywords,
      ].join(' '));
      return terms.every((term) => haystack.includes(term));
    });
  }, [searchQuery]);

  const openGuide = (guideId) => {
    if (!isGuideId(guideId)) return;
    setActiveGuideId(guideId);
    writeWikiPageParam(guideId);
  };

  const closeGuide = () => {
    setActiveGuideId('');
    writeWikiPageParam('');
    const scroller = document.querySelector('.wiki-dash');
    if (scroller) scroller.scrollTo({ top: 0 });
    else window.scrollTo({ top: 0 });
  };

  // Browser back/forward between guides and the wiki home.
  useEffect(() => {
    const onPopState = () => setActiveGuideId(readGuideParam());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (activeGuideId) {
    return (
      <div className="wiki wiki--reader">
        <GuideReader
          guideId={activeGuideId}
          lang={language === 'it' ? 'it' : 'en'}
          onSelectGuide={openGuide}
          onHome={closeGuide}
        />
      </div>
    );
  }

  const featuredGuide = visibleGuides.find((guide) => guide.id === GUIDES[0].id) || null;
  const otherGuides = visibleGuides.filter((guide) => guide !== featuredGuide);
  const quickLinks = [
    { id: 'guide-vehicles', label: ui.quickVehicles },
    { id: 'guide-map', label: ui.quickMap },
    { id: 'guide-dmas', label: ui.quickDmas },
    { id: 'guide-logistics', label: ui.quickLogistics },
  ];
  const guideNumber = (guide) => String(GUIDES.indexOf(guide) + 1).padStart(2, '0');
  const FeaturedIcon = featuredGuide?.icon;

  return (
    <div className="wiki">
      <header className="wk-hero">
        <p className="wiki__kicker">{ui.wikiKicker}</p>
        <h1 className="wk-hero__title">{ui.wikiTitle}</h1>
        <p className="wk-hero__lede">{ui.wikiLede}</p>
        <div className="wk-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            value={wikiSearch}
            onChange={(event) => setWikiSearch(event.target.value)}
            placeholder={ui.searchPlaceholder}
            aria-label={ui.searchPlaceholder}
          />
          {wikiSearch && (
            <button type="button" onClick={() => setWikiSearch('')} aria-label={ui.searchClear} title={ui.searchClear}>
              <X />
            </button>
          )}
        </div>
        <div className="wk-quick">
          <span className="wk-quick__label">{ui.quickLinks}</span>
          {quickLinks.map((link) => (
            <button key={link.id} type="button" className="wk-quick__chip" onClick={() => openGuide(link.id)}>
              {link.label}
              <ArrowRight aria-hidden="true" />
            </button>
          ))}
        </div>
      </header>

      <section className="wiki__section">
        <div className="wiki__section-head">
          <div className="wiki__section-copy">
            <h2 className="wiki__section-title">{ui.guidesTitle}</h2>
            <p className="wiki__section-subtitle">{ui.guidesSubtitle}</p>
          </div>
        </div>

        {featuredGuide && (
          <button type="button" className="wk-feature" onClick={() => openGuide(featuredGuide.id)}>
            <span className="wk-feature__icon" aria-hidden="true"><FeaturedIcon /></span>
            <span className="wk-feature__copy">
              <span className="wk-feature__eyebrow">
                {ui.startHere} · {featuredGuide.minutes} {ui.minutesShort}
              </span>
              <span className="wk-feature__title">{localizeText(featuredGuide.title, language)}</span>
              <span className="wk-feature__summary">{localizeText(featuredGuide.summary, language)}</span>
            </span>
            <span className="wk-feature__cta">
              {ui.readGuide}
              <ArrowRight aria-hidden="true" />
            </span>
          </button>
        )}

        {otherGuides.length > 0 && (
          <div className="wk-cards">
            {otherGuides.map((guide) => {
              const GuideIcon = guide.icon;
              return (
                <button key={guide.id} type="button" className="wk-card" onClick={() => openGuide(guide.id)}>
                  <span className="wk-card__top">
                    <span className="wk-card__icon" aria-hidden="true"><GuideIcon /></span>
                    <span className="wk-card__num">{guideNumber(guide)}</span>
                  </span>
                  <span className="wk-card__title">{localizeText(guide.title, language)}</span>
                  <span className="wk-card__summary">{localizeText(guide.summary, language)}</span>
                  <span className="wk-card__meta">
                    <Clock aria-hidden="true" />
                    {guide.minutes} {ui.minutesShort}
                    <ArrowRight className="wk-card__arrow" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {visibleGuides.length === 0 && <p className="wiki-empty">{ui.noResults}</p>}
      </section>
    </div>
  );
}
