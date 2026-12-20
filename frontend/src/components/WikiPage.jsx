import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronRight, Search, X } from 'lucide-react';
import GuideReader from './wiki/GuideReader';
import { GUIDE_CATEGORIES, GUIDES, isGuideId } from './wiki/guides';
import heroImg from '../assets/img/wiki/syria-map.webp';
import startImg from '../assets/img/wiki/topic-start.webp';
import economyImg from '../assets/img/wiki/topic-economy.webp';
import opsImg from '../assets/img/wiki/topic-ops.webp';
import referenceImg from '../assets/img/wiki/topic-reference.webp';
import './WikiPage.css';
import './wiki/WikiGuides.css';

const DEFAULT_LANGUAGE = 'en';
const UI_COPY = {
  en: {
    kicker: 'DCS Italia Wiki',
    title: 'What do you need to know?',
    searchPlaceholder: 'Search a guide or a topic: FARP, DMAS, crates, Gepard...',
    searchClear: 'Clear search',
    popular: 'Popular:',
    noResults: 'Nothing found. Try a simpler word.',
    inGuide: (title) => `in ${title}`,
    guideTag: 'Guide',
    topicsTitle: 'Browse by topic',
    guidesCount: (n) => `${n} ${n === 1 ? 'guide' : 'guides'}`,
    questionsTitle: 'Most searched',
  },
  it: {
    kicker: 'Wiki DCS Italia',
    title: 'Cosa ti serve sapere?',
    searchPlaceholder: 'Cerca una guida o un argomento: FARP, DMAS, casse, Gepard...',
    searchClear: 'Cancella ricerca',
    popular: 'Più cercati:',
    noResults: 'Nessun risultato. Prova con una parola più semplice.',
    inGuide: (title) => `in ${title}`,
    guideTag: 'Guida',
    topicsTitle: 'Sfoglia per argomento',
    guidesCount: (n) => `${n} ${n === 1 ? 'guida' : 'guide'}`,
    questionsTitle: 'Le più cercate',
  },
};

/* Words players search the most: one click fills the search bar. */
const POPULAR_TERMS = ['DMAS', 'FARP', 'casse', 'Gepard', 'CSAR'];

/* A view of the site for each topic tile: the campaign globe, a LOGI HUB airbase, the front, the asset catalogue. */
const TOPIC_IMAGES = {
  start: startImg,
  economy: economyImg,
  ops: opsImg,
  reference: referenceImg,
};

/* The answers people look for most, each one a section of a guide. */
const QUESTIONS = [
  { guide: 'guide-dmas', section: 'cosa', it: 'Come chiedo rinforzi?', en: 'How do I call in reinforcements?' },
  { guide: 'guide-map', section: 'zone', it: 'Cosa vogliono dire le icone della mappa?', en: 'What do the map icons mean?' },
  { guide: 'guide-vehicles', section: 'catalogo', it: 'Quanto costa un mezzo?', en: 'How much does a vehicle cost?' },
  { guide: 'guide-logistics', section: 'ordini', it: 'Come ordino delle casse?', en: 'How do I order crates?' },
  { guide: 'guide-dbuild', section: 'comandi', it: 'Quali sono i comandi DBUILD?', en: 'What are the DBUILD commands?' },
  { guide: 'guide-dscore', section: 'prezzi', it: 'Come si spendono i punti fazione?', en: 'How are faction points spent?' },
];

const MAX_RESULTS = 8;

function normalizeSearchText(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function localizeText(value, language) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value[language] || value.en || value.it || '';
  }
  return String(value || '');
}

/** ?page=<guide id>&section=<section id> opens a guide (the map search bar links here). Anything else shows the wiki home. */
function readGuideParams() {
  if (typeof window === 'undefined') return { id: '', section: '' };
  const params = new URLSearchParams(window.location.search);
  const page = params.get('page') || '';
  return isGuideId(page) ? { id: page, section: params.get('section') || '' } : { id: '', section: '' };
}

function writeGuideParams(pageId, section = '') {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (pageId) url.searchParams.set('page', pageId);
  else url.searchParams.delete('page');
  if (pageId && section) url.searchParams.set('section', section);
  else url.searchParams.delete('section');
  const next = `${url.pathname}${url.search}${url.hash}`;
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history.pushState({}, '', next);
}

