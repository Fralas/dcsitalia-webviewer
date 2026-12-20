/**
 * Illustrations of the wiki guides: simple drawings that explain one idea each. Labels come in localized
 * through `l(it, en)`.
 */
import { ChevronRight, MapPin } from 'lucide-react';
import { buildAirportBaseSvg, buildDcsarPersonSvgMarkup, buildProductionPointMarkerSvg } from '../map/mapMarkerSvgs';
import heliImg from '../../assets/img/aircrafts/uh1h.png';

const C = {
  blue: '#60a5fa',
  blueDeep: '#2563eb',
  red: '#f87171',
  amber: '#f59e0b',
  orange: '#f97316',
  green: '#22c55e',
  neutral: '#e2e8f0',
  yellow: '#facc15',
  text: '#d4d4d4',
  dim: '#8a8a8a',
  line: '#3c3c3c',
  ink: '#0b1220',
};

function svgData(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/* ------------------------------------------------------------------ Frontline */

const FRONT_ZONES = [
  { id: 'b1', x: 70, y: 80, tone: 'blue', n: 12 },
  { id: 'b2', x: 70, y: 220, tone: 'blue', n: 14 },
  { id: 'b3', x: 190, y: 150, tone: 'blue', n: 15 },
  { id: 'a1', x: 320, y: 78, tone: 'attack', n: 21 },
  { id: 'n1', x: 320, y: 222, tone: 'neutral', n: 22 },
  { id: 'g1', x: 450, y: 150, tone: 'accepted', n: 23 },
  { id: 'r1', x: 570, y: 80, tone: 'red', n: 30 },
  { id: 'r2', x: 570, y: 220, tone: 'red', n: 31 },
];
const FRONT_LINKS = [
  ['b1', 'b3', 'blue'], ['b2', 'b3', 'blue'], ['b1', 'b2', 'blue'],
  ['b3', 'a1', 'contact'], ['b3', 'n1', 'contact'],
  ['a1', 'g1', 'red'], ['n1', 'g1', 'red'], ['g1', 'r1', 'red'], ['g1', 'r2', 'red'], ['r1', 'r2', 'red'],
];
const TONE_COLOR = { blue: C.blue, red: C.red, attack: C.orange, neutral: C.neutral, accepted: C.green };

export function FrontlineDiagram({ l }) {
  const byId = Object.fromEntries(FRONT_ZONES.map((zone) => [zone.id, zone]));
  return (
    <svg className="gd-svg" viewBox="0 0 640 300" role="img" aria-label={l('Schema del fronte', 'Frontline diagram')}>
      <rect x="0" y="0" width="255" height="300" fill="rgba(96,165,250,0.06)" />
      <rect x="505" y="0" width="135" height="300" fill="rgba(248,113,113,0.06)" />
      <text x="14" y="22" className="gd-label" fill={C.blue}>{l('RETROVIE BLUE', 'BLUE REAR')}</text>
      <text x="626" y="22" className="gd-label" fill={C.red} textAnchor="end">{l('RETROVIE RED', 'RED REAR')}</text>
      {FRONT_LINKS.map(([a, b, kind]) => {
        const za = byId[a];
        const zb = byId[b];
        let stroke = kind === 'blue' ? C.blue : C.red;
        if (kind === 'contact') stroke = C.yellow;
        return (
          <line
            key={`${a}-${b}`}
            x1={za.x}
            y1={za.y}
            x2={zb.x}
            y2={zb.y}
            stroke={stroke}
            strokeOpacity={kind === 'contact' ? 1 : 0.55}
            strokeWidth={kind === 'contact' ? 4 : 2.5}
            strokeDasharray={kind === 'contact' ? '0' : '6 5'}
          />
        );
      })}
      {FRONT_ZONES.map((zone) => {
        const color = TONE_COLOR[zone.tone];
        return (
          <g key={zone.id}>
            <circle cx={zone.x} cy={zone.y} r="30" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2.5" />
            <circle cx={zone.x} cy={zone.y} r="16.5" fill={color} fillOpacity="0.35" />
            <text x={zone.x} y={zone.y + 5} textAnchor="middle" className="gd-zone-num">{zone.n}</text>
          </g>
        );
      })}
      <g>
        <path d="M222 268 H 300" stroke={C.yellow} strokeWidth="3" markerEnd="url(#gd-arrow-yellow)" />
        <text x="310" y="273" className="gd-small" fill={C.yellow}>{l('il fronte avanza lungo le linee gialle', 'the front moves along the yellow lines')}</text>
      </g>
      <defs>
        <marker id="gd-arrow-yellow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 Z" fill={C.yellow} />
        </marker>
      </defs>
    </svg>
  );
}

export const ZONE_LEGEND_TONES = [
  { tone: 'blue', it: ['BLUE', 'Zona nostra.'], en: ['BLUE', 'Our zone.'] },
  { tone: 'red', it: ['RED', 'Zona nemica: ha dei task (CAS, SEAD, DEAD).'], en: ['RED', 'Enemy zone: it has tasks (CAS, SEAD, DEAD).'] },
  { tone: 'neutral', it: ['NEUTRALE', 'Libera: portaci truppe e casse per prenderla.'], en: ['NEUTRAL', 'Empty: bring troops and crates to take it.'] },
  { tone: 'attack', it: ['SOTTO ATTACCO', 'Si combatte adesso: corri a dare una mano.'], en: ['UNDER ATTACK', 'Fighting right now: go and help.'] },
  { tone: 'accepted', it: ['MISSIONE ACCETTATA', 'Un pilota ci sta già lavorando.'], en: ['MISSION ACCEPTED', 'A pilot is already on it.'] },
];

export function ZoneSwatch({ tone }) {
  const color = TONE_COLOR[tone] || C.neutral;
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
      <circle cx="16" cy="16" r="13" fill={color} fillOpacity="0.16" stroke={color} strokeWidth="2.2" />
      <circle cx="16" cy="16" r="7" fill={color} fillOpacity="0.4" />
    </svg>
  );
}

