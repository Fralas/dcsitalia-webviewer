/**
 * Guides on the site itself and on the field systems: DBUILD (building with crates), DCSAR (rescuing pilots) and
 * DINTEL (intelligence). Same shape as the guides in guides.jsx, which puts them in reading order.
 */
import {
  Activity,
  Binoculars,
  BookOpen,
  Boxes,
  CalendarSync,
  Factory,
  Flag,
  Forklift,
  Globe,
  Hammer,
  Languages,
  LifeBuoy,
  Map as MapIconLucide,
  MapPinned,
  Medal,
  MousePointerClick,
  Plane,
  Radar,
  Radio,
  Satellite,
  ScanEye,
  Search,
  Ship,
  Target,
  TowerControl,
  Truck,
  UserRound,
  Vote,
} from 'lucide-react';
import { buildDbuildMarkerSvg } from '../map/mapMarkerSvgs';
import { BaseIcon, Callout, Cards, Cmd, Figure, Flow, GuideLink, Legend, MapIcon } from './GuideKit';
import { CsarDiagram, F10MarkMock, SpyOpDiagram } from './GuideDiagrams';
import VehicleCatalogView from './VehicleCatalogView';

const crateIcon = (Icon) => <Icon color="#f59e0b" strokeWidth={2.3} size={26} />;

