import { useEffect, useState } from 'react';
import { Check, Clock, Loader2, Users, X } from 'lucide-react';
import { t } from '../../utils/locale';

/**
 * HIDC missions in the operations panel "Missione" tab (backend services/hidcMissions.js):
 * the pilot's mission in progress with its 2 h countdown, and the missions they can accept.
 */

export const HIDC_MISSION_FILTERS = ['CAP', 'SEAD', 'DEAD', 'CAS', 'LOGISTICS', 'ADVBASE', 'HUB', 'BOARD'];
const RESULT_VISIBLE_MS = 15 * 60 * 1000;

/** Advanced Base / LOGI HUB construction: the place is an airbase, zoneId is its name. */
export function isBuildMission(type) {
  return type === 'ADVBASE' || type === 'HUB';
}

/** Boarding of an unknown DNAVAL merchant ship: zoneId is the ship group name, lat/lon follow the ship. */
export function isBoardMission(type) {
  return type === 'BOARD';
}

export function missionTypeLabel(type) {
  if (isBuildMission(type)) return t(`map.rightPanel.ops.missions.buildType.${type}`);
  if (isBoardMission(type)) return t('map.rightPanel.ops.missions.boardShort');
  return type === 'LOGISTICS' ? t('map.rightPanel.ops.missions.logisticsShort') : type;
}

function zoneNumber(zoneId) {
  const match = String(zoneId || '').match(/\d+/);
  return match ? match[0] : String(zoneId || '?');
}

/** "Zona 113", or for CAP the area: "Regione 21 + 32" (active RED region + BLUE attack region). */
export function placeLabel(entry) {
  if (isBuildMission(entry?.type)) return entry.code ? `${entry.zoneId} (${entry.code})` : entry.zoneId;
  if (isBoardMission(entry?.type)) {
    const match = String(entry.zoneId || '').match(/CIVSHIP_(\d+)/i);
    return t('map.rightPanel.ops.missions.shipName', { number: match ? match[1] : '?' });
  }
  if (entry?.type === 'CAP') {
    const regions = (entry.regions && entry.regions.length > 0 ? entry.regions : [entry.zoneId])
      .map((region) => String(Number(zoneNumber(region)) || zoneNumber(region)));
    return t('map.rightPanel.ops.missions.capArea', { regions: regions.join(' + ') });
  }
  return t('map.rightPanel.ops.zone', { number: zoneNumber(entry?.zoneId) });
}

