/**
 * Built-in wiki guides (player side, simple words, IT + EN). Each guide has sections (table of contents) built by
 * `sections(l)`, where l(it, en) picks the language. /wiki?page=<id> opens one.
 */
import {
  Binoculars,
  Bomb,
  Box,
  Boxes,
  Coins,
  Compass,
  Factory,
  Flag,
  Forklift,
  Hammer,
  LifeBuoy,
  Map as MapIconLucide,
  MapPinned,
  MousePointerClick,
  Plane,
  Radar,
  Rocket,
  Ship,
  ShieldAlert,
  Swords,
  Target,
  Truck,
  Warehouse,
} from 'lucide-react';
import {
  buildDbuildMarkerSvg,
  buildDcsarPersonSvgMarkup,
  buildProductionPointMarkerSvg,
  buildShipSvgMarkup,
} from '../map/mapMarkerSvgs';
import { HELI_SVG, PLANE_SVG, RED_HELI_SVG, RED_PLANE_SVG } from '../map/useAircraftTracksLayer';
import { elintSamSvg } from '../../config/natoSymbols';
import {
  BaseIcon,
  Callout,
  Cards,
  Cmd,
  Facts,
  Faq,
  Figure,
  Flow,
  GuideLink,
  Legend,
  MapIcon,
  NatoSymbol,
} from './GuideKit';
import {
  ChatMock,
  ContactLineSwatch,
  F10MarkMock,
  FrontlineDiagram,
  MarkAttackPatterns,
  MenuMock,
  PointsFlow,
  ProductionPointAnatomy,
  SlingDiagram,
  ZONE_LEGEND_TONES,
  ZoneSwatch,
} from './GuideDiagrams';
import VehicleCatalogView from './VehicleCatalogView';
import { DBUILD_GUIDE, DCSAR_GUIDE, DINTEL_GUIDE, SITE_GUIDE } from './guidesOps';

const ppIcon = (kind, pips = 2, filled = 1, upgrading = false) => buildProductionPointMarkerSvg(kind, { pips, filled, upgrading });
const crateIcon = (Icon) => <Icon color="#f59e0b" strokeWidth={2.3} size={26} />;

const UNLOCKS = [
  [6, 'Tactical Commander', { it: 'slot Combined Arms', en: 'Combined Arms slot' }],
  [8, 'CAP', 'F-15C'],
  [10, { it: 'Voto regione', en: 'Region vote' }, { it: 'proponi la prossima regione', en: 'propose the next region' }],
  [12, 'CH-47', { it: 'logistica IA', en: 'AI logistics' }],
  [14, 'BOMB', 'F-117'],
  [16, 'TANKER', 'KC-135'],
  [20, 'CAS', 'A-10C II'],
  [30, 'DRONE', 'MQ-9'],
  [40, 'ELINT', 'C-130'],
  [50, 'STRIKE', 'F/A-18'],
  [60, 'JSTAR', 'C-130'],
  [70, 'EWAR', 'F/A-18C'],
  [80, 'C-130', { it: 'logistica IA', en: 'AI logistics' }],
  [90, 'CRUISE', 'B-52'],
  [100, 'ASW', { it: 'antisommergibile', en: 'anti-sub' }],
  [110, 'SHIP', 'Tomahawk'],
];

function UnlockLadder({ l }) {
  const pick = (value) => (value && typeof value === 'object' ? l(value.it, value.en) : value);
  return (
    <ol className="gk-ladder">
      {UNLOCKS.map(([level, name, detail]) => (
        <li key={level}>
          <span className="gk-ladder__lv">LV {level}</span>
          <strong>{pick(name)}</strong>
          <span>{pick(detail)}</span>
        </li>
      ))}
    </ol>
  );
}