/* ================================================================ SITE */
export const SITE_GUIDE = {
  id: 'guide-site',
  icon: Globe,
  tone: 'blue',
  minutes: 4,
  title: { it: 'Usare il sito', en: 'Using the website' },
  summary: {
    it: 'Dove trovi le cose: menu, mappa, pannelli, votazioni e profilo.',
    en: 'Where things are: menu, map, panels, votes and profile.',
  },
  keywords: 'sito website menu barra header profilo profile changelog lingua language filtri filters ricerca search live feed pannello panel votazione vote regione region atc grado rank',
  sections: (l) => [
    {
      id: 'menu',
      title: l('La barra in alto', 'The top bar'),
      body: (
        <>
          <Legend
            list
            rows={[
              { key: 'logo', icon: <Flag />, name: 'DCS ITALIA', text: l('Il logo riporta alla pagina iniziale.', 'The logo takes you back to the home page.') },
              { key: 'camp', icon: <MapIconLucide />, name: l('Campagne', 'Campaigns'), text: l('HIDC - MODERN SYRIA apre la mappa della campagna. Quelle con COMING SOON non sono ancora attive.', 'HIDC - MODERN SYRIA opens the campaign map. The ones marked COMING SOON are not live yet.') },
              { key: 'lang', icon: <Languages />, name: 'IT / EN', text: l('Cambia la lingua del sito.', 'Switches the site language.') },
              { key: 'log', icon: <CalendarSync />, name: 'Changelog', text: l('Le novità del sito e della campagna, aggiornamento per aggiornamento.', 'What changed on the site and in the campaign, update by update.') },
              { key: 'wiki', icon: <BookOpen />, name: 'Wiki', text: l('Queste guide e gli articoli della community.', 'These guides and the community articles.') },
              { key: 'atc', icon: <TowerControl />, name: 'ATC Strips', text: l('Le strip dei controllori di volo. La vede solo chi ha il ruolo ATC.', 'Air traffic controller strips. Only people with the ATC role see it.') },
              { key: 'user', icon: <UserRound />, name: l('Accedi / il tuo nome', 'Log in / your name'), text: l('Login con Discord. Da qui apri il tuo profilo e la pagina privacy.', 'Discord login. From here you open your profile and the privacy page.') },
            ]}
          />
          <Callout kind="info">
            {l('Per creare l\'account e collegare DCS segui ', 'To create your account and link DCS follow ')}
            <GuideLink to="guide-start">{l('Primi passi', 'Getting started')}</GuideLink>.
          </Callout>
        </>
      ),
    },
    {
      id: 'mappa',
      title: l('Muoversi sulla mappa', 'Getting around the map'),
      body: (
        <>
          <Cards
            items={[
              { title: l('Click', 'Click'), icon: <MousePointerClick />, children: l('Su una base, una zona, un production point o un pilota: si apre il suo pannello.', 'On a base, a zone, a production point or a pilot: its panel opens.') },
              { title: l('Tasto destro', 'Right-click'), icon: <MapPinned />, children: <>{l('Apre il menu per chiedere rinforzi in quel punto: ', 'Opens the menu to request support at that spot: ')}<GuideLink to="guide-dmas">DMAS</GuideLink>.</> },
              { title: 'Zoom', icon: <Search />, children: l('Strade, zone e unità compaiono man mano che zoomi. Le cose importanti, come le zone sotto attacco, si vedono sempre.', 'Roads, zones and units appear as you zoom in. Important things, like zones under attack, are always shown.') },
            ]}
          />
          <p>
            {l(
              'Cosa vuol dire ogni simbolo lo trovi in ',
              'What every symbol means is in ',
            )}
            <GuideLink to="guide-map">{l('Leggere la mappa', 'Reading the map')}</GuideLink>.
          </p>
        </>
      ),
    },
    {
      id: 'filtri',
      title: l('Ricerca e filtri', 'Search and filters'),
      body: (
        <Legend
          list
          rows={[
            { key: 'f7', icon: <Search />, name: l('Ricerca', 'Search'), text: l('La barra in alto trova basi, zone, missioni, munizioni e guide. Scegli un risultato e la mappa ci va.', 'The bar at the top finds bases, zones, missions, munitions and guides. Pick a result and the map goes there.') },
            { key: 'f1', icon: <Forklift />, name: l('Logistica', 'Logistics'), text: l('Mostra casse, piloti da recuperare e production point.', 'Shows crates, pilots to rescue and production points.') },
            { key: 'f2', icon: <Ship />, name: l('Navi', 'Ships'), text: l('Mostra le navi.', 'Shows ships.') },
            { key: 'f3', icon: <Plane />, name: l('Aerei', 'Aircraft'), text: l('Mostra il traffico aereo.', 'Shows air traffic.') },
            { key: 'f4', icon: <Binoculars />, name: l('Nemici a terra', 'Enemy ground'), text: l('Unità RED avvistate, convogli, SAM trovati da ELINT.', 'Spotted RED units, convoys, SAMs found by ELINT.') },
            { key: 'f5', icon: <Truck />, name: l('Unità BLUE', 'BLUE units'), text: l('Le nostre unità a terra.', 'Our ground units.') },
            { key: 'f6', icon: <Satellite />, name: l('Satellite', 'Satellite'), text: l('Cambia lo sfondo in vista satellitare.', 'Switches to the satellite basemap.') },
          ]}
        />
      ),
    },
    {
      id: 'pannello',
      title: l('Il pannello di destra', 'The right panel'),
      body: (
        <>
          <p>
            {l(
              'In alto c\'è il Live Feed: quello che succede nella campagna in tempo reale (zone prese, convogli, costruzioni, spawn, piloti da recuperare). Sotto ci sono tre schede:',
              'At the top is the Live Feed: what happens in the campaign in real time (zones taken, convoys, builds, spawns, pilots to rescue). Below it there are three tabs:',
            )}
          </p>
          <Cards
            items={[
              { title: l('Missione', 'Mission'), icon: <Target />, children: <>{l('Le missioni aperte. Filtra per aereo o elicottero e per distanza in NM, poi accetta. ', 'Open missions. Filter by plane or helicopter and by distance in NM, then accept. ')}<GuideLink to="guide-start">{l('Le missioni', 'Missions')}</GuideLink></> },
              { title: l('Logistica', 'Logistics'), icon: <Forklift />, children: <>{l('Ordini di rifornimento e voli IA. ', 'Supply orders and AI flights. ')}<GuideLink to="guide-logistics">{l('Logistica', 'Logistics')}</GuideLink></> },
              { title: l('Punti di Produzione', 'Production Points'), icon: <Factory />, children: <>{l('Dove ci sono casse da prelevare. ', 'Where there are crates to pick up. ')}<GuideLink to="guide-production">Production Points</GuideLink></> },
            ]}
          />
          <Callout kind="tip">
            {l(
              'Live Feed e schede si richiudono ognuno con la sua freccia, per lasciare più spazio alla mappa.',
              'The Live Feed and the tabs each fold away with their own arrow, to leave more room for the map.',
            )}
          </Callout>
        </>
      ),
    },
    {
      id: 'regione',
      title: l('Regione attiva e votazioni', 'Active region and votes'),
      body: (
        <>
          <p>
            {l(
              'Il pannello Campagna mostra la regione attiva (dove si combatte adesso) e la base da cui si attacca. Sulla mappa le regioni hanno il loro nome, es. Region 05. Quando si cambia obiettivo, decidono i piloti con un voto.',
              'The Campaign panel shows the active region (where the fighting is now) and the base the attack starts from. On the map each region has its name, e.g. Region 05. When it is time to change target, pilots decide with a vote.',
            )}
          </p>
          <Flow
            steps={[
              { icon: <Vote />, title: l('Si apre il voto', 'A vote opens'), text: l('Da solo quando la regione è conquistata, oppure lo avvia un pilota dal livello 10.', 'By itself when the region is taken, or a pilot from level 10 starts one.') },
              { icon: <MapIconLucide />, title: l('Tutti votano', 'Everyone votes'), text: l('Scegli la regione da attaccare e da dove partire. Si vota anche su Discord.', 'Pick the region to attack and where to start from. You can vote on Discord too.') },
              { icon: <Flag />, title: l('Si chiude', 'It closes'), text: l('Alla scadenza vince la scelta più votata. Se i voti sono troppo pochi il voto viene prorogato.', 'When time is up the most voted choice wins. With too few votes it gets extended.') },
            ]}
          />
          <Callout kind="info">
            {l(
              'Per votare serve essere loggati, avere DCS collegato e un livello minimo: se ti manca qualcosa, il pannello te lo dice.',
              'To vote you must be logged in, have DCS linked and a minimum level: if something is missing, the panel tells you.',
            )}
          </Callout>
        </>
      ),
    },
    {
      id: 'profilo',
      title: l('Il tuo profilo', 'Your profile'),
      body: (
        <>
          <p>{l('Dal menu col tuo nome, in alto a destra. Dentro trovi:', 'From the menu with your name, top right. Inside you find:')}</p>
          <Cards
            items={[
              { title: l('Grado e livello', 'Rank and level'), icon: <Medal />, children: l('Il tuo grado, gli XP e la Roadmap sblocchi: cosa arriva ai prossimi livelli.', 'Your rank, XP and the Unlock roadmap: what comes at the next levels.') },
              { title: l('Statistiche', 'Stats'), icon: <Activity />, children: l('Combattimento e Supporto, ore di volo, velivoli usati, dove voli e appontaggi (Greenieboard).', 'Combat and Support, flight hours, aircraft flown, where you fly and carrier traps (Greenieboard).') },
              { title: l('Storico', 'History'), icon: <BookOpen />, children: l('Diario di volo, ultime sortite, record personali e storico missioni.', 'Logbook, latest sorties, personal records and mission history.') },
            ]}
          />
        </>
      ),
    },
  ],
};