/** CAP missions cover regions, not a zone: nothing to select on the map. */
function selectPlace(entry, onSelectZone) {
  if (entry?.type !== 'CAP') onSelectZone?.(entry?.zoneId);
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatHours(minutes) {
  const m = Number(minutes) || 120;
  return m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function useNow(enabled) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return now;
}

/** Row name with the type in front, no separate tag: "SEAD - Zona 125", "CAP - Regione 21 + 32". */
export function missionTitle(entry) {
  return `${missionTypeLabel(entry?.type)} - ${placeLabel(entry)}`;
}

/** Mission in progress (pinned at the top of the list). */
export function HidcActiveMission({ assignment, busy, onAbandon, onSelectZone }) {
  const now = useNow(true);
  const remaining = assignment.expiresAt - now;
  const share = Math.max(0, Math.min(1, remaining / Math.max(1, assignment.expiresAt - assignment.acceptedAt)));
  return (
    <div
      className={`map-ops-section__row hidc-mission hidc-mission--active${assignment.awaitingFlight ? ' is-awaiting' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => selectPlace(assignment, onSelectZone)}
      onKeyDown={(event) => { if (event.key === 'Enter') selectPlace(assignment, onSelectZone); }}
    >
      <div className="hidc-mission__head">
        <span className="map-ops-section__row-title">{missionTitle(assignment)}</span>
        <span className="hidc-mission__timer">
          <Clock strokeWidth={2.4} aria-hidden="true" />
          {formatCountdown(remaining)}
        </span>
      </div>
      <p className="hidc-mission__desc">
        {assignment.type === 'CAP'
          ? t('map.rightPanel.ops.missions.capProgress', {
            done: Math.min(assignment.capMinutes ?? 0, assignment.capRequiredMin ?? 30),
            required: assignment.capRequiredMin ?? 30,
          })
          : isBuildMission(assignment.type) && remaining <= 0 && !assignment.awaitingFlight
            ? t('map.rightPanel.ops.missions.buildChecking')
          : assignment.awaitingFlight
            ? t('map.rightPanel.ops.missions.awaitingFlight')
            : t(`map.rightPanel.ops.missions.desc.${assignment.type}`)}
      </p>
      <div className="hidc-mission__foot">
        <span className="hidc-mission__reward">
          {t('map.rightPanel.ops.missions.inProgress')}
          <span className="hidc-mission__sep">·</span>
          <strong>+{assignment.xp} XP</strong>
        </span>
        <button
          type="button"
          className="hidc-mission__link"
          disabled={busy}
          onClick={(event) => { event.stopPropagation(); onAbandon?.(assignment); }}
        >
          {busy ? <Loader2 className="spin" strokeWidth={2.4} /> : t('map.rightPanel.ops.missions.abandonShort')}
        </button>
      </div>
      <span className="hidc-mission__progress" aria-hidden="true">
        <span style={{ width: `${share * 100}%` }} />
      </span>
    </div>
  );
}

/** Outcome of the pilot's last mission, shown for a few minutes after it closed. */
export function HidcMissionResult({ entry }) {
  const now = useNow(false);
  if (!entry?.closedAt || now - entry.closedAt > RESULT_VISIBLE_MS || entry.status === 'abandoned') return null;
  const key = isBuildMission(entry.type)
    ? ({ completed: 'buildCompleted', cancelled: 'buildCancelled' }[entry.status] || 'buildExpired')
    : isBoardMission(entry.type)
    ? ({ completed: 'boardCompleted', cancelled: 'boardCancelled' }[entry.status]
      || (entry.reason === 'no-flight' ? 'boardExpiredNoFlight' : 'boardExpired'))
    : entry.type === 'CAP'
    ? (entry.status === 'completed' ? 'capCompleted' : 'capFailed')
    : entry.status === 'expired' && entry.reason === 'no-flight' ? 'expiredNoFlight' : entry.status;
  const resultClass = entry.status === 'failed' ? 'expired' : entry.status;
  return (
    <div className={`hidc-mission-result hidc-mission-result--${resultClass}`}>
      {entry.status === 'completed' ? <Check strokeWidth={2.6} aria-hidden="true" /> : <X strokeWidth={2.6} aria-hidden="true" />}
      <span>
        {t(`map.rightPanel.ops.missions.result.${key}`, {
          type: missionTypeLabel(entry.type),
          number: zoneNumber(entry.zoneId),
          place: placeLabel(entry),
          xp: entry.xp,
          required: entry.capRequiredMin ?? 30,
        })}
      </span>
    </div>
  );
}

/** A mission the pilot can accept. */
export function HidcMissionRow({ mission, distance, durationMin, canAccept, blockedReason, busy, onAccept, onSelectZone }) {
  const pilots = mission.pilots.length;
  return (
    <div
      className={`map-ops-section__row hidc-mission${mission.mine ? ' is-mine' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => selectPlace(mission, onSelectZone)}
      onKeyDown={(event) => { if (event.key === 'Enter') selectPlace(mission, onSelectZone); }}
    >
      <div className="hidc-mission__head">
        <span className="map-ops-section__row-title">{missionTitle(mission)}</span>
        {distance && <span className="map-ops-section__row-meta">{distance}</span>}
        {pilots > 0 && (
          <span className="hidc-mission__pilots" title={mission.pilots.join(', ')}>
            <Users strokeWidth={2.4} aria-hidden="true" />
            {pilots}
          </span>
        )}
      </div>
      <p className="hidc-mission__desc">{t(`map.rightPanel.ops.missions.desc.${mission.type}`)}</p>
      <div className="hidc-mission__foot">
        <span className="hidc-mission__reward">
          <strong>+{mission.xp} XP</strong>
          <span className="hidc-mission__sep">·</span>
          <Clock strokeWidth={2.4} aria-hidden="true" />
          {formatHours(mission.durationMin ?? durationMin)}
        </span>
        {!mission.mine && (
          <button
            type="button"
            className="hidc-mission__accept"
            disabled={!canAccept || busy}
            title={canAccept ? undefined : blockedReason}
            onClick={(event) => { event.stopPropagation(); onAccept?.(mission); }}
          >
            {busy ? <Loader2 className="spin" strokeWidth={2.4} /> : t('map.rightPanel.ops.missions.accept')}
          </button>
        )}
      </div>
    </div>
  );
}
