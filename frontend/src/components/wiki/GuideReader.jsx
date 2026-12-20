import { useEffect, useMemo } from 'react';
import { ArrowLeft, ArrowRight, Clock, Home } from 'lucide-react';
import { GUIDES } from './guides';
import { GuideNavContext } from './GuideKit';

function loc(value, lang) {
  if (value && typeof value === 'object') return value[lang] || value.en || value.it || '';
  return String(value || '');
}

function scrollToTop() {
  const scroller = document.querySelector('.wiki-dash');
  if (scroller) scroller.scrollTo({ top: 0, behavior: 'auto' });
  else window.scrollTo({ top: 0 });
}

export default function GuideReader({ guideId, lang = 'it', onSelectGuide, onHome }) {
  const l = (it, en) => (lang === 'it' ? it : en);
  const index = Math.max(0, GUIDES.findIndex((guide) => guide.id === guideId));
  const guide = GUIDES[index];
  const prev = index > 0 ? GUIDES[index - 1] : null;
  const next = index < GUIDES.length - 1 ? GUIDES[index + 1] : null;
  const sections = useMemo(() => guide.sections(l, lang), [guide, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const Icon = guide.icon;

  useEffect(() => { scrollToTop(); }, [guideId]);

  const jumpTo = (sectionId) => {
    document.getElementById(`${guide.id}-${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <GuideNavContext.Provider value={onSelectGuide}>
    <div className="wk-reader">
      <aside className="wk-nav" aria-label={l('Guide', 'Guides')}>
        <button type="button" className="wk-nav__home" onClick={onHome}>
          <Home aria-hidden="true" />
          {l('Tutte le guide', 'All guides')}
        </button>
        <ol className="wk-nav__list">
          {GUIDES.map((entry, entryIndex) => {
            const EntryIcon = entry.icon;
            const active = entry.id === guide.id;
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`wk-nav__item${active ? ' is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectGuide(entry.id)}
                >
                  <span className="wk-nav__num">{String(entryIndex + 1).padStart(2, '0')}</span>
                  <EntryIcon aria-hidden="true" />
                  <span className="wk-nav__label">{loc(entry.title, lang)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </aside>

      <article className="wk-guide">
        <header className="wk-guide__head">
          <div className="wk-guide__badge" aria-hidden="true"><Icon /></div>
          <p className="wk-guide__eyebrow">
            {l(`Guida ${index + 1} di ${GUIDES.length}`, `Guide ${index + 1} of ${GUIDES.length}`)}
            <span className="wk-guide__dot" aria-hidden="true" />
            <Clock aria-hidden="true" />
            {l(`${guide.minutes} min`, `${guide.minutes} min`)}
          </p>
          <h1 className="wk-guide__title">{loc(guide.title, lang)}</h1>
          <p className="wk-guide__summary">{loc(guide.summary, lang)}</p>
          {sections.length > 1 && (
            <nav className="wk-toc" aria-label={l('In questa guida', 'In this guide')}>
              {sections.map((section, sectionIndex) => (
                <button key={section.id} type="button" className="wk-toc__chip" onClick={() => jumpTo(section.id)}>
                  <span>{sectionIndex + 1}</span>
                  {section.title}
                </button>
              ))}
            </nav>
          )}
        </header>

        {sections.map((section) => (
          <section key={section.id} id={`${guide.id}-${section.id}`} className="wk-guide__section">
            <h2>{section.title}</h2>
            <div className="wk-guide__body">{section.body}</div>
          </section>
        ))}

        <footer className="wk-guide__pager">
          {prev ? (
            <button type="button" className="wk-pager" onClick={() => onSelectGuide(prev.id)}>
              <ArrowLeft aria-hidden="true" />
              <span><small>{l('Precedente', 'Previous')}</small>{loc(prev.title, lang)}</span>
            </button>
          ) : <span />}
          {next ? (
            <button type="button" className="wk-pager wk-pager--next" onClick={() => onSelectGuide(next.id)}>
              <span><small>{l('Prossima', 'Next')}</small>{loc(next.title, lang)}</span>
              <ArrowRight aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="wk-pager wk-pager--next" onClick={onHome}>
              <span><small>{l('Fine', 'The end')}</small>{l('Torna a tutte le guide', 'Back to all guides')}</span>
              <Home aria-hidden="true" />
            </button>
          )}
        </footer>
      </article>
    </div>
    </GuideNavContext.Provider>
  );
}