export default function WikiPage({ language = DEFAULT_LANGUAGE }) {
  const lang = language === 'it' ? 'it' : 'en';
  const ui = UI_COPY[lang];
  const [active, setActive] = useState(readGuideParams);

  const openGuide = (guideId, section = '') => {
    if (!isGuideId(guideId)) return;
    setActive({ id: guideId, section });
    writeGuideParams(guideId, section);
  };

  const closeGuide = () => {
    setActive({ id: '', section: '' });
    writeGuideParams('');
    const scroller = document.querySelector('.wiki-dash');
    if (scroller) scroller.scrollTo({ top: 0 });
    else window.scrollTo({ top: 0 });
  };

  // Browser back/forward between guides and the wiki home.
  useEffect(() => {
    const onPopState = () => setActive(readGuideParams());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (active.id) {
    return (
      <div className="wiki wiki--reader">
        <GuideReader
          guideId={active.id}
          section={active.section}
          lang={lang}
          onSelectGuide={(guideId) => openGuide(guideId)}
          onHome={closeGuide}
        />
      </div>
    );
  }

  return <WikiHome lang={lang} ui={ui} onOpen={openGuide} />;
}

function WikiHome({ lang, ui, onOpen }) {
  const [query, setQuery] = useState('');
  const guideById = Object.fromEntries(GUIDES.map((guide) => [guide.id, guide]));

  // Everything the search can find: whole guides and the single sections inside them.
  const searchIndex = useMemo(() => {
    const l = (it, en) => (lang === 'it' ? it : en);
    return GUIDES.flatMap((guide) => {
      const guideTitle = localizeText(guide.title, lang);
      const sections = guide.sections(l, lang);
      return [
        {
          key: guide.id,
          guide,
          title: guideTitle,
          detail: localizeText(guide.summary, lang),
          haystack: normalizeSearchText([guide.title.it, guide.title.en, guide.summary.it, guide.summary.en, guide.keywords].join(' ')),
        },
        ...sections.map((section) => ({
          key: `${guide.id}-${section.id}`,
          guide,
          section: section.id,
          title: section.title,
          detail: ui.inGuide(guideTitle),
          haystack: normalizeSearchText(`${section.title} ${guideTitle}`),
        })),
      ];
    });
  }, [lang, ui]);

  const terms = normalizeSearchText(query).trim().split(/\s+/).filter(Boolean);
  const results = terms.length
    ? searchIndex.filter((entry) => terms.every((term) => entry.haystack.includes(term))).slice(0, MAX_RESULTS)
    : null;

  return (
    <div className="wiki wk-home">
      <header className="wk-hero">
        <img className="wk-hero__art" src={heroImg} alt="" aria-hidden="true" />
        <div className="wk-hero__inner">
          <p className="wk-hero__kicker">{ui.kicker}</p>
          <h1 className="wk-hero__title">{ui.title}</h1>

          <div className="wk-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={ui.searchPlaceholder}
              aria-label={ui.searchPlaceholder}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label={ui.searchClear} title={ui.searchClear}>
                <X />
              </button>
            )}
          </div>

          {results ? (
            <div className="wk-results" aria-live="polite">
              {results.length === 0 && <p className="wk-results__empty">{ui.noResults}</p>}
              {results.length > 0 && (
                <ul>
                  {results.map((entry) => {
                    const GuideIcon = entry.guide.icon;
                    return (
                      <li key={entry.key}>
                        <button type="button" onClick={() => onOpen(entry.guide.id, entry.section || '')}>
                          <GuideIcon className="wk-results__icon" aria-hidden="true" />
                          <span className="wk-results__copy">
                            <span className="wk-results__title">{entry.title}</span>
                            <span className="wk-results__detail">{entry.detail}</span>
                          </span>
                          {!entry.section && <span className="wk-results__tag">{ui.guideTag}</span>}
                          <ChevronRight className="wk-results__arrow" aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <p className="wk-popular">
              <span>{ui.popular}</span>
              {POPULAR_TERMS.map((term) => (
                <button key={term} type="button" onClick={() => setQuery(term)}>{term}</button>
              ))}
            </p>
          )}
        </div>
      </header>

      <section className="wk-section" aria-labelledby="wk-topics-title">
        <h2 id="wk-topics-title" className="wk-section__title">{ui.topicsTitle}</h2>
        <div className="wk-topics">
          {GUIDE_CATEGORIES.map((category) => (
            <button key={category.id} type="button" className="wk-topic" onClick={() => onOpen(category.guides[0].id)}>
              <span className="wk-topic__cover">
                <img src={TOPIC_IMAGES[category.id]} alt="" aria-hidden="true" />
              </span>
              <span className="wk-topic__body">
                <span className="wk-topic__name">{localizeText(category.title, lang)}</span>
                <span className="wk-topic__summary">{localizeText(category.summary, lang)}</span>
                <span className="wk-topic__foot">
                  {ui.guidesCount(category.guides.length)}
                  <ArrowRight aria-hidden="true" />
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="wk-section" aria-labelledby="wk-questions-title">
        <h2 id="wk-questions-title" className="wk-section__title">{ui.questionsTitle}</h2>
        <ul className="wk-questions">
          {QUESTIONS.filter((question) => guideById[question.guide]).map((question) => (
            <li key={`${question.guide}-${question.section}`}>
              <button type="button" onClick={() => onOpen(question.guide, question.section)}>
                <span className="wk-questions__q">{question[lang]}</span>
                <span className="wk-questions__guide">{localizeText(guideById[question.guide].title, lang)}</span>
                <ArrowRight aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