/* ================================================================ DBUILD */
export const DBUILD_GUIDE = {
  id: 'guide-dbuild',
  icon: Hammer,
  tone: 'amber',
  minutes: 4,
  title: { it: 'DBUILD: costruire sul campo', en: 'DBUILD: building in the field' },
  summary: {
    it: 'FARP, radar, SAM e artiglieria costruiti con le casse, proprio dove servono.',
    en: 'FARPs, radars, SAMs and artillery built from crates, right where you need them.',
  },
  keywords: 'dbuild build costruire costruzione farp ewr nasams rapier l118 mortar mortaio dismantle smontare cantiere bozza draft casse crates fumo smoke',
  sections: (l, lang) => [
    {
      id: 'cose',
      title: l('Cos\'è', 'What it is'),
      body: (
        <>
          <p>
            {l(
              'Con DBUILD i giocatori costruiscono strutture fisse fuori dagli aeroporti: una FARP vicino al fronte per gli elicotteri, un radar, una batteria SAM, un pezzo d\'artiglieria. Il materiale sono le casse AMMO, FUEL e BUILD, e ogni cassa costa 5 punti fazione: il prezzo di una struttura è la somma delle sue casse.',
              'With DBUILD players build fixed structures outside airports: a FARP near the front for helicopters, a radar, a SAM battery, an artillery piece. The material is AMMO, FUEL and BUILD crates, and each crate costs 5 faction points: a structure\'s price is the sum of its crates.',
            )}
          </p>
        </>
      ),
    },
    {
      id: 'strutture',
      title: l('Cosa puoi costruire', 'What you can build'),
      body: (
        <>
          <p>{l('Su ogni scheda: le casse che servono, il costo totale e a cosa serve.', 'Each card shows the crates needed, the total cost and what it does.')}</p>
          <VehicleCatalogView lang={lang} only={['dbuild']} />
        </>
      ),
    },
    {
      id: 'gioco',
      title: l('In gioco: casse e segno F10', 'In game: crates and F10 mark'),
      body: (
        <>
          <Flow
            steps={[
              { icon: crateIcon(Boxes), title: l('Prendi le casse', 'Get the crates'), text: <>{l('In un aeroporto BLUE (es. ', 'At a BLUE airport (e.g. ')}<Cmd>CRATE AMMO</Cmd>{l('). Come trasportarle: ', '). How to carry them: ')}<GuideLink to="guide-logistics">{l('Logistica', 'Logistics')}</GuideLink>.</> },
              { icon: <MapPinned />, title: l('Lasciale sul posto', 'Drop them on site'), text: l('Tutte entro 80 m dal punto in cui vuoi la struttura.', 'All within 80 m of where you want the structure.') },
              { icon: <MapPinned />, title: l('Metti il segno', 'Place the mark'), text: <>{l('Nella mappa F10, sul punto, con il codice della struttura: ', 'On the F10 map, on the spot, with the structure code: ')}<Cmd>FARP BUILD</Cmd>.</> },
              { icon: <MapIcon svg={buildDbuildMarkerSvg('farp', 'built')} size={40} />, title: l('Costruita', 'Built'), text: l('Le casse spariscono e arriva il messaggio di conferma.', 'The crates disappear and a confirmation message comes in.') },
            ]}
          />
          <Callout kind="tip" title={l('Puoi anche fare al contrario', 'You can also do it the other way round')}>
            {l(
              'Metti prima il segno e poi porta le casse: il cantiere resta in attesa, si ricontrolla ogni minuto e si completa da solo appena le casse bastano.',
              'Place the mark first and bring the crates later: the build site waits, checks again every minute and completes by itself as soon as there are enough crates.',
            )}
          </Callout>
        </>
      ),
    },
    {
      id: 'comandi',
      title: l('Comandi in game', 'In-game commands'),
      body: (
        <div className="gk-table-wrap">
          <table className="gk-table gk-table--cmds">
            <thead><tr><th>{l('Comando', 'Command')}</th><th>{l('Cosa fa', 'What it does')}</th></tr></thead>
            <tbody>
              <tr className="gk-table__group"><td colSpan={2}>{l('Segno F10 dentro un aeroporto BLUE', 'F10 mark inside a BLUE airport')}</td></tr>
              <tr><td><Cmd>CRATE AMMO</Cmd> <Cmd>CRATE FUEL</Cmd> <Cmd>CRATE BUILD</Cmd></td><td>{l('Fa comparire una cassa da caricare (5 punti).', 'Spawns a crate to load (5 points).')}</td></tr>
              <tr className="gk-table__group"><td colSpan={2}>{l('Segno F10 sul punto da costruire, casse entro 80 m', 'F10 mark on the build spot, crates within 80 m')}</td></tr>
              <tr><td><Cmd>FARP BUILD</Cmd></td><td>{l('Base avanzata per elicotteri.', 'Forward base for helicopters.')}</td></tr>
              <tr><td><Cmd>EWR BUILD</Cmd></td><td>{l('Radar di scoperta.', 'Early warning radar.')}</td></tr>
              <tr><td><Cmd>NASAMS BUILD</Cmd></td><td>{l('Batteria SAM a medio raggio.', 'Medium-range SAM battery.')}</td></tr>
              <tr><td><Cmd>RAPIER BUILD</Cmd></td><td>{l('SAM a corto raggio.', 'Short-range SAM.')}</td></tr>
              <tr><td><Cmd>L118 BUILD</Cmd></td><td>{l('Obice.', 'Howitzer.')}</td></tr>
              <tr><td><Cmd>MORTAR BUILD</Cmd></td><td>{l('Mortaio.', 'Mortar.')}</td></tr>
              <tr className="gk-table__group"><td colSpan={2}>{l('Segno F10 entro 180 m dalla struttura', 'F10 mark within 180 m of the structure')}</td></tr>
              <tr><td><Cmd>FARP DISMANTLE</Cmd></td><td>{l('Smonta e restituisce le casse. Vale anche per RAPIER, NASAMS, L118 e MORTAR, non per l\'EWR.', 'Dismantles it and gives the crates back. Also works for RAPIER, NASAMS, L118 and MORTAR, not the EWR.')}</td></tr>
              <tr className="gk-table__group"><td colSpan={2}>{l('Menu radio F10', 'F10 radio menu')}</td></tr>
              <tr><td><Cmd>DBUILD SMOKE</Cmd></td><td>{l('Fumo arancione sui cantieri non finiti, al massimo ogni 5 minuti.', 'Orange smoke on unfinished build sites, at most every 5 minutes.')}</td></tr>
            </tbody>
          </table>
        </div>
      ),
    },
    {
      id: 'sito',
      title: l('Dal sito: bozza e conferma', 'On the site: draft and confirm'),
      body: (
        <>
          <Flow
            steps={[
              { title: l('Scegli la struttura', 'Pick the structure'), text: l('Tasto destro sulla mappa → DBUILD: compare una bozza grigia nel punto cliccato.', 'Map right-click → DBUILD: a grey draft appears where you clicked.') },
              { title: l('Controlla il pannello', 'Check the panel'), text: l('Casse richieste per tipo (consegnate/servono) e costo stimato.', 'Crates needed by type (delivered/required) and estimated cost.') },
              { title: l('Conferma', 'Confirm'), text: l('Serve il login. La bozza diventa un cantiere vero. Annulla la cancella.', 'You must be logged in. The draft becomes a real build site. Cancel deletes it.') },
              { title: l('Porta le casse', 'Bring the crates'), text: l('Entro 80 m: la barra si riempie a ogni consegna.', 'Within 80 m: the bar fills with every delivery.') },
            ]}
          />
        </>
      ),
    },
    {
      id: 'legenda',
      title: l('Legenda simboli', 'Symbol legend'),
      body: (
        <Legend
          columns={3}
          rows={[
            { key: 'd', icon: <MapIcon svg={buildDbuildMarkerSvg('nasams', 'draft')} size={38} />, name: l('Bozza', 'Draft'), text: l('Grigia: piazzata, non ancora confermata.', 'Grey: placed, not confirmed yet.') },
            { key: 'a', icon: <MapIcon svg={buildDbuildMarkerSvg('ewr', 'active', 2)} size={38} />, name: l('Cantiere', 'Build site'), text: l('Barra arancione: casse arrivate finora.', 'Amber bar: crates delivered so far.') },
            { key: 'b', icon: <MapIcon svg={buildDbuildMarkerSvg('farp', 'built')} size={38} />, name: l('Costruita', 'Built'), text: l('Barra piena blu: la struttura c\'è.', 'Full blue bar: the structure is up.') },
          ]}
        />
      ),
    },
  ],
};