function MissionTable({ l }) {
  const rows = [
    ['CAP', l('Aerei nemici in zona: pattuglia l\'area per almeno 30 minuti.', 'Enemy aircraft around: patrol the area for at least 30 minutes.'), true],
    ['BAI', l('Un convoglio RED si muove: distruggilo prima che arrivi.', 'A RED convoy is moving: destroy it before it arrives.'), true],
    ['SEAD', l('Spegni le difese antiaeree a corto raggio della zona.', 'Shut down the zone\'s short-range air defences.')],
    ['DEAD', l('Distruggi la contraerea (AAA) della zona.', 'Destroy the zone\'s anti-aircraft guns (AAA).')],
    ['CAS', l('Elimina le forze di terra nemiche nella zona.', 'Wipe out enemy ground forces in the zone.')],
    ['LOGISTICS', l('Zona libera: porta truppe e rifornimenti per prenderla.', 'Empty zone: bring troops and supplies to take it.')],
    ['ADVBASE / HUB', l('Costruisci un\'Advanced Base o un LOGI HUB in un aeroporto.', 'Build an Advanced Base or a LOGI HUB at an airport.')],
    ['PP', l('Costruisci un production point con le casse AMMO e BUILD.', 'Build a production point with AMMO and BUILD crates.')],
    ['RIG', l('Elimina i difensori e sbarca truppe BLUE sulla piattaforma.', 'Kill the defenders and land BLUE troops on the rig.')],
    ['BOARD', l('Ferma la nave entro 2 NM e sbarca gli Assaulters.', 'Stop the ship within 2 NM and land the Assaulters.')],
  ];
  return (
    <div className="gk-table-wrap">
      <table className="gk-table">
        <thead><tr><th>{l('Missione', 'Mission')}</th><th>{l('Cosa devi fare', 'What you do')}</th></tr></thead>
        <tbody>
          {rows.map(([name, text, priority]) => (
            <tr key={name}>
              <td><span className={`gk-tag${priority ? ' gk-tag--hot' : ''}`}>{name}</span></td>
              <td>{text}{priority && <em className="gk-table__note">{l(' Priorità: più XP.', ' Priority: more XP.')}</em>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const CORE_GUIDES = [
  /* ================================================================ START */
  {
    id: 'guide-start',
    icon: Compass,
    tone: 'orange',
    minutes: 3,
    title: { it: 'Primi passi', en: 'Getting started' },
    summary: {
      it: 'Cos\'è la campagna, come entri e come guadagni livelli.',
      en: 'What the campaign is, how to join and how to level up.',
    },
    keywords: 'inizio start discord linkme xp livello level missioni missions',
    sections: (l) => [
      {
        id: 'cose',
        title: l('Una guerra che continua', 'A war that keeps going'),
        body: (
          <>
            <p>
              {l(
                'HIDC (High Intensity Dynamic Campaign) è una guerra persistente: non c\'è una storia scritta. Le zone si conquistano e si perdono, le basi si costruiscono, le risorse salgono e scendono. Quando il server si riavvia, tutto resta com\'era.',
                'HIDC (High Intensity Dynamic Campaign) is a persistent war: there is no scripted story. Zones are won and lost, bases get built, resources go up and down. When the server restarts, everything stays as it was.',
              )}
            </p>
            <p>
              {l(
                'Ogni volo conta. Puoi attaccare il fronte, colpire obiettivi strategici, fare ricognizione, trasportare rifornimenti o recuperare piloti abbattuti: scegli tu come aiutare.',
                'Every flight counts. You can attack the front, hit strategic targets, scout, haul supplies or rescue downed pilots: you choose how to help.',
              )}
            </p>
            <p>
              {l(
                'Anche meteo e ora del giorno cambiano da una sessione all\'altra: preparati a volare di notte o col brutto tempo.',
                'Weather and time of day change between sessions too: be ready to fly at night or in bad weather.',
              )}
            </p>
            <Cards
              items={[
                { title: 'HIDC', icon: <Swords />, children: l('High Intensity: due eserciti alla pari. Tante difese aeree, infrastrutture nemiche complesse.', 'High Intensity: two evenly matched forces. Dense air defences, complex enemy infrastructure.') },
                { title: 'LIDC', icon: <Binoculars />, children: l('Low Intensity: guerra contro ribelli sparsi e numerosi. Contano di più logistica e ricognizione, e ogni mezzo è prezioso.', 'Low Intensity: war against scattered, numerous insurgents. Logistics and recon matter more, and every asset is precious.') },
              ]}
            />
          </>
        ),
      },
      {
        id: 'passi',
        title: l('Entrare in 4 passi', 'Join in 4 steps'),
        body: (
          <>
            <Flow
              steps={[
                { icon: <Flag />, title: l('Accedi', 'Log in'), text: l('Sul sito, in alto a destra: ACCEDI con Discord.', 'On the site, top right: log in with Discord.') },
                { icon: <Radar />, title: l('Collega DCS', 'Link DCS'), text: l('Sul Discord di DCS Italia usa il comando /linkme.', 'On the DCS Italia Discord use the /linkme command.') },
                { icon: <Target />, title: l('Scegli una missione', 'Pick a mission'), text: l('Mappa → pannello Missione → ACCETTA.', 'Map → Mission panel → ACCEPT.') },
                { icon: <Plane />, title: l('Vola', 'Fly'), text: l('Entra sul server e completala entro 2 ore.', 'Join the server and finish it within 2 hours.') },
              ]}
            />
            <Callout kind="tip" title={l('Massimo 2 missioni', 'Up to 2 missions')}>
              {l(
                'Puoi tenere al massimo 2 missioni accettate. Se una zona è già presa da un altro pilota, scegline un\'altra.',
                'You can hold at most 2 accepted missions. If a zone is already taken by another pilot, pick another one.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'missioni',
        title: l('Le missioni', 'Missions'),
        body: (
          <>
            <p>
              {l(
                'Le missioni nascono da sole in base a cosa succede sul fronte. Una missione è completata quando l\'obiettivo sparisce in gioco e tu hai volato dopo averla accettata.',
                'Missions appear by themselves based on what happens at the front. A mission is complete when its objective is gone in game and you flew after accepting it.',
              )}
            </p>
            <MissionTable l={l} />
          </>
        ),
      },
      {
        id: 'livelli',
        title: l('XP e livelli', 'XP and levels'),
        body: (
          <>
            <p>
              {l(
                'Guadagni XP volando e completando missioni. Salendo di livello sblocchi nuovi asset da chiedere con il DMAS.',
                'You earn XP by flying and completing missions. Levelling up unlocks new assets you can request through the DMAS.',
              )}
            </p>
            <UnlockLadder l={l} />
            <Callout kind="info">
              {l('Livello e prossimi sblocchi sono nel tuo profilo: ', 'Your level and next unlocks are in your profile: ')}
              <GuideLink to="guide-site">{l('Usare il sito', 'Using the website')}</GuideLink>.
            </Callout>
          </>
        ),
      },
    ],
  },

  /* ================================================================ MAP */
  {
    id: 'guide-map',
    icon: MapIconLucide,
    tone: 'blue',
    minutes: 4,
    title: { it: 'Leggere la mappa', en: 'Reading the map' },
    summary: {
      it: 'Zone, fronte, basi, unità: cosa vuol dire ogni icona.',
      en: 'Zones, front, bases, units: what every icon means.',
    },
    keywords: 'icone icons legenda legend mappa map zone zones fronte front simboli symbols',
    sections: (l) => [
      {
        id: 'zone',
        title: l('Zone e linea del fronte', 'Zones and the front line'),
        body: (
          <>
            <p>
              {l(
                'Il campo di battaglia è diviso in zone numerate collegate da linee. Quando due zone collegate sono di fazioni diverse la linea diventa gialla: lì si combatte, e da lì si può avanzare.',
                'The battlefield is split into numbered zones linked by lines. When two linked zones belong to different sides the line turns yellow: that is where the fight is, and where you can advance.',
              )}
            </p>
            <Cards
              items={[
                { title: l('Zone attive', 'Active zones'), icon: <Target />, children: l('Sono sul fronte e in F10 hanno un indicatore arancione con i task (CAS, SEAD, DEAD/STRIKE). Solo qui ci sono nemici, missioni e combattimenti.', 'They sit on the front and show an orange marker in F10 with their tasks (CAS, SEAD, DEAD/STRIKE). Only here do you find enemies, missions and fighting.') },
                { title: l('Zone passive', 'Passive zones'), icon: <Flag />, children: l('Le retrovie, solo BLUE o RED: niente indicatore e niente task. Una zona RED passiva compare in F10 solo quando il nemico l\'ha già popolata.', 'The rear areas, BLUE or RED only: no marker and no tasks. A passive RED zone shows in F10 only once the enemy has populated it.') },
              ]}
            />
            <p>
              {l(
                'Il fronte si muove sempre lungo le linee: conquisti una zona, la linea dietro diventa stabile e se ne aprono di gialle verso le zone nemiche vicine. Se lasci una zona indifesa il nemico la riprende e il fronte arretra allo stesso modo.',
                'The front always moves along the lines: take a zone, the line behind it becomes stable and new yellow ones open toward nearby enemy zones. Leave a zone undefended and the enemy takes it back, and the front falls back the same way.',
              )}
            </p>
            <Figure caption={l('Conquistando la zona 21 si aprono nuove linee gialle verso le zone RED vicine.', 'Taking zone 21 opens new yellow lines toward the nearby RED zones.')} wide>
              <FrontlineDiagram l={l} />
            </Figure>
            <Legend
              rows={[
                ...ZONE_LEGEND_TONES.map((row) => ({
                  key: row.tone,
                  icon: <ZoneSwatch tone={row.tone} />,
                  name: l(row.it[0], row.en[0]),
                  text: l(row.it[1], row.en[1]),
                })),
                { key: 'contact', icon: <ContactLineSwatch />, name: l('Linea gialla', 'Yellow line'), text: l('Contatto tra fazioni: la direzione in cui si avanza.', 'Contact between sides: the way forward.') },
              ]}
            />
            <Callout kind="info" title={l('Regioni', 'Regions')}>
              {l(
                'Le zone sono raggruppate in regioni. Quando una regione diventa tutta BLUE, sulla mappa compaiono le strutture RED che conteneva (blu se già distrutte, rosse se ancora attive) e la guerriglia nemica si ritira nella regione successiva. Se anche una sola zona torna RED, la regione è di nuovo contesa.',
                'Zones are grouped into regions. When a region turns fully BLUE, the RED structures inside it show up on the map (blue if already destroyed, red if still active) and enemy guerrillas fall back to the next region. If even one zone goes RED again, the region is contested again.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'basi',
        title: l('Basi', 'Bases'),
        body: (
          <Legend
            rows={[
              { key: 'ab', icon: <BaseIcon kind="airport" side="blue" />, name: l('Aeroporto BLUE', 'BLUE airport'), text: l('Cerchio blu. Cliccalo per magazzino, logistica e spawn.', 'Blue circle. Click it for warehouse, logistics and spawns.') },
              { key: 'ar', icon: <BaseIcon kind="airport" side="red" />, name: l('Aeroporto RED', 'RED airport'), text: l('Cerchio rosso: base nemica.', 'Red circle: enemy base.') },
              { key: 'an', icon: <BaseIcon kind="airport" side="neutral" />, name: l('Aeroporto neutrale', 'Neutral airport'), text: l('Cerchio bianco: di nessuno.', 'White circle: nobody\'s.') },
              { key: 'adv', icon: <BaseIcon kind="advbase" side="blue" />, name: 'Advanced Base', text: l('Rombo con la A: base avanzata.', 'Diamond with an A: forward base.') },
              { key: 'hub', icon: <BaseIcon kind="logihub" side="blue" />, name: 'LOGI HUB', text: l('Esagono con la L: hub logistico.', 'Hexagon with an L: logistics hub.') },
              { key: 'rb', icon: <BaseIcon kind="airport" side="blue" ring="build" progress={0.5} />, name: l('Anello arancione', 'Amber ring'), text: l('Advanced Base in costruzione: l\'arco mostra a che punto è.', 'Advanced Base under construction: the arc shows progress.') },
              { key: 'rh', icon: <BaseIcon kind="advbase" side="blue" ring="hub" progress={0.33} />, name: l('Anello azzurro', 'Cyan ring'), text: l('Upgrade a LOGI HUB in corso.', 'LOGI HUB upgrade in progress.') },
            ]}
          />
        ),
      },
      {
        id: 'obiettivi',
        title: l('Production point, cantieri e casse', 'Production points, build sites and crates'),
        body: (
          <Legend
            rows={[
              { key: 'ppb', icon: <MapIcon svg={ppIcon('pp-blue', 2, 2)} size={38} />, name: l('Production point BLUE', 'BLUE production point'), text: l('Fabbrica blu: nostro e operativo. I pallini sono le scorte.', 'Blue factory: ours and running. Dots are stock.') },
              { key: 'ppr', icon: <MapIcon svg={ppIcon('pp-red', 2, 1)} size={38} />, name: l('Production point RED', 'RED production point'), text: l('Fabbrica rossa: in mano al nemico.', 'Red factory: held by the enemy.') },
              { key: 'ppw', icon: <MapIcon svg={ppIcon('pp-white', 1, 0)} size={38} />, name: l('Da costruire', 'To be built'), text: l('Fabbrica grigia: libera, va costruita.', 'Grey factory: free, needs building.') },
              { key: 'ppu', icon: <MapIcon svg={ppIcon('pp-blue', 2, 1, true)} size={38} />, name: 'Upgrade', text: l('Badge arancione: sta salendo di livello.', 'Amber badge: levelling up.') },
              { key: 'dbb', icon: <MapIcon svg={buildDbuildMarkerSvg('farp', 'built')} size={38} />, name: l('Struttura DBUILD', 'DBUILD structure'), text: <>{l('FARP, radar e difese costruiti dai giocatori. Stati e barra: ', 'FARPs, radars and defences built by players. States and bar: ')}<GuideLink to="guide-dbuild">DBUILD</GuideLink></> },
              { key: 'cr', icon: crateIcon(Box), name: l('Cassa', 'Crate'), text: l('Una cassa a terra. Più casse vicine diventano una pila.', 'A crate on the ground. Close crates become a pile.') },
              { key: 'crs', icon: crateIcon(Boxes), name: l('Pila di casse', 'Crate pile'), text: l('Più casse nello stesso punto.', 'Several crates in the same spot.') },
            ]}
          />
        ),
      },
      {
        id: 'unita',
        title: l('Aerei, navi e unità a terra', 'Aircraft, ships and ground units'),
        body: (
          <>
            <Legend
              rows={[
                { key: 'pb', icon: <MapIcon svg={PLANE_SVG} size={26} />, name: l('Aereo BLUE', 'BLUE aircraft'), text: l('Quadrato azzurro con la scia.', 'Blue square with its trail.') },
                { key: 'hb', icon: <MapIcon svg={HELI_SVG} size={26} />, name: l('Elicottero BLUE', 'BLUE helicopter'), text: l('Cerchio azzurro.', 'Blue circle.') },
                { key: 'pr', icon: <MapIcon svg={RED_PLANE_SVG} size={26} />, name: l('Aereo RED', 'RED aircraft'), text: l('Rombo rosso.', 'Red diamond.') },
                { key: 'hr', icon: <MapIcon svg={RED_HELI_SVG} size={26} />, name: l('Elicottero RED', 'RED helicopter'), text: l('Cerchio rosso.', 'Red circle.') },
                { key: 'sb', icon: <MapIcon svg={buildShipSvgMarkup('blue')} size={28} />, name: l('Nave alleata', 'Allied ship'), text: l('Punta nella direzione in cui va.', 'Points where it is heading.') },
                { key: 'sr', icon: <MapIcon svg={buildShipSvgMarkup('red')} size={28} />, name: l('Nave nemica', 'Enemy ship'), text: l('Rossa: ostile.', 'Red: hostile.') },
                { key: 'sc', icon: <MapIcon svg={buildShipSvgMarkup('civilian')} size={28} />, name: l('Nave sconosciuta', 'Unknown ship'), text: l('Bianca: mercantile da abbordare (missione BOARD).', 'White: merchant to board (BOARD mission).') },
                { key: 'sg', icon: <MapIcon svg={buildShipSvgMarkup('boarded')} size={28} />, name: l('Nave controllata', 'Controlled ship'), text: l('Verde: già abbordata.', 'Green: already boarded.') },
                { key: 'cs', icon: <MapIcon svg={buildDcsarPersonSvgMarkup('#f8fafc')} size={28} />, name: l('Pilota abbattuto', 'Downed pilot'), text: <>{l('Da recuperare in elicottero: ', 'To be rescued by helicopter: ')}<GuideLink to="guide-dcsar">DCSAR</GuideLink></> },
                { key: 'nb', icon: <NatoSymbol fn="UCATH-" side="blue" size={20} />, name: l('Unità a terra BLUE', 'BLUE ground unit'), text: l('Rettangolo blu NATO: il disegno dice il tipo (qui un carro).', 'Blue NATO rectangle: the drawing tells the type (a tank here).') },
                { key: 'nr', icon: <NatoSymbol fn="UCDMM-" side="red" size={20} />, name: l('Unità a terra RED', 'RED ground unit'), text: l('Rombo rosso NATO: nemico avvistato (qui un SAM).', 'Red NATO diamond: spotted enemy (a SAM here).') },
                { key: 'el', icon: <MapIcon svg={elintSamSvg('SA-10', 22).svg} size={30} />, name: l('SAM trovato da ELINT', 'SAM found by ELINT'), text: l('Compare con il cerchio della sua portata: stanne fuori.', 'Shown with its range ring: stay out of it.') },
              ]}
            />
            <Callout kind="tip" title={l('Il nemico si vede solo se qualcuno lo scopre', 'You only see the enemy if someone spots it')}>
              {l('Chi lo scopre e come: ', 'Who spots it and how: ')}
              <GuideLink to="guide-dintel">DINTEL</GuideLink>.
            </Callout>
          </>
        ),
      },
    ],
  },

  /* ================================================================ BASES */
  {
    id: 'guide-bases',
    icon: Warehouse,
    tone: 'blue',
    minutes: 3,
    title: { it: 'Aeroporti, Advanced Base e LOGI HUB', en: 'Airports, Advanced Bases and LOGI HUBs' },
    summary: {
      it: 'I tre livelli di una base BLUE e come si sale di livello.',
      en: 'The three levels of a BLUE base and how to upgrade.',
    },
    keywords: 'aeroporto airport advanced base advbase logi hub base trunks hemtt p20 advc',
    sections: (l) => [
      {
        id: 'livelli',
        title: l('Tre livelli di base', 'Three base levels'),
        body: (
          <>
            <p>
              {l(
                'Ogni aeroporto conquistato può crescere. Più è grande, più cose puoi fare partire da lì.',
                'Every airport you capture can grow. The bigger it is, the more you can launch from it.',
              )}
            </p>
            <Flow
              steps={[
                {
                  icon: <BaseIcon kind="airport" side="blue" size={40} />,
                  title: l('Aeroporto', 'Airport'),
                  text: l('Si decolla, si riarma dal suo magazzino, si fanno spawnare fanteria e casse.', 'Take off, rearm from its warehouse, spawn infantry and crates.'),
                },
                {
                  icon: <BaseIcon kind="advbase" side="blue" size={40} />,
                  title: 'Advanced Base',
                  text: l('Base avanzata con un numero (es. ADVANCED BASE 03): da qui partono i mezzi di terra che chiedi.', 'Forward base with a number (e.g. ADVANCED BASE 03): ground units you request leave from here.'),
                },
                {
                  icon: <BaseIcon kind="logihub" side="blue" size={40} />,
                  title: 'LOGI HUB',
                  text: l('Il cuore della logistica: da qui partono i voli cargo C-130.', 'The heart of logistics: C-130 cargo flights depart from here.'),
                },
              ]}
            />
          </>
        ),
      },
      {
        id: 'advbase',
        title: l('Costruire un\'Advanced Base', 'Building an Advanced Base'),
        body: (
          <>
            <p>
              {l(
                'Serve un aeroporto BLUE. Porta dentro l\'aeroporto questi mezzi e casse:',
                'You need a BLUE airport. Bring these vehicles and crates inside the airport:',
              )}
            </p>
            <Facts
              items={[
                { value: '2', label: l('camion cisterna HEMTT', 'HEMTT fuel trucks') },
                { value: '4', label: l('mezzi P20', 'P20 vehicles') },
                { value: '1', label: l('veicolo comando ADVC', 'ADVC command vehicle') },
                { value: '1', label: l('cassa TRUNKS', 'TRUNKS crate'), tone: 'amber' },
              ]}
            />
            <Figure compact caption={l('Durante la costruzione l\'aeroporto ha un anello arancione che si riempie.', 'While building, the airport shows an amber ring that fills up.')}>
              <div className="gk-row">
                <BaseIcon kind="airport" side="blue" ring="build" progress={0.25} size={40} />
                <BaseIcon kind="airport" side="blue" ring="build" progress={0.6} size={40} />
                <BaseIcon kind="airport" side="blue" ring="build" progress={0.9} size={40} />
                <BaseIcon kind="advbase" side="blue" size={40} />
              </div>
            </Figure>
            <Callout kind="tip" title={l('Missione ADVBASE', 'ADVBASE mission')}>
              {l(
                'Se nel pannello Missione c\'è ADVBASE, accettala prima di iniziare: vale il triplo degli XP di una missione logistica e non serve nemmeno volare per completarla.',
                'If the Mission panel shows ADVBASE, accept it before you start: it is worth three times the XP of a logistics mission and you do not even need to fly to complete it.',
              )}
            </Callout>
            <Callout kind="info">
              {l(
                'Il gioco aggiorna lo stato ogni 60 secondi e controlla le Advanced Base ogni 15 minuti: abbi un po\' di pazienza dopo l\'ultima consegna.',
                'The game updates the status every 60 seconds and checks Advanced Bases every 15 minutes: give it a little time after the last delivery.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'hub',
        title: l('Upgrade a LOGI HUB', 'Upgrading to a LOGI HUB'),
        body: (
          <>
            <p>
              {l(
                'Un\'Advanced Base può diventare LOGI HUB. Servono:',
                'An Advanced Base can become a LOGI HUB. You need:',
              )}
            </p>
            <Facts
              items={[
                { value: '5', label: l('casse TRUNKS', 'TRUNKS crates'), tone: 'amber' },
                { value: '40', label: l('casse di produzione (dai production point)', 'production crates (from production points)'), tone: 'blue' },
              ]}
            />
            <Figure compact caption={l('L\'anello azzurro mostra l\'upgrade a LOGI HUB.', 'The cyan ring shows the LOGI HUB upgrade.')}>
              <div className="gk-row">
                <BaseIcon kind="advbase" side="blue" ring="hub" progress={0.3} size={40} />
                <BaseIcon kind="advbase" side="blue" ring="hub" progress={0.75} size={40} />
                <BaseIcon kind="logihub" side="blue" size={40} />
              </div>
            </Figure>
            <p>
              {l(
                'Le casse di produzione si prendono dai production point (vedi la guida Production Points). Anche qui c\'è una missione dedicata: HUB.',
                'Production crates come from production points (see the Production Points guide). There is a dedicated mission here too: HUB.',
              )}
            </p>
          </>
        ),
      },
      {
        id: 'pannello',
        title: l('Il pannello della base', 'The base panel'),
        body: (
          <>
            <p>
              {l(
                'Clicca una base sulla mappa. Nel titolo leggi che cos\'è (AEROPORTO, ADVANCED BASE 03, LOGI HUB 00) e, se c\'è un cantiere, quanto manca: casse TRUNKS e di produzione consegnate.',
                'Click a base on the map. The title tells you what it is (AIRPORT, ADVANCED BASE 03, LOGI HUB 00) and, if something is being built, what is left: TRUNKS and production crates delivered.',
              )}
            </p>
            <Cards
              items={[
                { title: 'Overview', icon: <Warehouse />, children: l('Stato, scorte e ordini aperti della base.', 'Status, stock and open orders of the base.') },
                { title: l('Logistica', 'Logistics'), icon: <Forklift />, children: l('Il negozio: ordina container e casse per questa base.', 'The shop: order containers and crates for this base.') },
                { title: 'Spawn', icon: <Boxes />, children: l('Fanteria e casse che compaiono vicino alla base.', 'Infantry and crates that appear near the base.') },
              ]}
            />
            <Callout kind="warn">
              {l(
                'Se il nemico riconquista l\'aeroporto, l\'Advanced Base o il LOGI HUB si perdono insieme a lui.',
                'If the enemy retakes the airport, its Advanced Base or LOGI HUB is lost with it.',
              )}
            </Callout>
          </>
        ),
      },
    ],
  },

  /* ================================================================ DMAS */
  {
    id: 'guide-dmas',
    icon: MapPinned,
    tone: 'orange',
    minutes: 4,
    title: { it: 'DMAS: chiedere rinforzi', en: 'DMAS: requesting support' },
    summary: {
      it: 'Segna un punto sulla mappa e arrivano mezzi, aerei o casse.',
      en: 'Mark a spot on the map and vehicles, aircraft or crates show up.',
    },
    keywords: 'dmas mark marker segno f10 spawn rinforzi support codice code tasto destro right click',
    sections: (l) => [
      {
        id: 'cose',
        title: l('Cos\'è', 'What it is'),
        body: (
          <>
            <p>
              {l(
                'Il DMAS (Dynamic Mark Actions System) è il modo in cui i piloti BLUE danno ordini alla campagna. Metti un segno sulla mappa con un codice e il sistema esegue: spawna un carro, manda un aereo, crea una cassa, lancia un attacco.',
                'The DMAS (Dynamic Mark Actions System) is how BLUE pilots give orders to the campaign. Put a mark on the map with a code and the system acts: it spawns a tank, sends an aircraft, creates a crate, launches a strike.',
              )}
            </p>
            <Facts
              items={[
                { value: '2', label: l('modi: segno F10 in gioco o tasto destro sul sito', 'ways: F10 mark in game or right-click on the site') },
                { value: 'PT', label: l('ogni richiesta costa punti fazione BLUE', 'every request costs BLUE faction points'), tone: 'blue' },
                { value: 'LV', label: l('alcuni asset si sbloccano col livello', 'some assets unlock with your level'), tone: 'amber' },
              ]}
            />
          </>
        ),
      },
      {
        id: 'f10',
        title: l('In gioco: il segno F10', 'In game: the F10 mark'),
        body: (
          <>
            <div className="gk-split">
              <F10MarkMock text="MBT" caption={l('Un segno sulla mappa F10 con scritto MBT', 'An F10 map mark that reads MBT')} />
              <Flow
                compact
                steps={[
                  { title: l('Apri la mappa F10', 'Open the F10 map'), text: l('Il tasto F10 in DCS.', 'The F10 key in DCS.') },
                  { title: l('Crea un segno', 'Add a mark'), text: l('Doppio click dove vuoi l\'azione.', 'Double-click where you want the action.') },
                  { title: l('Scrivi il codice', 'Type the code'), text: l('Es. MBT, CRATE AMMO, BOOM WP1.', 'E.g. MBT, CRATE AMMO, BOOM WP1.') },
                  { title: l('Fatto', 'Done'), text: l('Il segno sparisce e arriva un messaggio.', 'The mark disappears and a message comes in.') },
                ]}
              />
            </div>
            <p className="gk-cmd-row">
              <Cmd>MBT</Cmd><Cmd>CRATE AMMO</Cmd><Cmd>BOOM WP1</Cmd><Cmd>FARP BUILD</Cmd><Cmd>ACTIVATE</Cmd><Cmd>RETRIEVE 2</Cmd><Cmd>DINTEL 05</Cmd>
            </p>
            <Callout kind="info">
              {l(
                'L\'elenco completo dei codici, con i costi aggiornati, lo trovi sempre nella mappa F10 in gioco.',
                'The full list of codes, with up-to-date costs, is always on the F10 map in game.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'sito',
        title: l('Dal sito: tasto destro', 'On the site: right-click'),
        body: (
          <>
            <div className="gk-split">
              <MenuMock
                items={['DBUILD', 'AIR ASSET', 'GROUND', 'MARK ATTACK', 'LOGISTICS']}
                active="GROUND"
                sub={[
                  { label: 'MBT', cost: '90', active: true },
                  { label: 'LAV25', cost: '90' },
                  { label: 'SCORPION', cost: '50' },
                ]}
                caption={l('Tasto destro sulla mappa → GROUND → ARMOR → MBT', 'Right-click on the map → GROUND → ARMOR → MBT')}
              />
              <div>
                <p>
                  {l(
                    'Sulla mappa del sito fai tasto destro nel punto che ti interessa: si apre lo stesso menu, diviso per famiglie. Il numero accanto è il costo in punti.',
                    'On the site map, right-click the spot you want: the same menu opens, split into families. The number next to each item is its cost in points.',
                  )}
                </p>
                <p>
                  {l(
                    'Serve aver fatto l\'accesso e collegato DCS. Le voci con il lucchetto si sbloccano al livello indicato.',
                    'You need to be logged in with DCS linked. Items with a padlock unlock at the level shown.',
                  )}
                </p>
              </div>
            </div>
          </>
        ),
      },
      {
        id: 'cosa',
        title: l('Cosa puoi chiedere (e dove mettere il segno)', 'What you can request (and where to mark)'),
        body: (
          <Cards
            items={[
              { title: l('Mezzi di terra', 'Ground units'), icon: <Truck />, children: l('Il segno è la destinazione. Partono da una base amica e ci arrivano seguendo le strade.', 'The mark is the destination. They leave a friendly base and drive there on the roads.') },
              { title: l('Aerei di supporto', 'Support aircraft'), icon: <Plane />, children: l('Segna l\'area di lavoro: l\'aereo ci vola e resta lì (CAP, CAS, drone…).', 'Mark the work area: the aircraft flies there and stays (CAP, CAS, drone…).') },
              { title: 'Tanker', icon: <Radar />, children: <>{l('Due segni: ', 'Two marks: ')}<Cmd>BOOM WP1</Cmd> <Cmd>BOOM WP2</Cmd> {l('(o BASKET). Orbita tra i due, almeno 45 NM dal nemico.', '(or BASKET). It orbits between them, at least 45 NM from the enemy.')}</> },
              { title: l('Rifornimenti', 'Supplies'), icon: <Forklift />, children: l('Il segno va dentro il perimetro di un aeroporto: arriva un convoglio (o un elicottero con HELI SUPPLY).', 'The mark goes inside an airfield: a convoy comes (or a helicopter with HELI SUPPLY).') },
              { title: l('Fanteria e casse', 'Infantry and crates'), icon: <Boxes />, children: l('Solo dentro un aeroporto BLUE. Poi le carichi su elicotteri o veicoli.', 'Only inside a BLUE airport. Then load them onto helicopters or vehicles.') },
              { title: 'Mark Attack', icon: <Bomb />, children: <>{l('Attacchi a distanza sul punto segnato: ', 'Stand-off strikes on the marked spot: ')}<GuideLink to="guide-mark-attack">Mark Attack</GuideLink></> },
              { title: l('SAM della base', 'Base SAMs'), icon: <ShieldAlert />, children: l('Segno dentro un aeroporto BLUE: parte un volo cargo. Se atterra, il SAM si attiva; se lo abbattono, niente.', 'Mark inside a BLUE airport: a cargo flight takes off. If it lands, the SAM goes live; if it is shot down, nothing.') },
              { title: l('Costruzioni', 'Structures'), icon: <Hammer />, children: <>{l('FARP, radar e difese fatti con le casse: ', 'FARPs, radars and defences made from crates: ')}<GuideLink to="guide-dbuild">DBUILD</GuideLink></> },
              { title: l('Intelligence', 'Intelligence'), icon: <Binoculars />, children: <>{l('Spie, drone col laser e segni scout: ', 'Spies, lasing drone and scout marks: ')}<GuideLink to="guide-dintel">DINTEL</GuideLink></> },
            ]}
          />
        ),
      },
      {
        id: 'casse',
        title: l('Casse che diventano mezzi', 'Crates that become vehicles'),
        body: (
          <>
            <Flow
              steps={[
                { icon: crateIcon(Box), title: <Cmd>CRATE HMMWV</Cmd>, text: l('Crea la cassa in un aeroporto BLUE (o dal pannello Spawn).', 'Create the crate at a BLUE airport (or from the Spawn panel).') },
                { icon: <Plane />, title: l('Trasportala', 'Carry it'), text: l('In slingload con un elicottero fino al punto voluto.', 'Sling it with a helicopter to the spot you want.') },
                { icon: <MapPinned />, title: <Cmd>ACTIVATE</Cmd>, text: l('Metti un segno vicino alla cassa: diventa il mezzo.', 'Put a mark near the crate: it becomes the vehicle.') },
              ]}
            />
            <p>
              {l(
                'Funziona così per HMMWV, TOW, TACAN e l\'obice L118 (per sparare con l\'L118 serve Combined Arms). Le casse AMMO, FUEL e BUILD invece non si attivano: servono per costruire.',
                'This works for HMMWV, TOW, TACAN and the L118 howitzer (you need Combined Arms to fire the L118). AMMO, FUEL and BUILD crates are not activated: they are used for building.',
              )}
            </p>
          </>
        ),
      },
    ],
  },

  /* ================================================================ DSCORE */
  {
    id: 'guide-dscore',
    icon: Coins,
    tone: 'amber',
    minutes: 3,
    title: { it: 'DSCORE: i punti fazione', en: 'DSCORE: faction points' },
    summary: {
      it: 'Il salvadanaio della squadra: come si riempie e come si spende.',
      en: 'The team wallet: how it fills up and how it is spent.',
    },
    keywords: 'dscore punti points score economia economy fazione faction soldi money fabbriche factories depositi depots',
    sections: (l) => [
      {
        id: 'cose',
        title: l('In breve', 'In short'),
        body: (
          <>
            <p>
              {l(
                'Il DSCORE tiene il conto dell\'economia di guerra. La fazione BLUE ha un unico saldo di punti, condiviso da tutti i piloti: non sono punti tuoi, sono della squadra. Il nemico ha il suo.',
                'DSCORE keeps track of the war economy. The BLUE side has a single points balance, shared by every pilot: they are not your points, they belong to the team. The enemy has its own.',
              )}
            </p>
            <PointsFlow
              l={l}
              earn={[
                { icon: <Factory />, title: 'Production point', text: l('A ogni riavvio, in base a quanti ne avete.', 'At every restart, based on how many you hold.') },
                { icon: <Boxes />, title: l('Casse consegnate', 'Delivered crates'), text: l('Casse dei production point portate a una base BLUE.', 'Production point crates brought to a BLUE base.') },
                { icon: <ShieldAlert />, title: l('SAM RED distrutti', 'RED SAMs destroyed'), text: l('Abbattere le difese nemiche rende punti.', 'Killing enemy defences pays points.') },
                { icon: <LifeBuoy />, title: l('Piloti recuperati', 'Rescued pilots'), text: <GuideLink to="guide-dcsar">DCSAR</GuideLink> },
              ]}
              spend={[
                { icon: <MapPinned />, title: 'DMAS', text: l('Mezzi, aerei, attacchi.', 'Vehicles, aircraft, strikes.') },
                { icon: <Box />, title: l('Casse', 'Crates'), text: l('5 punti a cassa AMMO, FUEL o BUILD.', '5 points per AMMO, FUEL or BUILD crate.') },
                { icon: <Forklift />, title: l('Ordini logistica', 'Logistics orders'), text: l('Container e casse del negozio.', 'Shop containers and crates.') },
                { icon: <Plane />, title: l('Logistica IA', 'AI logistics'), text: l('Voli CH-47 e C-130.', 'CH-47 and C-130 flights.') },
              ]}
            />
          </>
        ),
      },
      {
        id: 'prezzi',
        title: l('Quanto costano le cose', 'What things cost'),
        body: (
          <>
            <Facts
              items={[
                { value: '5', label: l('cassa AMMO / FUEL / BUILD', 'AMMO / FUEL / BUILD crate'), tone: 'amber' },
                { value: '20', label: l('cassa TRUNKS', 'TRUNKS crate'), tone: 'amber' },
                { value: '30', label: 'Gepard · MANPAD' },
                { value: '50', label: l('TOW, HMMWV, artiglieria…', 'TOW, HMMWV, artillery…') },
                { value: '90', label: 'MBT · LAV-25', tone: 'blue' },
              ]}
            />
            <p>
              {l(
                'Aerei di supporto e Mark Attack hanno un costo che cambia con il bilanciamento: lo vedi nel menu prima di confermare. Tutti i prezzi sono nella guida Mezzi.',
                'Support aircraft and Mark Attacks have a cost that follows the campaign balance: you see it in the menu before confirming. All prices are in the Assets guide.',
              )}
            </p>
            <Callout kind="warn" title={l('Se i punti non bastano', 'If points run short')}>
              {l(
                'La richiesta viene rifiutata e non succede nulla. I punti si pagano quando la cosa arriva davvero: per esempio un ordine logistico si paga al ritiro in gioco, non quando lo crei sul sito.',
                'The request is refused and nothing happens. Points are paid when the thing actually arrives: a logistics order, for example, is paid at pickup in game, not when you create it on the site.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'saldo',
        title: l('Dove vedo il saldo', 'Where to see the balance'),
        body: (
          <p>
            {l(
              'In gioco nella mappa F10. Sul sito lo trovi nella scheda Logistica di un aeroporto (Punti fazione BLUE) e quando ordini un volo di logistica IA (Disponibili … pt).',
              'In game on the F10 map. On the site it is in an airport\'s Logistics tab (BLUE faction points) and when you order an AI logistics flight (Available … pt).',
            )}
          </p>
        ),
      },
      {
        id: 'nemico',
        title: l('Colpire l\'economia nemica', 'Hitting the enemy economy'),
        body: (
          <>
            <p>
              {l(
                'Anche il RED compra unità con i suoi punti. Meno punti ha, meno rinforzi manda. Ecco i bersagli che gli fanno più male:',
                'RED also buys units with its points. The fewer it has, the fewer reinforcements it sends. These are the targets that hurt it most:',
              )}
            </p>
            <Cards
              items={[
                { title: l('Fabbriche', 'Factories'), tone: 'red', icon: <Factory />, children: l('Producono punti RED. Ce ne sono di terra (per l\'esercito) e aeree (per l\'aviazione): almeno una per tipo in ogni regione. Scegli quale colpire: quella di terra frena i rinforzi a terra, quella aerea l\'aviazione nemica.', 'They produce RED points. There are ground ones (for the army) and air ones (for the air force): at least one of each per region. Pick which to hit: the ground one slows ground reinforcements, the air one the enemy air force.') },
                { title: l('Depositi', 'Depots'), tone: 'red', icon: <Warehouse />, children: l('Custodiscono fino al 50% dei punti RED. Distruggerne uno gli fa perdere subito i punti che conteneva.', 'They hold up to 50% of RED points. Destroying one instantly wipes the points it held.') },
                { title: l('Siti SAM', 'SAM sites'), tone: 'red', icon: <ShieldAlert />, children: l('Proteggono il resto e distruggerli rende punti a noi. Occhio: alcuni vengono riparati, ricontrollali.', 'They protect everything else and killing them pays us. Careful: some get repaired, check them again.') },
              ]}
            />
          </>
        ),
      },
    ],
  },

  /* ================================================================ PRODUCTION POINTS */
  {
    id: 'guide-production',
    icon: Factory,
    tone: 'blue',
    minutes: 4,
    title: { it: 'Production Points', en: 'Production Points' },
    summary: {
      it: 'I siti che generano punti: come si prendono, si svuotano e si potenziano.',
      en: 'Sites that make points: how to take, empty and upgrade them.',
    },
    keywords: 'production point pp oil rig piattaforma retrieve preleva scorte stock upgrade livello level casse produzione',
    sections: (l) => [
      {
        id: 'cosa',
        title: l('Cosa sono', 'What they are'),
        body: (
          <>
            <p>
              {l(
                'Sono i punti chiave dell\'economia: chi li controlla guadagna punti a ogni riavvio e accumula casse di produzione. Vanno difesi e conquistati.',
                'They are the key points of the economy: whoever holds them earns points at every restart and piles up production crates. Defend them and take them.',
              )}
            </p>
            <Cards
              items={[
                { title: 'Oil Rig', icon: <Ship />, children: l('Piattaforme in mare. Per prenderle porta almeno un\'unità BLUE (fanteria) sulla piattaforma. Sono sorvegliate da motovedette RED: ripulisci prima l\'area.', 'Offshore platforms. To take one, bring at least one BLUE unit (infantry) onto the rig. RED patrol boats guard them: clear the area first.') },
                { title: l('Production point a terra', 'Ground production points'), icon: <Factory />, children: l('Dighe, raffinerie, miniere, centrali. Difesi da un piccolo avamposto RED. Si costruiscono portando le casse richieste nella zona.', 'Dams, refineries, mines, power plants. Guarded by a small RED outpost. You build them by bringing the required crates into the zone.') },
              ]}
            />
          </>
        ),
      },
      {
        id: 'simbolo',
        title: l('Leggere il simbolo', 'Reading the marker'),
        body: (
          <Figure wide caption={l('Production point BLUE, livello 3, scorte a due terzi, upgrade in corso.', 'BLUE production point, level 3, stock two-thirds full, upgrade running.')}>
            <ProductionPointAnatomy l={l} />
          </Figure>
        ),
      },
      {
        id: 'ciclo',
        title: l('Il ciclo di un production point', 'The production point cycle'),
        body: (
          <>
            <Flow
              steps={[
                { icon: <MapIcon svg={ppIcon('pp-white', 1, 0)} size={40} />, title: l('Costruisci', 'Build'), text: l('Porta le casse AMMO e BUILD richieste nella zona, senza nemici dentro.', 'Bring the required AMMO and BUILD crates into the zone, with no enemies inside.') },
                { icon: <MapIcon svg={ppIcon('pp-blue', 2, 1)} size={40} />, title: l('Produce', 'Produces'), text: l('Punti a ogni riavvio e casse di produzione nelle scorte.', 'Points at every restart and production crates in stock.') },
                { icon: crateIcon(Boxes), title: l('Preleva', 'Retrieve'), text: <>{l('In gioco ', 'In game ')}<Cmd>RETRIEVE 2</Cmd>{l(', sul sito Preleva scorte.', ', on the site Get stock.')}</> },
                { icon: <BaseIcon kind="airport" side="blue" size={30} />, title: l('Consegna', 'Deliver'), text: l('Porta le casse a un aeroporto BLUE: punti per la squadra.', 'Fly the crates to a BLUE airport: points for the team.') },
                { icon: <MapIcon svg={ppIcon('pp-blue', 3, 1, true)} size={40} />, title: 'Upgrade', text: l('Più livello = più scorte.', 'Higher level = more stock.') },
              ]}
            />
          </>
        ),
      },
      {
        id: 'pannello',
        title: l('Il pannello sul sito', 'The panel on the site'),
        body: (
          <>
            <p>
              {l(
                'Clicca un production point sulla mappa (o apri la scheda Punti di Produzione nel pannello di destra).',
                'Click a production point on the map (or open the Production Points tab in the right panel).',
              )}
            </p>
            <Legend
              rows={[
                { key: 'own', icon: <Flag />, name: l('Controllo e stato', 'Owner and status'), text: l('Di chi è e se è Operativo, Da costruire o in Upgrade.', 'Who holds it and whether it is Running, To build or Upgrading.') },
                { key: 'lv', icon: <Rocket />, name: l('Livello', 'Level'), text: l('I pallini pieni sono i livelli raggiunti.', 'Filled dots are the levels reached.') },
                { key: 'st', icon: <Boxes />, name: l('Scorte', 'Stock'), text: l('Casse pronte da prelevare, sul massimo possibile.', 'Crates ready to retrieve, out of the maximum.') },
                { key: 'rq', icon: <Box />, name: l('Casse richieste', 'Requested crates'), text: l('Se è da costruire: quante casse mancano per tipo.', 'If not built yet: how many crates are missing per type.') },
                { key: 'up', icon: <Target />, name: 'Upgrade', text: l('Avvia il passaggio al livello successivo.', 'Starts the move to the next level.') },
                { key: 'gs', icon: <MousePointerClick />, name: l('Preleva scorte', 'Get stock'), text: l('Scegli quante casse, poi clicca sulla mappa entro 500 m dal punto: le casse compaiono lì.', 'Pick how many crates, then click the map within 500 m of the point: the crates appear there.') },
              ]}
            />
          </>
        ),
      },
      {
        id: 'missioni',
        title: l('Missioni collegate', 'Related missions'),
        body: (
          <>
            <Cards
              items={[
                { title: 'PP', icon: <Factory />, children: l('Costruisci un production point. Non serve volare per completarla.', 'Build a production point. No flight needed to complete it.') },
                { title: 'RIG', icon: <Ship />, children: l('Conquista una piattaforma petrolifera.', 'Capture an oil rig.') },
                { title: l('Trasporto cargo', 'Cargo transport'), icon: <Boxes />, children: l('Svuota un production point con almeno 3 casse portandole a un aeroporto BLUE. Il sito ti indica l\'aeroporto più vicino.', 'Empty a production point holding at least 3 crates by flying them to a BLUE airport. The site tells you the nearest airport.') },
              ]}
            />
            <Callout kind="tip">
              {l(
                'Le casse di produzione servono anche per trasformare un\'Advanced Base in LOGI HUB (ne servono 40).',
                'Production crates are also what turns an Advanced Base into a LOGI HUB (it takes 40).',
              )}
            </Callout>
          </>
        ),
      },
    ],
  },

  /* ================================================================ LOGISTICS */
  {
    id: 'guide-logistics',
    icon: Forklift,
    tone: 'amber',
    minutes: 6,
    title: { it: 'Logistica', en: 'Logistics' },
    summary: {
      it: 'Casse, slingload, ordini con codice e voli IA.',
      en: 'Crates, sling loads, coded orders and AI flights.',
    },
    keywords: 'logistica logistics casse crates slingload dlogistics ordine order codice code log c-130 ch-47 container magazzino warehouse',
    sections: (l) => [
      {
        id: 'perche',
        title: l('Perché è importante', 'Why it matters'),
        body: (
          <>
            <p>
              {l(
                'Ogni aeroporto ha un magazzino: le armi che monti sull\'aereo escono da lì. Quando finiscono, finiscono davvero. La logistica tiene pieni i magazzini, costruisce basi e strutture e porta le truppe al fronte.',
                'Every airport has a warehouse: the weapons you load come from it. When they run out, they really run out. Logistics keeps warehouses full, builds bases and structures and brings troops to the front.',
              )}
            </p>
            <Cards
              items={[
                { title: l('Casse e truppe', 'Crates and troops'), icon: <Boxes />, children: l('Le porti tu, in elicottero.', 'You carry them, by helicopter.') },
                { title: l('Ordini con codice', 'Coded orders'), icon: <Forklift />, children: l('Ordini sul sito, ritiri in gioco con LOG.', 'Order on the site, pick up in game with LOG.') },
                { title: l('Logistica IA', 'AI logistics'), icon: <Plane />, children: l('Un aereo IA sposta munizioni tra basi.', 'An AI aircraft moves munitions between bases.') },
              ]}
            />
          </>
        ),
      },
      {
        id: 'casse',
        title: l('Casse e slingload', 'Crates and sling loads'),
        body: (
          <>
            <Figure wide caption={l('Prendi le casse in un aeroporto BLUE, appendile all\'elicottero e lasciale nell\'area di costruzione.', 'Pick up crates at a BLUE airport, hook them under the helicopter and drop them in the build area.')}>
              <SlingDiagram l={l} />
            </Figure>
            <p>
              {l(
                'Le casse si creano dentro un aeroporto BLUE: dal pannello Spawn della base sul sito oppure in gioco con un segno F10 (es. ',
                'Crates are created inside a BLUE airport: from the base\'s Spawn panel on the site or in game with an F10 mark (e.g. ',
              )}
              <Cmd>CRATE AMMO</Cmd>
              {l('). Poi si trasportano in slingload.', '). Then you sling them.')}
            </p>
            <div className="gk-table-wrap">
              <table className="gk-table">
                <thead><tr><th>{l('Cassa', 'Crate')}</th><th>{l('Punti', 'Points')}</th><th>{l('A cosa serve', 'What for')}</th></tr></thead>
                <tbody>
                  <tr><td><span className="gk-tag">AMMO</span> <span className="gk-tag">FUEL</span> <span className="gk-tag">BUILD</span></td><td>5</td><td>{l('Costruire production point e strutture ', 'Building production points and ')}<GuideLink to="guide-dbuild">DBUILD</GuideLink>.</td></tr>
                  <tr><td><span className="gk-tag">TRUNKS</span></td><td>20</td><td>{l('Advanced Base (1) e LOGI HUB (5).', 'Advanced Base (1) and LOGI HUB (5).')}</td></tr>
                  <tr><td><span className="gk-tag">HMMWV</span> <span className="gk-tag">TOW</span> <span className="gk-tag">TACAN</span></td><td>40–50</td><td>{l('Si attivano con ACTIVATE e diventano il mezzo.', 'Unpacked with ACTIVATE into the vehicle.')}</td></tr>
                </tbody>
              </table>
            </div>
          </>
        ),
      },
      {
        id: 'ordini',
        title: l('Ordini con codice (DLOGISTICS)', 'Coded orders (DLOGISTICS)'),
        body: (
          <>
            <p>
              {l(
                'Il negozio Logistica del sito serve a rifornire un aeroporto BLUE di munizioni. Crei l\'ordine sul sito, lo ritiri in gioco con un codice.',
                'The site\'s Logistics shop restocks a BLUE airport with munitions. You create the order on the site and pick it up in game with a code.',
              )}
            </p>
            <Flow
              steps={[
                { icon: <Warehouse />, title: l('Apri la base', 'Open the base'), text: l('Clicca l\'aeroporto BLUE da rifornire → scheda Logistica.', 'Click the BLUE airport to restock → Logistics tab.') },
                { icon: <Boxes />, title: l('Riempi il carrello', 'Fill the cart'), text: l('Scegli container o casse e premi Conferma ordine.', 'Pick containers or crates and press Confirm order.') },
                { icon: <Flag />, title: l('Copia il codice', 'Copy the code'), text: l('6 caratteri, es. A3K9XP.', '6 characters, e.g. A3K9XP.') },
                { icon: <ChatMock text="LOG A3K9XP" />, title: l('Ritira in gioco', 'Pick up in game'), text: l('Nella chat di DCS scrivi LOG e il codice.', 'In DCS chat type LOG and the code.') },
                { icon: <Plane />, title: l('Consegna', 'Deliver'), text: l('Il carico compare a terra: caricalo e portalo alla base dell\'ordine.', 'The cargo appears on the ground: load it and fly it to the order\'s base.') },
              ]}
            />
            <div className="gk-table-wrap">
              <table className="gk-table">
                <thead><tr><th>{l('Tipo', 'Type')}</th><th>{l('Punti', 'Points')}</th><th>{l('Chi lo porta', 'Who carries it')}</th></tr></thead>
                <tbody>
                  <tr><td>Container</td><td>4</td><td>{l('Solo C-130J', 'C-130J only')}</td></tr>
                  <tr><td>Small Container</td><td>2</td><td>{l('Solo C-130J', 'C-130J only')}</td></tr>
                  <tr><td>{l('Cassa', 'Crate')}</td><td>1</td><td>C-130J, CH-47F, UH-1H, Mi-8</td></tr>
                </tbody>
              </table>
            </div>
            <Callout kind="tip">
              {l(
                'Voli in elicottero? Ordina solo casse: i container li porta solo il C-130. Nel pannello di destra, scheda Logistica, scegli il mezzo e vedi subito quali basi hanno ordini compatibili.',
                'Flying a helicopter? Order crates only: containers fit the C-130 only. In the right panel, Logistics tab, pick your aircraft and see which bases have matching orders.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'ia',
        title: l('Logistica IA', 'AI logistics'),
        body: (
          <>
            <p>
              {l(
                'Dalla scheda Logistica puoi far volare un aereo IA che sposta munizioni dal magazzino di una base BLUE a un\'altra. Scegli partenza, arrivo e cosa caricare.',
                'From the Logistics tab you can send an AI aircraft to move munitions from one BLUE base\'s warehouse to another. Pick departure, arrival and what to load.',
              )}
            </p>
            <Cards
              items={[
                { title: 'CH-47F', icon: <Plane />, children: l('Dal livello 12. 50 punti + 0,5 a munizione. Va anche su eliporti e FARP.', 'From level 12. 50 points + 0.5 per munition. Also lands at heliports and FARPs.') },
                { title: 'C-130J', icon: <Plane />, children: l('Dal livello 80. 120 punti + 0,5 a munizione. Solo aeroporti con pista.', 'From level 80. 120 points + 0.5 per munition. Runway airports only.') },
              ]}
            />
            <Callout kind="warn">
              {l(
                'Se l\'aereo viene abbattuto, il carico resta a terra nel punto dello schianto in 15 casse: si possono recuperare in slingload e portare a una base BLUE.',
                'If the aircraft is shot down, the cargo stays at the crash site in 15 crates: they can be slung back to a BLUE base.',
              )}
            </Callout>
          </>
        ),
      },
      {
        id: 'faq',
        title: l('Problemi frequenti', 'Common problems'),
        body: (
          <Faq
            items={[
              { q: l('Il codice LOG non viene accettato', 'The LOG code is refused'), a: l('Controlla di essere sul server HIDC, di aver scritto LOG, uno spazio e il codice. Se l\'ordine non c\'è più sul sito è già stato ritirato. Se i punti BLUE non bastano, riprova più tardi: l\'ordine resta valido.', 'Check you are on the HIDC server and typed LOG, a space and the code. If the order is gone from the site it was already picked up. If BLUE points are short, retry later: the order stays valid.') },
              { q: l('Ho premuto Completa per sbaglio', 'I pressed Complete by mistake'), a: l('L\'ordine è chiuso e il codice non funziona più. Creane uno nuovo. Il ritiro con LOG chiude l\'ordine da solo: Completa non serve.', 'The order is closed and the code no longer works. Create a new one. Picking up with LOG closes the order by itself: Complete is not needed.') },
              { q: l('Ho ordinato un container ma volo in elicottero', 'I ordered a container but fly a helicopter'), a: l('CH-47F, UH-1H e Mi-8 portano solo casse. Modifica l\'ordine lasciando solo casse, o lascia il container a un C-130.', 'CH-47F, UH-1H and Mi-8 carry crates only. Edit the order to crates only, or leave the container to a C-130.') },
              { q: l('Annullare un ordine mi rimborsa?', 'Does cancelling refund me?'), a: l('Non c\'è niente da rimborsare: i punti si pagano solo al ritiro.', 'There is nothing to refund: points are only paid at pickup.') },
            ]}
          />
        ),
      },
    ],
  },

  /* ================================================================ MARK ATTACK */
  {
    id: 'guide-mark-attack',
    icon: Bomb,
    tone: 'red',
    minutes: 3,
    title: { it: 'Mark Attack', en: 'Mark Attack' },
    summary: {
      it: 'Segna un bersaglio e lascia che lo colpisca un bombardiere o un missile.',
      en: 'Mark a target and let a bomber or a missile hit it.',
    },
    keywords: 'mark attack bomb strike cruise ship f-117 b-52 tomahawk attacco attacchi strike',
    sections: (l) => [
      {
        id: 'cose',
        title: l('Cos\'è', 'What it is'),
        body: (
          <>
            <p>
              {l(
                'Un Mark Attack è un attacco a distanza su un punto che scegli tu. Non lo pilota nessuno: segni il bersaglio, parte un aereo o un missile IA e colpisce. Costa punti fazione e ogni tipo si sblocca a un certo livello.',
                'A Mark Attack is a stand-off strike on a spot you choose. Nobody flies it: you mark the target, an AI aircraft or missile goes and hits it. It costs faction points and each type unlocks at a certain level.',
              )}
            </p>
            <Figure wide caption={l('Il segnaposto arancione è il tuo segno, i cerchi sono gli impatti.', 'The orange pin is your mark, the circles are the impacts.')}>
              <MarkAttackPatterns l={l} />
            </Figure>
          </>
        ),
      },
      {
        id: 'tipi',
        title: l('I quattro attacchi', 'The four strikes'),
        body: (
          <div className="gk-table-wrap">
            <table className="gk-table">
              <thead><tr><th>{l('Tipo', 'Type')}</th><th>{l('Chi attacca', 'Who strikes')}</th><th>{l('Effetto', 'Effect')}</th><th>{l('Livello', 'Level')}</th></tr></thead>
              <tbody>
                <tr><td><span className="gk-tag gk-tag--hot">BOMB</span></td><td>F-117</td><td>{l('Una bomba guidata, precisione massima.', 'One guided bomb, pinpoint accuracy.')}</td><td>14</td></tr>
                <tr><td><span className="gk-tag gk-tag--hot">STRIKE</span></td><td>F/A-18</td><td>{l('Missili da crociera da lontano.', 'Cruise missiles from far away.')}</td><td>50</td></tr>
                <tr><td><span className="gk-tag gk-tag--hot">CRUISE</span></td><td>B-52</td><td>{l('Salva di missili, più impatti vicini.', 'Missile salvo, several close impacts.')}</td><td>90</td></tr>
                <tr><td><span className="gk-tag gk-tag--hot">SHIP</span></td><td>{l('Nave · Tomahawk', 'Ship · Tomahawk')}</td><td>{l('Copre l\'area più ampia.', 'Covers the widest area.')}</td><td>110</td></tr>
              </tbody>
            </table>
          </div>
        ),
      },
      {
        id: 'come',
        title: l('Come si fa', 'How to do it'),
        body: (
          <>
            <Flow
              steps={[
                { icon: <Binoculars />, title: l('Trova il bersaglio', 'Find the target'), text: l('Con ricognizione: drone, scout, JSTAR, ELINT.', 'With recon: drone, scout, JSTAR, ELINT.') },
                { icon: <MousePointerClick />, title: l('Segnalo', 'Mark it'), text: l('Tasto destro → MARK ATTACK → tipo. Oppure il segno F10.', 'Right-click → MARK ATTACK → type. Or the F10 mark.') },
                { icon: <Plane />, title: l('Arriva l\'attacco', 'The strike comes'), text: l('L\'aereo IA decolla e vola fino al punto.', 'The AI aircraft takes off and flies to the spot.') },
                { icon: <Target />, title: l('Controlla', 'Check'), text: l('Guarda il risultato e decidi se serve un secondo colpo.', 'Look at the result and decide if a second hit is needed.') },
              ]}
            />
          </>
        ),
      },
    ],
  },

  /* ================================================================ VEHICLES */
  {
    id: 'guide-vehicles',
    icon: Truck,
    tone: 'blue',
    minutes: 5,
    title: { it: 'Mezzi spawnabili', en: 'Spawnable assets' },
    summary: {
      it: 'Tutto quello che puoi chiedere: costo, livello, a cosa serve.',
      en: 'Everything you can request: cost, level, what it does.',
    },
    keywords: 'rifornimento resupply munizioni munitions armi weapons supply heli aim agm gbu mk hydra mezzi veicoli vehicles assets costo cost mbt gepard avenger roland tow hmmwv lav scorpion scimitar firtina atacms gmlrs manpad scout nasams patriot iris tanker cas cap drone elint jstar ewar asw',
    sections: (l, lang) => [
      {
        id: 'catalogo',
        title: l('Catalogo', 'Catalogue'),
        body: (
          <>
            <p>
              {l(
                'Ogni scheda ti dice quanto costa in punti fazione BLUE, da che livello è disponibile e dove si chiede. Il simbolo in alto a destra è come il mezzo appare sulla mappa.',
                'Each card tells you its cost in BLUE faction points, the level it unlocks at and where to request it. The symbol in the top right is how it shows on the map.',
              )}
              {l(' Le strutture da costruire con le casse sono in ', ' Structures you build from crates are in ')}
              <GuideLink to="guide-dbuild">DBUILD</GuideLink>.
            </p>
            <VehicleCatalogView lang={lang} exclude={['dbuild']} />
          </>
        ),
      },
      {
        id: 'rifornimenti',
        title: l('Cosa porta un rifornimento', 'What a resupply brings'),
        body: (
          <>
            <p>
              {l(
                'SUPPLY e HELI SUPPLY riempiono il magazzino dell\'aeroporto in cui metti il segno. HELI SUPPLY porta un solo pacchetto, scelto col codice; SUPPLY via terra li porta tutti.',
                'SUPPLY and HELI SUPPLY fill the warehouse of the airfield you mark. HELI SUPPLY brings one package, picked by its code; the ground SUPPLY brings all of them.',
              )}
            </p>
            <div className="gk-table-wrap">
              <table className="gk-table">
                <thead><tr><th>{l('Codice', 'Code')}</th><th>{l('Pacchetto', 'Package')}</th><th>{l('Armi', 'Weapons')}</th></tr></thead>
                <tbody>
                  {RESUPPLY_PACKAGES.map((row) => (
                    <tr key={row.code}>
                      <td><Cmd>{row.code}</Cmd></td>
                      <td>{l(row.it, row.en)}</td>
                      <td className="gk-table__weapons">{row.weapons.join(' · ')}</td>
                    </tr>
                  ))}
                  <tr>
                    <td><Cmd>SUPPLY</Cmd></td>
                    <td>{l('Convoglio a terra', 'Ground convoy')}</td>
                    <td>{l('Tutto quello sopra, insieme.', 'Everything above, together.')}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        ),
      },
    ],
  },
];

/* Weapons each HELI SUPPLY package restocks (DMAS supply lists). */
const RESUPPLY_PACKAGES = [
  { code: 'H AIR', it: 'Aria-aria', en: 'Air-to-air', weapons: ['AIM-7F', 'AIM-9', 'AIM-9X', 'AIM-120', 'AIM-120C', 'AIM-54C', 'R-27', 'R-73', 'R-77', 'PL-5EII', 'SD-10'] },
  { code: 'H AGM', it: 'Missili e razzi aria-terra', en: 'Air-to-ground missiles and rockets', weapons: ['AGM-65D/H', 'AGM-88', 'AGM-122', 'AGM-154', 'ADM-141A', 'APKWS', 'Kh-29T', 'Kh-58', 'S-8', 'S-13', 'S-24B', 'S-25L', 'S-5', 'LD-10', 'C-701', 'C-802AK', 'CM-802AKG', 'BRM-1'] },
  { code: 'H BOMB', it: 'Bombe', en: 'Bombs', weapons: ['Mk-82', 'Mk-83', 'Mk-84', 'GBU-10', 'GBU-12', 'GBU-16', 'GBU-24', 'GBU-31', 'GBU-38', 'GBU-54', 'CBU-105', 'LS-6', 'GB-6'] },
  { code: 'H HELI', it: 'Elicotteri', en: 'Helicopters', weapons: ['AGM-114', 'Vikhr', 'Ataka', 'Hydra 70', 'Igla', 'R-60', 'FIM-92 (OH-58D)'] },
];

const CORE_BY_ID = Object.fromEntries(CORE_GUIDES.map((guide) => [guide.id, guide]));

/** Guides grouped by topic. The order here is also the reading order (numbers, previous/next). */
export const GUIDE_CATEGORIES = [
  {
    id: 'start',
    title: { it: 'Per iniziare', en: 'Getting started' },
    summary: {
      it: 'Cos\'è la campagna, come si usa il sito e come si legge la mappa. Se sei nuovo, parti da qui.',
      en: 'What the campaign is, how to use the site and how to read the map. New here? Start with these.',
    },
    guides: [CORE_BY_ID['guide-start'], SITE_GUIDE, CORE_BY_ID['guide-map']],
  },
  {
    id: 'economy',
    title: { it: 'Basi ed economia', en: 'Bases and economy' },
    summary: {
      it: 'Le basi BLUE, i punti fazione e le risorse che tengono in piedi lo sforzo bellico.',
      en: 'BLUE bases, faction points and the resources that keep the war effort going.',
    },
    guides: [CORE_BY_ID['guide-bases'], CORE_BY_ID['guide-dscore'], CORE_BY_ID['guide-production'], CORE_BY_ID['guide-logistics']],
  },
  {
    id: 'ops',
    title: { it: 'Operazioni', en: 'Operations' },
    summary: {
      it: 'Rinforzi, costruzioni, attacchi, recuperi e intelligence: cosa puoi fare in volo e dal sito.',
      en: 'Reinforcements, building, strikes, rescues and intelligence: what you can do in the air and from the site.',
    },
    guides: [CORE_BY_ID['guide-dmas'], DBUILD_GUIDE, CORE_BY_ID['guide-mark-attack'], DCSAR_GUIDE, DINTEL_GUIDE],
  },
  {
    id: 'reference',
    title: { it: 'Riferimento', en: 'Reference' },
    summary: {
      it: 'Il catalogo completo di quello che puoi chiedere, con costi e livelli.',
      en: 'The full catalogue of what you can request, with costs and levels.',
    },
    guides: [CORE_BY_ID['guide-vehicles']],
  },
];

export const GUIDES = GUIDE_CATEGORIES.flatMap((category) => category.guides);

export const GUIDES_BY_ID = Object.fromEntries(GUIDES.map((guide) => [guide.id, guide]));

export function isGuideId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(GUIDES_BY_ID, id);
}
