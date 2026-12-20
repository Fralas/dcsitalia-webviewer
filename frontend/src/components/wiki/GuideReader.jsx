import { useEffect, useMemo } from 'react';
import { ArrowLeft, ArrowRight, Clock, Home } from 'lucide-react';
import { GUIDES } from './guides';
import GuideSidebar from './GuideSidebar';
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

/** `section` (a section id) scrolls to that part of the guide once it is open. */
export default function GuideReader({ guideId, section = '', lang = 'it', onSelectGuide, onHome }) {
  const l = (it, en) => (lang === 'it' ? it : en);
  const index = Math.max(0, GUIDES.findIndex((guide) => guide.id === guideId));
  const guide = GUIDES[index];
  const prev = index > 0 ? GUIDES[index - 1] : null;
  const next = index < GUIDES.length - 1 ? GUIDES[index + 1] : null;
  const sections = useMemo(() => guide.sections(l, lang), [guide, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const Icon = guide.icon;

  useEffect(() => {
    const target = section && document.getElementById(`${guideId}-${section}`);
    if (target) target.scrollIntoView({ block: 'start' });
    else scrollToTop();
  }, [guideId, section]);

  const jumpTo = (sectionId) => {
    document.getElementById(`${guide.id}-${sectionId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <GuideNavContext.Provider value={onSelectGuide}>
    <div className="wk-reader">
      <GuideSidebar activeId={guide.id} lang={lang} onSelectGuide={onSelectGuide} onHome={onHome} />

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