/* ================================================================ DCSAR */
export const DCSAR_GUIDE = {
  id: 'guide-dcsar',
  icon: LifeBuoy,
  tone: 'green',
  minutes: 4,
  title: { it: 'DCSAR: recuperare i piloti', en: 'DCSAR: rescuing pilots' },
  summary: {
    it: 'Quando un pilota BLUE si lancia, un elicottero può riportarlo a casa e fare punti.',
    en: 'When a BLUE pilot ejects, a helicopter can bring them home and earn points.',
  },
  keywords: 'dcsar csar rescue recupero salvataggio pilota pilot abbattuto downed eiezione eject elicottero helicopter adf beacon fumo smoke flare tarawa',
  sections: (l) => [
    {
      id: 'cose',
      title: l('Cos\'è', 'What it is'),
      body: (
        <>
          <p>
            {l(
              'Quando un pilota BLUE si lancia col paracadute, a terra resta un pilota da recuperare (a meno che non sia caduto dentro un aeroporto BLUE). Un elicottero va a prenderlo e lo riporta in una base: la squadra guadagna punti, tanti più quanto più lontano era.',
              'When a BLUE pilot ejects, a pilot to rescue stays on the ground (unless they landed inside a BLUE airport). A helicopter picks them up and brings them back to a base: the team earns points, more the farther away they were.',
            )}
          </p>
          <Figure wide caption={l('Cerchio CSAR in F10, il pilota al centro, il volo di ritorno verso un aeroporto BLUE.', 'CSAR circle on F10, the pilot in the middle, the flight back to a BLUE airport.')}>
            <CsarDiagram l={l} />
          </Figure>
        </>
      ),
    },
    {
      id: 'elicotteri',
      title: l('Chi può recuperare', 'Who can rescue'),
      body: (
        <>
          <p className="gk-cmd-row">
            <Cmd>UH-1H</Cmd><Cmd>CH-47F</Cmd><Cmd>Mi-8MTV2</Cmd><Cmd>Mi-24P</Cmd>
          </p>
          <p>
            {l(
              'Solo questi elicotteri BLUE hanno il menu radio CSAR MISSION e possono caricare il pilota.',
              'Only these BLUE helicopters get the CSAR MISSION radio menu and can load the pilot.',
            )}
          </p>
        </>
      ),
    },
    {
      id: 'trovare',
      title: l('Trovare il pilota', 'Finding the pilot'),
      body: (
        <>
          <p>{l('Nel menu radio F10 trovi CSAR MISSION, con una voce per ogni pilota in attesa.', 'In the F10 radio menu you find CSAR MISSION, with one entry per waiting pilot.')}</p>
          <Legend
            list
            rows={[
              { key: 'all', icon: <Radio />, name: 'View All', text: l('Tutti i piloti in attesa: coordinate, frequenza ADF, distanza da te, stato.', 'Every waiting pilot: coordinates, ADF frequency, distance from you, status.') },
              { key: 'adf', icon: <Radar />, name: 'ADF', text: l('Ogni pilota ha un radiofaro tra 200 e 400 kHz: sintonizza l\'ADF e seguilo.', 'Each pilot has a beacon between 200 and 400 kHz: tune your ADF and follow it.') },
              { key: 'smk', icon: <MapPinned />, name: 'Require Smoke / Flare', text: l('Quando sei vicino: fumo blu o razzo verde sulla posizione del pilota.', 'When you are close: blue smoke or a green flare on the pilot.') },
            ]}
          />
        </>
      ),
    },
    {
      id: 'recupero',
      title: l('Il recupero', 'The rescue'),
      body: (
        <>
          <Flow
            steps={[
              { icon: <Plane />, title: l('Vola al cerchio', 'Fly to the circle'), text: l('Con le coordinate o seguendo l\'ADF.', 'Using the coordinates or the ADF.') },
              { icon: <MapPinned />, title: l('Atterra vicino', 'Land close'), text: l('A poche decine di metri dal pilota: corre e sale a bordo. In F10 compare RESCUE IN PROGRESS.', 'A few dozen metres from the pilot: they run over and climb aboard. F10 shows RESCUE IN PROGRESS.') },
              { icon: <BaseIcon kind="airport" side="blue" size={30} />, title: l('Riportalo', 'Bring them back'), text: l('Atterra in un aeroporto BLUE (entro 2 km) o sulla TARAWA e fallo scendere.', 'Land at a BLUE airport (within 2 km) or on the TARAWA and let them off.') },
              { icon: <LifeBuoy />, title: l('Recuperato', 'Rescued'), text: l('Messaggio "pilot rescued" e punti alla squadra.', '"Pilot rescued" message and points for the team.') },
            ]}
          />
          <Callout kind="warn" title={l('Guerriglia nelle regioni RED', 'Guerrillas in RED regions')}>
            {l(
              'Se il pilota è caduto in una regione RED, sul bordo del cerchio compare una squadra di guerriglia. Avvicinati con calma o fatti scortare.',
              'If the pilot came down in a RED region, a guerrilla squad appears on the edge of the circle. Approach carefully or bring an escort.',
            )}
          </Callout>
          <Callout kind="info" title={l('Un po\' di pazienza in aeroporto', 'A little patience at the airport')}>
            {l(
              'Negli aeroporti il recupero viene controllato ogni 10 minuti: dopo averlo fatto scendere il messaggio può tardare. Sulla TARAWA invece è quasi immediato.',
              'At airports the rescue is checked every 10 minutes: after letting them off the message may take a while. On the TARAWA it is almost instant.',
            )}
          </Callout>
        </>
      ),
    },
  ],
};