export function ContactLineSwatch() {
  return (
    <svg viewBox="0 0 40 16" width="38" height="16" aria-hidden="true">
      <line x1="2" y1="8" x2="38" y2="8" stroke={C.yellow} strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

/* ------------------------------------------------------------------ Production point anatomy */

export function ProductionPointAnatomy({ l }) {
  const marker = buildProductionPointMarkerSvg('pp-blue', { pips: 3, filled: 2, upgrading: true });
  return (
    <svg className="gd-svg" viewBox="0 0 640 260" role="img" aria-label={l('Come leggere il simbolo di un production point', 'How to read a production point marker')}>
      <image href={svgData(marker)} x="250" y="40" width="140" height="161" />
      {/* colour */}
      <path d="M262 96 H 150" stroke={C.dim} strokeWidth="1.4" />
      <circle cx="262" cy="96" r="3.5" fill={C.blue} />
      <text x="20" y="80" className="gd-title" fill={C.blue}>{l('Colore', 'Colour')}</text>
      <text x="20" y="100" className="gd-small">{l('blu = nostro e costruito', 'blue = ours and built')}</text>
      <text x="20" y="118" className="gd-small">{l('rosso = nemico', 'red = enemy')}</text>
      <text x="20" y="136" className="gd-small">{l('grigio = da costruire', 'grey = to be built')}</text>
      {/* upgrade badge */}
      <path d="M362 66 H 470" stroke={C.dim} strokeWidth="1.4" />
      <circle cx="362" cy="66" r="3.5" fill={C.amber} />
      <text x="480" y="52" className="gd-title" fill={C.amber}>{l('Badge arancione', 'Amber badge')}</text>
      <text x="480" y="72" className="gd-small">{l('upgrade in corso', 'upgrade running')}</text>
      {/* pips */}
      <path d="M320 182 V 222 H 470" stroke={C.dim} strokeWidth="1.4" fill="none" />
      <circle cx="320" cy="182" r="3.5" fill={C.blue} />
      <text x="480" y="208" className="gd-title" fill={C.text}>{l('Pallini = scorte', 'Dots = stock')}</text>
      <text x="480" y="228" className="gd-small">{l('uno per livello, acceso', 'one per level, lit when')}</text>
      <text x="480" y="246" className="gd-small">{l('quando quel tratto è pieno', 'that share is full')}</text>
    </svg>
  );
}

/* ------------------------------------------------------------------ Points economy */

export function PointsFlow({ l, earn, spend }) {
  return (
    <div className="gd-points">
      <div className="gd-points__col gd-points__col--in">
        <span className="gd-points__head">{l('ENTRANO', 'COMING IN')}</span>
        {earn.map((item) => (
          <div key={item.title} className="gd-points__item">
            <span className="gd-points__icon">{item.icon}</span>
            <span><strong>{item.title}</strong><small>{item.text}</small></span>
          </div>
        ))}
      </div>
      <div className="gd-points__bank" aria-hidden="false">
        <svg viewBox="0 0 120 120" width="110" height="110" aria-hidden="true">
          <rect x="22" y="38" width="76" height="58" rx="6" fill="#1e3a5f" stroke="#60a5fa" strokeWidth="2" />
          <rect x="46" y="30" width="28" height="8" rx="2" fill="#60a5fa" />
          <text x="60" y="72" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff">PT</text>
        </svg>
        <strong>{l('Punti fazione BLUE', 'BLUE faction points')}</strong>
        <small>{l('Un salvadanaio unico per tutta la squadra', 'One shared wallet for the whole team')}</small>
      </div>
      <div className="gd-points__col gd-points__col--out">
        <span className="gd-points__head">{l('ESCONO', 'GOING OUT')}</span>
        {spend.map((item) => (
          <div key={item.title} className="gd-points__item">
            <span className="gd-points__icon">{item.icon}</span>
            <span><strong>{item.title}</strong><small>{item.text}</small></span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Mark attack impact patterns */

const IMPACTS = {
  bomb: [[0, 0]],
  strike: [[-10, 4], [9, -6]],
  cruise: [[-16, -8], [12, -14], [-4, 10], [18, 8], [-20, 14], [4, -2]],
  ship: [[-46, -20], [30, -30], [-10, 26], [50, 18], [-58, 22], [8, -6], [40, -2], [-28, -4]],
};
const IMPACT_RADIUS = { bomb: 16, strike: 12, cruise: 10, ship: 11 };

function ImpactPanel({ kind, title, subtitle }) {
  const spread = kind === 'ship' ? 70 : (kind === 'cruise' ? 32 : 22);
  return (
    <figure className="gd-impact">
      <svg viewBox="-90 -70 180 140" className="gd-svg" aria-hidden="true">
        <circle cx="0" cy="0" r={spread} fill="none" stroke={C.dim} strokeDasharray="3 4" strokeWidth="1.2" />
        {IMPACTS[kind].map(([x, y]) => (
          <g key={`${x}:${y}`}>
            <circle cx={x} cy={y} r={IMPACT_RADIUS[kind] + 6} fill={C.orange} opacity="0.16" />
            <circle cx={x} cy={y} r={IMPACT_RADIUS[kind]} fill={C.orange} opacity="0.45" />
            <circle cx={x} cy={y} r="3" fill="#fff7ed" />
          </g>
        ))}
        <g transform="translate(0 -4)">
          <path d="M0 -2 c-6 -8 -10 -11 -10 -17 a10 10 0 0 1 20 0 c0 6 -4 9 -10 17 Z" fill="#ff8c00" stroke={C.ink} strokeWidth="1.5" />
          <circle cx="0" cy="-19" r="3.4" fill={C.ink} />
        </g>
      </svg>
      <figcaption><strong>{title}</strong><span>{subtitle}</span></figcaption>
    </figure>
  );
}

export function MarkAttackPatterns({ l }) {
  return (
    <div className="gd-impacts">
      <ImpactPanel kind="bomb" title="BOMB · F-117" subtitle={l('Un colpo preciso sul segno', 'One precise hit on the mark')} />
      <ImpactPanel kind="strike" title="STRIKE · F/A-18" subtitle={l('Pochi missili, molto vicini', 'A few missiles, very close')} />
      <ImpactPanel kind="cruise" title="CRUISE · B-52" subtitle={l('Una salva su più punti vicini', 'A salvo on several close points')} />
      <ImpactPanel kind="ship" title="SHIP · Tomahawk" subtitle={l('L\'area più grande', 'The widest area')} />
    </div>
  );
}

/* ------------------------------------------------------------------ Sling load to a build site */

export function SlingDiagram({ l }) {
  return (
    <svg className="gd-svg" viewBox="0 0 640 240" role="img" aria-label={l('Trasporto delle casse in slingload', 'Sling-loading crates')}>
      <line x1="0" y1="212" x2="640" y2="212" stroke={C.line} strokeWidth="2" />
      {/* base */}
      <rect x="18" y="196" width="120" height="16" rx="3" fill="rgba(96,165,250,0.18)" stroke={C.blue} />
      <text x="78" y="232" textAnchor="middle" className="gd-small" fill={C.blue}>{l('Aeroporto BLUE', 'BLUE airport')}</text>
      <rect x="40" y="180" width="18" height="16" rx="2" fill="#a16207" stroke="#fde68a" />
      <rect x="62" y="180" width="18" height="16" rx="2" fill="#a16207" stroke="#fde68a" />
      <text x="58" y="172" textAnchor="middle" className="gd-small">{l('casse', 'crates')}</text>
      {/* helicopter with its sling load */}
      <Heli x={280} y={64} width={250} />
      <line x1={heliHook(280, 64, 250).x} y1={heliHook(280, 64, 250).y} x2={heliHook(280, 64, 250).x} y2="146" stroke={C.amber} strokeWidth="1.6" strokeDasharray="4 3" />
      <rect x={heliHook(280, 64, 250).x - 11} y="146" width="22" height="18" rx="2" fill="#a16207" stroke="#fde68a" />
      <path d="M150 120 C 190 100, 210 96, 230 96" stroke={C.dim} strokeDasharray="4 4" fill="none" markerEnd="url(#gd-arrow-dim)" />
      <path d="M330 100 C 380 100, 420 120, 450 150" stroke={C.dim} strokeDasharray="4 4" fill="none" markerEnd="url(#gd-arrow-dim)" />
      {/* build site */}
      <ellipse cx="530" cy="204" rx="96" ry="18" fill="rgba(245,158,11,0.10)" stroke={C.amber} strokeDasharray="6 4" strokeWidth="1.6" />
      <rect x="492" y="186" width="18" height="16" rx="2" fill="#a16207" stroke="#fde68a" />
      <rect x="516" y="190" width="18" height="16" rx="2" fill="#a16207" stroke="#fde68a" />
      <rect x="548" y="186" width="18" height="16" rx="2" fill="#a16207" stroke="#fde68a" />
      <text x="530" y="168" textAnchor="middle" className="gd-title" fill={C.amber}>{l('Area di costruzione', 'Build area')}</text>
      <text x="530" y="234" textAnchor="middle" className="gd-small">{l('le casse vanno entro 80 m dal segno', 'crates must sit within 80 m of the mark')}</text>
      <defs>
        <marker id="gd-arrow-dim" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 Z" fill={C.dim} />
        </marker>
      </defs>
    </svg>
  );
}

/* ------------------------------------------------------------------ Small helicopter (side view) */

/* The UH-1H cut-out (512x256, same image as the asset catalogue), centred on (x, y). */
const HELI_IMG_W = 512;
const HELI_IMG_H = 256;
const HELI_HOOK = { x: 255, y: 196 }; // under the fuselage, where a sling load hangs

function heliBox(x, y, width) {
  const k = width / HELI_IMG_W;
  return { left: x - (HELI_IMG_W / 2) * k, top: y - (HELI_IMG_H / 2) * k, k };
}

/** Hook point of a helicopter drawn with <Heli x y width />. */
function heliHook(x, y, width) {
  const { left, top, k } = heliBox(x, y, width);
  return { x: left + HELI_HOOK.x * k, y: top + HELI_HOOK.y * k };
}

function Heli({ x, y, width = 180 }) {
  const { left, top, k } = heliBox(x, y, width);
  return <image href={heliImg} x={left} y={top} width={HELI_IMG_W * k} height={HELI_IMG_H * k} />;
}

const ARROW_DIM = (
  <defs>
    <marker id="gd-arrow-dim2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M0 0 L10 5 L0 10 Z" fill={C.dim} />
    </marker>
  </defs>
);

/* ------------------------------------------------------------------ CSAR rescue */

export function CsarDiagram({ l }) {
  const pink = '#ff4dcc';
  const pilot = buildDcsarPersonSvgMarkup('#f8fafc');
  const airport = buildAirportBaseSvg('airport', 'blue');
  return (
    <svg className="gd-svg" viewBox="0 0 640 260" role="img" aria-label={l('Come si recupera un pilota abbattuto', 'How to rescue a downed pilot')}>
      {ARROW_DIM}
      {/* CSAR circle as drawn in F10 */}
      <circle cx="150" cy="140" r="92" fill="none" stroke={pink} strokeWidth="2.5" />
      <rect x="104" y="30" width="92" height="20" fill={pink} />
      <text x="150" y="45" textAnchor="middle" fontSize="12" fontWeight="800" fill="#000">CSAR #3</text>
      <image href={svgData(pilot)} x="136" y="128" width="28" height="28" />
      <circle cx="150" cy="142" r="30" fill="none" stroke={C.dim} strokeDasharray="3 4" />
      <text x="150" y="190" textAnchor="middle" className="gd-small">{l('atterra qui vicino', 'land close by')}</text>
      {/* guerrilla on the edge */}
      {[[-60, -70], [86, -34], [-82, 42]].map(([dx, dy]) => (
        <path key={`${dx}${dy}`} d={`M${150 + dx} ${140 + dy - 7} L ${150 + dx + 7} ${140 + dy} L ${150 + dx} ${140 + dy + 7} L ${150 + dx - 7} ${140 + dy} Z`} fill={C.red} />
      ))}
      <text x="150" y="252" textAnchor="middle" className="gd-small" fill={C.red}>{l('in una regione RED: guerriglia sul bordo del cerchio', 'in a RED region: guerrillas on the circle edge')}</text>
      {/* helicopter flying home */}
      <Heli x={362} y={84} width={190} />
      <path d="M248 140 C 290 120, 310 112, 320 108" stroke={C.dim} strokeDasharray="4 4" fill="none" markerEnd="url(#gd-arrow-dim2)" />
      <path d="M408 104 C 450 112, 480 130, 500 150" stroke={C.dim} strokeDasharray="4 4" fill="none" markerEnd="url(#gd-arrow-dim2)" />
      <text x="360" y="150" textAnchor="middle" className="gd-small">{l('il pilota sale a bordo', 'the pilot climbs aboard')}</text>
      {/* airport */}
      <image href={svgData(airport)} x="512" y="150" width="54" height="54" />
      <text x="539" y="226" textAnchor="middle" className="gd-title" fill={C.blue}>{l('Aeroporto BLUE', 'BLUE airport')}</text>
      <text x="539" y="246" textAnchor="middle" className="gd-small" fill={C.green}>{l('+2 punti ogni NM', '+2 points per NM')}</text>
    </svg>
  );
}

/* ------------------------------------------------------------------ DINTEL spy operation */

export function SpyOpDiagram({ l }) {
  const airport = buildAirportBaseSvg('airport', 'blue');
  const cyan = '#1ab2ff';
  return (
    <svg className="gd-svg" viewBox="0 0 640 260" role="img" aria-label={l('Operazione DINTEL', 'DINTEL operation')}>
      {ARROW_DIM}
      {/* enemy region */}
      <path d="M20 40 L 300 24 L 330 150 L 270 236 L 40 226 Z" fill="rgba(248,113,113,0.05)" stroke={C.red} strokeDasharray="7 5" strokeWidth="1.6" />
      <text x="34" y="62" className="gd-label" fill={C.red}>REGION 05</text>
      {/* extraction zone */}
      <circle cx="120" cy="150" r="54" fill="rgba(26,178,255,0.15)" stroke={cyan} strokeWidth="2" />
      <circle cx="132" cy="160" r="6" fill={C.neutral} />
      <text x="120" y="224" textAnchor="middle" className="gd-small" fill={cyan}>{l('zona di estrazione', 'extraction zone')}</text>
      <text x="146" y="164" className="gd-small">SPY</text>
      {/* hidden target, revealed */}
      <rect x="236" y="70" width="40" height="30" fill="rgba(249,115,22,0.5)" stroke={C.orange} />
      <text x="256" y="90" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">FAC</text>
      <text x="256" y="118" textAnchor="middle" className="gd-small" fill={C.orange}>{l('obiettivo rivelato', 'target revealed')}</text>
      {/* flight out */}
      <Heli x={420} y={88} width={170} />
      <path d="M176 140 C 260 150, 330 120, 376 100" stroke={C.dim} strokeDasharray="4 4" fill="none" markerEnd="url(#gd-arrow-dim2)" />
      <path d="M462 100 C 500 110, 520 128, 536 146" stroke={C.dim} strokeDasharray="4 4" fill="none" markerEnd="url(#gd-arrow-dim2)" />
      <image href={svgData(airport)} x="530" y="148" width="54" height="54" />
      <text x="557" y="224" textAnchor="middle" className="gd-title" fill={C.blue}>{l('Aeroporto BLUE', 'BLUE airport')}</text>
      <text x="557" y="244" textAnchor="middle" className="gd-small">{l('la spia scende qui', 'the spy gets off here')}</text>
    </svg>
  );
}

/* ------------------------------------------------------------------ Mock UIs */

/** An F10 map mark with its text, as a player writes it in DCS. */
export function F10MarkMock({ text, caption }) {
  return (
    <div className="gd-f10">
      <div className="gd-f10__map" aria-hidden="true">
        <span className="gd-f10__grid" />
        <span className="gd-f10__pin"><MapPin /></span>
        <span className="gd-f10__note">{text}</span>
      </div>
      {caption && <span className="gd-f10__caption">{caption}</span>}
    </div>
  );
}

/** The map's right-click menu, with the path to an item highlighted. */
export function MenuMock({ items, active, sub, caption }) {
  return (
    <div className="gd-menu">
      <div className="gd-menu__panel">
        {items.map((item) => (
          <div key={item} className={`gd-menu__row${item === active ? ' is-active' : ''}`}>
            <span>{item}</span>
            <ChevronRight aria-hidden="true" />
          </div>
        ))}
      </div>
      {sub && (
        <div className="gd-menu__panel gd-menu__panel--sub">
          {sub.map((entry) => (
            <div key={entry.label} className={`gd-menu__row${entry.active ? ' is-active' : ''}`}>
              <span>{entry.label}</span>
              {entry.cost != null && <em>{entry.cost}</em>}
            </div>
          ))}
        </div>
      )}
      {caption && <span className="gd-f10__caption">{caption}</span>}
    </div>
  );
}

/** DCS chat line with a command typed in it. */
export function ChatMock({ text }) {
  return (
    <div className="gd-chat" aria-hidden="true">
      <span className="gd-chat__who">ALL:</span>
      <span className="gd-chat__text">{text}</span>
      <span className="gd-chat__caret" />
    </div>
  );
}
