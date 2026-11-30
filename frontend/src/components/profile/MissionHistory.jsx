import { missionTypeLabel, placeLabel } from '../map/HidcMissionRows';

const dateTime = (ms) => (ms ? new Date(ms).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null);

// Everything closed without success (expired, failed, abandoned, cancelled) is "Fallito".
function outcome(status) {
  if (status === 'completed') return { label: 'Successo', cls: 'is-ok' };
  if (status === 'active') return { label: 'In corso', cls: 'is-active' };
  return { label: 'Fallito', cls: 'is-failed' };
}

function title(entry) {
  if (entry.ppId) return `Trasporto cargo - ${entry.ppName}`;
  return `${missionTypeLabel(entry.type)} - ${placeLabel(entry)}`;
}

/** Missions accepted by the pilot on the site: in progress first, then newest first. */
export default function MissionHistory({ missions }) {
  if (missions.length === 0) return <p className="profile__empty">Nessuna missione accettata finora.</p>;
  return (
    <ul className="pf-missions" tabIndex={0} aria-label="Storico missioni">
      {missions.map((entry) => {
        const tag = outcome(entry.status);
        return (
          <li key={entry.id}>
            <span className="pf-sorties__body">
              <span className="pf-sorties__type">{title(entry)}</span>
              <span className="pf-sorties__sub">{dateTime(entry.acceptedAt)}</span>
            </span>
            <span className="pf-missions__xp">{entry.status === 'completed' ? `+${entry.xp} XP` : ''}</span>
            <span className={`pf-missions__tag ${tag.cls}`}>{tag.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
