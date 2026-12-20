/**
 * Building blocks of the wiki guides: map icons drawn by the same code as the map, NATO symbols, step flows,
 * callouts, fact tiles, legends and F10 command chips. Every text comes in already localized.
 */
import { createContext, useContext, useMemo } from 'react';
import ms from 'milsymbol';
import { AlertTriangle, ArrowRight, BookOpen, Info, Lightbulb } from 'lucide-react';
import {
  AIRPORT_RING_COLORS,
  AIRPORT_RING_STEPS,
  buildAirportBaseSvg,
  buildAirportRingSvg,
} from '../map/mapMarkerSvgs';

/** One of the map's own SVG markers (from map/mapMarkerSvgs.js), shown as an image. */
export function MapIcon({ svg, size = 32, label = '', className = '' }) {
  const src = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, [svg]);
  return (
    <img
      className={`gk-mapicon ${className}`}
      src={src}
      height={size}
      alt={label}
      title={label || undefined}
      draggable={false}
    />
  );
}

/** Airport / Advanced Base / LOGI HUB marker, with the build progress ring as on the map. */
export function BaseIcon({ kind = 'airport', side = 'blue', ring = null, progress = 0.6, size = 34, label = '' }) {
  const ringSize = Math.round(size * 1.4);
  const step = Math.round(Math.max(0, Math.min(1, progress)) * AIRPORT_RING_STEPS);
  return (
    <span className="gk-baseicon" style={{ width: ringSize, height: ringSize }} title={label || undefined}>
      {ring && (
        <MapIcon svg={buildAirportRingSvg(step, AIRPORT_RING_COLORS[ring])} size={ringSize} className="gk-baseicon__ring" />
      )}
      <MapIcon svg={buildAirportBaseSvg(kind, side)} size={size} label={label} className="gk-baseicon__base" />
    </span>
  );
}

const natoCache = new Map();

/** NATO map symbol (same SIDC family as the map): side "blue" = friendly rectangle, "red" = hostile diamond. */
export function NatoSymbol({ fn = 'U-----', side = 'blue', size = 30, label = '' }) {
  const svg = useMemo(() => {
    const key = `${fn}|${side}|${size}`;
    if (!natoCache.has(key)) {
      const symbol = new ms.Symbol(`S${side === 'red' ? 'H' : 'F'}GP${fn}-----`, {
        size,
        strokeWidth: Math.max(3, 130 / size),
        outlineWidth: 1,
        outlineColor: 'rgba(11,18,32,0.9)',
      });
      natoCache.set(key, symbol.asSVG());
    }
    return natoCache.get(key);
  }, [fn, side, size]);
  return <MapIcon svg={svg} size={size * 1.4} label={label} className="gk-mapicon--nato" />;
}

/** Numbered steps with arrows between them (vertical on narrow screens). */
export function Flow({ steps, compact = false }) {
  return (
    <ol className={`gk-flow${compact ? ' gk-flow--compact' : ''}`}>
      {steps.map((step, index) => (
        <li key={step.key || index} className="gk-flow__step">
          <div className="gk-flow__card">
            <span className="gk-flow__num">{index + 1}</span>
            {step.icon && <div className="gk-flow__icon">{step.icon}</div>}
            <strong className="gk-flow__title">{step.title}</strong>
            {step.text && <p className="gk-flow__text">{step.text}</p>}
          </div>
          {index < steps.length - 1 && (
            <span className="gk-flow__arrow" aria-hidden="true"><ArrowRight /></span>
          )}
        </li>
      ))}
    </ol>
  );
}

const CALLOUT_ICONS = { tip: Lightbulb, info: Info, warn: AlertTriangle };

export function Callout({ kind = 'tip', title, children }) {
  const Icon = CALLOUT_ICONS[kind] || Info;
  return (
    <aside className={`gk-callout gk-callout--${kind}`}>
      <Icon className="gk-callout__icon" aria-hidden="true" />
      <div>
        {title && <strong className="gk-callout__title">{title}</strong>}
        <div className="gk-callout__body">{children}</div>
      </div>
    </aside>
  );
}

/** Big-number tiles: [{ value, label, tone }]. */
export function Facts({ items }) {
  return (
    <div className="gk-facts">
      {items.map((item) => (
        <div key={item.label} className={`gk-fact${item.tone ? ` gk-fact--${item.tone}` : ''}`}>
          <span className="gk-fact__value">{item.value}</span>
          <span className="gk-fact__label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Icon legend: [{ icon, name, text }]. `list` lays it out as one aligned row per entry (icon, name, text). */
export function Legend({ rows, columns = 2, list = false }) {
  return (
    <ul className={list ? 'gk-legend gk-legend--list' : `gk-legend gk-legend--cols-${columns}`}>
      {rows.map((row) => (
        <li key={row.key || row.name} className="gk-legend__row">
          <span className="gk-legend__icon">{row.icon}</span>
          <span className="gk-legend__copy">
            <strong>{row.name}</strong>
            {row.text && <span>{row.text}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** F10 marker / chat command, in monospace. */
export function Cmd({ children }) {
  return <code className="gk-cmd">{children}</code>;
}

/** Framed illustration with a caption. `compact` shrinks the frame to a small illustration (a row of icons). */
export function Figure({ children, caption, wide = false, compact = false }) {
  return (
    <figure className={`gk-figure${wide ? ' gk-figure--wide' : ''}${compact ? ' gk-figure--compact' : ''}`}>
      <div className="gk-figure__art">{children}</div>
      {caption && <figcaption className="gk-figure__caption">{caption}</figcaption>}
    </figure>
  );
}

/** Two or three side-by-side cards: [{ title, tone, icon, children }]. */
export function Cards({ items }) {
  return (
    <div className={`gk-cards gk-cards--${items.length}`}>
      {items.map((item) => (
        <article key={item.title} className={`gk-card${item.tone ? ` gk-card--${item.tone}` : ''}`}>
          <header className="gk-card__head">
            {item.icon && <span className="gk-card__icon">{item.icon}</span>}
            <strong>{item.title}</strong>
          </header>
          <div className="gk-card__body">{item.children}</div>
        </article>
      ))}
    </div>
  );
}

/** Short Q&A list. */
export function Faq({ items }) {
  return (
    <div className="gk-faq">
      {items.map((item) => (
        <details key={item.q} className="gk-faq__item">
          <summary>{item.q}</summary>
          <div className="gk-faq__answer">{item.a}</div>
        </details>
      ))}
    </div>
  );
}

/** Opens another guide; provided by the guide reader. */
export const GuideNavContext = createContext(null);

/** Inline link to another guide, e.g. <GuideLink to="guide-dbuild">DBUILD</GuideLink>. */
export function GuideLink({ to, children }) {
  const openGuide = useContext(GuideNavContext);
  return (
    <button type="button" className="gk-link" onClick={() => openGuide?.(to)}>
      <BookOpen aria-hidden="true" />
      {children}
    </button>
  );
}