/* ================================================================ DINTEL */
export const DINTEL_GUIDE = {
  id: 'guide-dintel',
  icon: ScanEye,
  tone: 'blue',
  minutes: 4,
  title: { it: 'DINTEL: intelligence', en: 'DINTEL: intelligence' },
  summary: {
    it: 'Scoprire il nemico: ricognizione, spie che rivelano fabbriche e depositi, il drone col laser.',
    en: 'Finding the enemy: recon, spies that reveal factories and depots, the lasing drone.',
  },
  keywords: 'dintel intel intelligence spia spy ricognizione recon scout fabbrica factory deposito depot drone laser lase codice code elint jstar segno scout !!',
  sections: (l) => [
    {
      id: 'nebbia',
      title: l('Il nemico non si vede da solo', 'The enemy does not show itself'),
      body: (
        <>
          <p>
            {l(
              'Sulla mappa compare solo quello che qualcuno ha scoperto. Le unità RED a terra si vedono quando le avvista un HMMWV, uno SCOUT, un DRONE o un JSTAR; i SAM li trova l\'ELINT. Fabbriche e depositi restano nascosti finché non li rivela un\'operazione spia.',
              'The map only shows what someone has found. RED ground units show up when an HMMWV, a SCOUT, a DRONE or a JSTAR spots them; SAMs are found by ELINT. Factories and depots stay hidden until a spy operation reveals them.',
            )}
          </p>
          <Cards
            items={[
              { title: l('Ricognizione', 'Recon'), icon: <Binoculars />, children: <>{l('Mezzi e aerei che vedono il nemico. Costi e livelli in ', 'Vehicles and aircraft that spot the enemy. Costs and levels in ')}<GuideLink to="guide-vehicles">{l('Mezzi spawnabili', 'Spawnable assets')}</GuideLink>.</> },
              { title: l('Operazione spia', 'Spy operation'), icon: <UserRound />, children: l('Rivela una fabbrica o un deposito nemico di una regione.', 'Reveals an enemy factory or depot in a region.') },
              { title: l('Drone col laser', 'Lasing drone'), icon: <Target />, children: l('Illumina i bersagli per le tue bombe a guida laser.', 'Lights up targets for your laser-guided bombs.') },
            ]}
          />
        </>
      ),
    },
    {
      id: 'spia',
      title: l('L\'operazione spia', 'The spy operation'),
      body: (
        <>
          <p>
            {l(
              'Fabbriche e depositi sono gli obiettivi che fanno più male all\'economia nemica (vedi ',
              'Factories and depots are the targets that hurt the enemy economy most (see ',
            )}
            <GuideLink to="guide-dscore">DSCORE</GuideLink>
            {l('). Prima però bisogna sapere dove sono: lo scopre una spia che vai a prendere in elicottero.', '). But first you need to know where they are: a spy you fetch by helicopter finds out.')}
          </p>
          <Figure wide caption={l('La spia aspetta nel cerchio azzurro. Portala in un aeroporto BLUE e un obiettivo della regione viene rivelato.', 'The spy waits in the cyan circle. Fly them to a BLUE airport and one target in the region gets revealed.')}>
            <SpyOpDiagram l={l} />
          </Figure>
          <Flow
            steps={[
              { icon: <MapPinned />, title: <Cmd>DINTEL 05</Cmd>, text: l('Segno F10 con DINTEL e il numero della regione (sulla mappa del sito: Region 05).', 'F10 mark with DINTEL and the region number (on the site map: Region 05).') },
              { icon: <MapPinned />, title: l('Vai al cerchio', 'Go to the circle'), text: l('In un punto a caso della regione compare un cerchio azzurro di 300 m.', 'A 300 m cyan circle appears at a random spot in the region.') },
              { icon: <UserRound />, title: l('Arriva la spia', 'The spy shows up'), text: l('Quando un\'unità BLUE entra nel cerchio, la spia (SPY) compare lì vicino. Atterra: sale a bordo.', 'When a BLUE unit enters the circle, the spy (SPY) appears nearby. Land: they climb aboard.') },
              { icon: <BaseIcon kind="airport" side="blue" size={30} />, title: l('Portala a casa', 'Bring them home'), text: l('Atterra in un aeroporto BLUE (entro 3 km) e falla scendere.', 'Land at a BLUE airport (within 3 km) and let them off.') },
              { icon: <Factory />, title: l('Obiettivo rivelato', 'Target revealed'), text: l('In F10 compare una fabbrica (arancione) o un deposito (nero). Diventa grigio quando è distrutto.', 'A factory (orange) or a depot (black) appears in F10. It turns grey when destroyed.') },
            ]}
          />
          <Callout kind="warn" title={l('Una sola operazione alla volta', 'One operation at a time')}>
            {l(
              'Un nuovo segno DINTEL annulla quella in corso, spia compresa. Mettetevi d\'accordo prima di lanciarne un\'altra.',
              'A new DINTEL mark cancels the running one, spy included. Agree with the others before starting another.',
            )}
          </Callout>
          <Callout kind="info">
            {l(
              'Se la regione non ha fabbriche o depositi l\'operazione non parte. Se sono già tutti rivelati o distrutti, la consegna va a buon fine ma non c\'è niente di nuovo da scoprire.',
              'If the region has no factories or depots the operation does not start. If they are all already revealed or destroyed, the delivery works but there is nothing new to find.',
            )}
          </Callout>
        </>
      ),
    },
    {
      id: 'drone',
      title: l('Il drone col laser', 'The lasing drone'),
      body: (
        <>
          <p>
            {l(
              'Quando un DRONE chiesto col DMAS è in zona, nel menu radio F10 compare DINTEL DRONE. Il drone illumina col laser i bersagli che vede entro 20 km dalla sua orbita: prima le difese a corto raggio (SHORAD), poi la contraerea (AAA), poi il resto, comprese fabbriche e depositi rivelati.',
              'When a DRONE requested through the DMAS is on station, DINTEL DRONE appears in the F10 radio menu. The drone lases the targets it sees within 20 km of its orbit: short-range air defences (SHORAD) first, then anti-aircraft guns (AAA), then the rest, revealed factories and depots included.',
            )}
          </p>
          <h3>{l('Comanda il drone tramite Radio Menù', 'Control the drone from the radio menu')}</h3>
          <Legend
            list
            rows={[
              { key: 'on', icon: <Target />, name: 'Laser ON / OFF', text: l('Accende o spegne il laser. Il codice è 1688.', 'Turns the laser on or off. The code is 1688.') },
              { key: 'nx', icon: <Search />, name: 'Next Target', text: l('Passa al bersaglio successivo.', 'Moves to the next target.') },
              { key: 'st', icon: <Radio />, name: 'Status', text: l('Drone in posizione, laser, codice e bersaglio attuale.', 'Drone on station, laser, code and current target.') },
            ]}
          />
          <Callout kind="tip">
            {l(
              'In F10 il bersaglio illuminato ha un cerchio verde di 100 m. Imposta 1688 sulle bombe a guida laser e sgancia.',
              'On F10 the lased target has a 100 m green circle. Set 1688 on your laser-guided bombs and release.',
            )}
          </Callout>
        </>
      ),
    },
    {
      id: 'scout',
      title: l('Segni scout', 'Scout marks'),
      body: (
        <>
          <p>
            {l('Hai visto qualcosa che gli altri devono sapere? Metti un segno F10 che inizia con ', 'Spotted something the others should know about? Put an F10 mark starting with ')}
            <Cmd>!!</Cmd>
            {l(' seguito dal testo, per esempio ', ' followed by your text, for example ')}
            <Cmd>!! BASE NEMICA</Cmd>
            {l('. Il segno viene sostituito da uno permanente che resta anche dopo il riavvio.', '. The mark is replaced by a permanent one that survives restarts.')}
          </p>
          <F10MarkMock text="!! SA-11 QUI" caption={l('Un segno scout sulla mappa F10', 'A scout mark on the F10 map')} />
        </>
      ),
    },
  ],
};

