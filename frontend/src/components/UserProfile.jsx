import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, Pencil, Trash2, Upload } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useUser } from '../contexts/UserContext';
import * as api from '../services/api';
import InlineError from './InlineError';
import PatchViewer from './PatchViewer';
import PilotHero, { AccountFooter } from './profile/PilotHero';
import CombatRecord from './profile/CombatRecord';
import SupportRecord from './profile/SupportRecord';
import AwardsGrid from './profile/AwardsGrid';
import UnlockRoadmap from './profile/UnlockRoadmap';
import {
  AircraftTable, FlightHours, KpiStrip, MonthlyTrend, Section, TheatreSplit, TrapsRecord,
} from './profile/StatsCharts';
import { getPilotRank } from '../config/pilotRanks';
import useHidcPilot from '../utils/useHidcPilot';
import { loadSeenAwards, rememberAwardKeys } from '../utils/achievementSeen';
import MissionHistory from './profile/MissionHistory';
import { ActivityCalendar, PersonalRecords, RecentSorties } from './profile/PilotHistory';
import './UserProfile.css';
import './profile/ProfilePage.css';

function normalizeUserName(value, fallback = '') {
  const trimmed = String(value || '').trim();
  if (trimmed) return trimmed;
  return String(fallback || '').trim();
}

const ACHIEVEMENTS_REFRESH_INTERVAL_MS = 15000;
const STANDINGS_LIMIT = 10;

/** Top rows of a standings list, plus the viewer's own row (after a gap) when it falls outside. */
function standingsRows(entries, selfIndex) {
  const rows = entries.slice(0, STANDINGS_LIMIT).map((entry, index) => ({ entry, index }));
  if (selfIndex >= STANDINGS_LIMIT) {
    rows.push({ gap: true });
    rows.push({ entry: entries[selfIndex], index: selfIndex });
  }
  return rows;
}

function getAchievementAwardKey(achievement) {
  const awardId = String(achievement?.awardId || '').trim();
  if (awardId) return `award:${awardId}`;

  const achievementId = String(achievement?.achievementId || '').trim();
  const awardedAt = Number(achievement?.awardedAt || 0);
  const achievementName = String(achievement?.name || '').trim();
  return `fallback:${achievementId}:${awardedAt}:${achievementName}`;
}

export default function UserProfile() {
  const { user } = useUser();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [catalog, setCatalog] = useState([]);
  const [userAchievements, setUserAchievements] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [guildMembers, setGuildMembers] = useState([]);
  const [guildMembersLoading, setGuildMembersLoading] = useState(false);
  const [guildMembersError, setGuildMembersError] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedAssignIds, setSelectedAssignIds] = useState([]);

  const [newAchievementName, setNewAchievementName] = useState('');
  const [newAchievementDescription, setNewAchievementDescription] = useState('');
  const [newAchievementImageUrl, setNewAchievementImageUrl] = useState('');
  const [newAchievementImageName, setNewAchievementImageName] = useState('');
  const [creatingAchievement, setCreatingAchievement] = useState(false);
  const [createStatus, setCreateStatus] = useState('');

  const [assignAchievementId, setAssignAchievementId] = useState('');
  const [assigningAchievement, setAssigningAchievement] = useState(false);
  const [assignStatus, setAssignStatus] = useState('');
  const [managementOpen, setManagementOpen] = useState(false);  const [opsMode, setOpsMode] = useState('assign');

  const [editAchievementId, setEditAchievementId] = useState('');
  const [editAchievementName, setEditAchievementName] = useState('');
  const [editAchievementDescription, setEditAchievementDescription] = useState('');
  const [editAchievementImageUrl, setEditAchievementImageUrl] = useState('');
  const [editAchievementImageName, setEditAchievementImageName] = useState('');
  const [editingAchievement, setEditingAchievement] = useState(false);
  const [deletingAchievement, setDeletingAchievement] = useState(false);
  const [editStatus, setEditStatus] = useState('');
  const [patchViewerAchievement, setPatchViewerAchievement] = useState(null);
  const [pendingAchievementClaims, setPendingAchievementClaims] = useState([]);
  const [awardsReady, setAwardsReady] = useState(false);
  const hasInitialAwardsSnapshotRef = useRef(false);
  const knownAwardKeysRef = useRef(new Set());
  const fetchInFlightRef = useRef(false);
  const patchViewerOpenRef = useRef(false);
  const awardsReadyForUserRef = useRef(null);

  const pilot = useHidcPilot(user?.id);
  const [boardTab, setBoardTab] = useState('pilots');
  const canManageAchievements = Boolean(user?.canEditWiki);
  const displayName = user?.globalName || user?.username || '';
  const avatarUrl = user?.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null;

  const fetchAchievementData = useCallback(async ({ background = false } = {}) => {
    if (!user?.id || fetchInFlightRef.current) return;
    fetchInFlightRef.current = true;
    if (!background) {
      setLoading(true);
      setError('');
    }
    try {
      const [catalogResponse, userAchievementsResponse, leaderboardResponse] = await Promise.all([
        api.getAchievementsCatalog(),
        api.getUserAchievements(user.id),
        api.getAchievementsLeaderboard(50),
      ]);
      setCatalog(Array.isArray(catalogResponse?.achievements) ? catalogResponse.achievements : []);
      setUserAchievements(Array.isArray(userAchievementsResponse?.achievements) ? userAchievementsResponse.achievements : []);
      setLeaderboard(Array.isArray(leaderboardResponse?.leaderboard) ? leaderboardResponse.leaderboard : []);
      awardsReadyForUserRef.current = user.id;
      setAwardsReady(true);
    } catch (requestError) {
      if (!background) {
        setError(requestError?.message || 'Errore durante il caricamento dei riconoscimenti.');
      }
    } finally {
      fetchInFlightRef.current = false;
      if (!background) {
        setLoading(false);
      }
    }
  }, [user?.id]);

  useEffect(() => {
    fetchAchievementData();
  }, [fetchAchievementData]);

  useEffect(() => {
    if (!user?.id) return undefined;
    const intervalId = window.setInterval(() => {
      if (patchViewerOpenRef.current) return;
      fetchAchievementData({ background: true });
    }, ACHIEVEMENTS_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [fetchAchievementData, user?.id]);

  useEffect(() => {
    if (!canManageAchievements || !managementOpen) return undefined;
    let cancelled = false;
    setGuildMembersLoading(true);
    setGuildMembersError('');
    api.getDiscordGuildMembers()
      .then((response) => {
        if (cancelled) return;
        setGuildMembers(Array.isArray(response?.members) ? response.members : []);
      })
      .catch((requestError) => {
        if (cancelled) return;
        setGuildMembers([]);
        setGuildMembersError(requestError?.message || 'Impossibile caricare i membri Discord.');
      })
      .finally(() => {
        if (!cancelled) setGuildMembersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canManageAchievements, managementOpen]);

  useEffect(() => {
    if (assignAchievementId) return;
    if (catalog.length > 0) {
      setAssignAchievementId(String(catalog[0].id));
    }
  }, [assignAchievementId, catalog]);

  useEffect(() => {
    if (editAchievementId) return;
    if (catalog.length > 0) {
      setEditAchievementId(String(catalog[0].id));
    }
  }, [editAchievementId, catalog]);

  useEffect(() => {
    const selectedId = String(editAchievementId || '').trim();
    const selected = catalog.find((entry) => String(entry?.id || '') === selectedId);
    if (!selected) {
      setEditAchievementName('');
      setEditAchievementDescription('');
      setEditAchievementImageUrl('');
      setEditAchievementImageName('');
      return;
    }

    setEditAchievementName(String(selected.name || ''));
    setEditAchievementDescription(String(selected.description || ''));
    setEditAchievementImageUrl(String(selected.imageUrl || ''));
    setEditAchievementImageName('');
  }, [editAchievementId, catalog]);

  useEffect(() => {
    patchViewerOpenRef.current = Boolean(patchViewerAchievement);
  }, [patchViewerAchievement]);

  useEffect(() => {
    hasInitialAwardsSnapshotRef.current = false;
    knownAwardKeysRef.current = new Set();
    setPendingAchievementClaims([]);
    setAwardsReady(false);
    awardsReadyForUserRef.current = null;
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !awardsReady || awardsReadyForUserRef.current !== user.id) return;

    const achievements = Array.isArray(userAchievements) ? userAchievements : [];
    const currentKeys = new Set(achievements.map((achievement) => getAchievementAwardKey(achievement)));
    const stored = loadSeenAwards(user.id);

    if (!hasInitialAwardsSnapshotRef.current) {
      if (!stored.seeded) {
        knownAwardKeysRef.current = rememberAwardKeys(user.id, currentKeys);
      } else {
        knownAwardKeysRef.current = new Set(stored.keys);
        const unseen = achievements.filter((achievement) => {
          const key = getAchievementAwardKey(achievement);
          return Boolean(key) && !stored.keys.has(key);
        });
        if (unseen.length > 0) {
          const sortedUnlocked = [...unseen].sort(
            (a, b) => (Number(b?.awardedAt) || 0) - (Number(a?.awardedAt) || 0),
          );
          setPendingAchievementClaims(sortedUnlocked);
          unseen.forEach((achievement) => {
            knownAwardKeysRef.current.add(getAchievementAwardKey(achievement));
          });
        }
      }
      hasInitialAwardsSnapshotRef.current = true;
      return;
    }

    const justUnlocked = achievements.filter((achievement) => {
      const key = getAchievementAwardKey(achievement);
      return key && !knownAwardKeysRef.current.has(key);
    });
    justUnlocked.forEach((achievement) => {
      knownAwardKeysRef.current.add(getAchievementAwardKey(achievement));
    });

    if (justUnlocked.length === 0) return;

    const sortedUnlocked = [...justUnlocked].sort(
      (a, b) => (Number(b?.awardedAt) || 0) - (Number(a?.awardedAt) || 0),
    );
    setPendingAchievementClaims((prev) => {
      const existing = new Set(prev.map((entry) => getAchievementAwardKey(entry)));
      const additions = sortedUnlocked.filter((entry) => {
        const key = getAchievementAwardKey(entry);
        if (existing.has(key)) return false;
        existing.add(key);
        return true;
      });
      if (additions.length === 0) return prev;
      return [...additions, ...prev];
    });
  }, [awardsReady, user?.id, userAchievements]);

  const rememberSeenAward = (achievement) => {
    if (!user?.id) return;
    const key = getAchievementAwardKey(achievement);
    if (!key) return;
    knownAwardKeysRef.current.add(key);
    rememberAwardKeys(user.id, [key]);
  };

  const openPatchViewer = (achievement) => {
    const imageUrl = String(achievement?.imageUrl || '').trim();
    if (!imageUrl) return false;
    rememberSeenAward(achievement);
    setPatchViewerAchievement({
      name: String(achievement?.name || 'Achievement'),
      description: String(achievement?.description || '').trim(),
      imageUrl,
    });
    return true;
  };

  const closePatchViewer = useCallback(() => {
    setPatchViewerAchievement(null);
  }, []);

  const pendingClaim = pendingAchievementClaims[0] || null;

  const handleClaimAchievement = () => {
    if (!pendingClaim) return;
    openPatchViewer(pendingClaim);
    setPendingAchievementClaims((prev) => prev.slice(1));
  };

  if (!user) {
    return (
      <div className="profile pf">
        <div className="profile__gate">
          <p className="profile__gate-kicker">Profilo</p>
          <p>Accedi con Discord per vedere il profilo.</p>
        </div>
      </div>
    );
  }

  const pilotLeaderboard = pilot.leaderboard || [];
  const ownPilotIndex = pilotLeaderboard.findIndex((entry) => String(entry?.discordId || '') === String(user?.id || ''));
  const pilotLinked = Boolean(pilot.profile?.linked);
  const combat = pilot.profile?.combat;
  const botConnected = Boolean(combat);
  const ownPatchIndex = leaderboard.findIndex((entry) => String(entry?.userId || '') === String(user?.id || ''));

  const handleCreateAchievement = async (event) => {
    event.preventDefault();
    setCreateStatus('');
    const name = String(newAchievementName || '').trim();
    const description = String(newAchievementDescription || '').trim();
    const imageUrl = String(newAchievementImageUrl || '').trim();

    if (!name || !description || !imageUrl) {
      setCreateStatus('Nome, descrizione e immagine sono obbligatori.');
      return;
    }

    setCreatingAchievement(true);
    try {
      const response = await api.createAchievement({ name, description, imageUrl });
      const created = response?.achievement;
      setCreateStatus('Achievement creato con successo.');
      setNewAchievementName('');
      setNewAchievementDescription('');
      setNewAchievementImageUrl('');
      setNewAchievementImageName('');
      if (created?.id) {
        setAssignAchievementId(String(created.id));
        setEditAchievementId(String(created.id));
      }
      await fetchAchievementData();
    } catch (requestError) {
      setCreateStatus(requestError?.message || 'Impossibile creare il nuovo achievement.');
    } finally {
      setCreatingAchievement(false);
    }
  };

  const handleImageFilePick = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        setNewAchievementImageUrl(result);
        setNewAchievementImageName(file.name);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleEditImageFilePick = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        setEditAchievementImageUrl(result);
        setEditAchievementImageName(file.name);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleAssignAchievement = async (event) => {
    event.preventDefault();
    setAssignStatus('');

    const targetAchievementId = String(assignAchievementId || '').trim();
    const selectedIds = selectedAssignIds.map((id) => String(id || '').trim()).filter(Boolean);
    if (!targetAchievementId || selectedIds.length === 0) {
      setAssignStatus('Seleziona una patch e almeno un pilota.');
      return;
    }

    const membersById = new Map(guildMembers.map((entry) => [String(entry.id), entry]));
    const recipients = selectedIds.map((id) => {
      const member = membersById.get(id);
      return {
        userId: id,
        userName: normalizeUserName(member?.name || member?.username, id),
      };
    });

    setAssigningAchievement(true);
    try {
      const result = await api.assignAchievement({
        achievementId: targetAchievementId,
        recipients,
      });
      const assignedCount = Array.isArray(result?.assigned) ? result.assigned.length : 0;
      const skippedCount = Array.isArray(result?.skipped) ? result.skipped.length : 0;
      if (assignedCount === 0 && skippedCount > 0) {
        setAssignStatus('Nessuna nuova assegnazione: i piloti selezionati hanno già questa patch.');
      } else if (skippedCount > 0) {
        setAssignStatus(`Assegnata a ${assignedCount} pilota/i. ${skippedCount} già in possesso.`);
      } else {
        setAssignStatus(`Assegnata a ${assignedCount} pilota/i.`);
      }
      setSelectedAssignIds([]);
      await fetchAchievementData();
    } catch (requestError) {
      setAssignStatus(requestError?.message || 'Impossibile assegnare l achievement.');
    } finally {
      setAssigningAchievement(false);
    }
  };

  const handleUpdateAchievement = async (event) => {
    event.preventDefault();
    setEditStatus('');

    const targetAchievementId = String(editAchievementId || '').trim();
    const name = String(editAchievementName || '').trim();
    const description = String(editAchievementDescription || '').trim();
    const imageUrl = String(editAchievementImageUrl || '').trim();

    if (!targetAchievementId || !name || !description || !imageUrl) {
      setEditStatus('ID, nome, descrizione e immagine sono obbligatori.');
      return;
    }

    setEditingAchievement(true);
    try {
      const response = await api.updateAchievement(targetAchievementId, {
        name,
        description,
        imageUrl,
      });
      const updated = response?.achievement;
      setEditStatus('Achievement aggiornato con successo.');
      if (updated?.id) {
        const updatedId = String(updated.id);
        setAssignAchievementId(updatedId);
        setEditAchievementId(updatedId);
      }
      await fetchAchievementData();
    } catch (requestError) {
      setEditStatus(requestError?.message || 'Impossibile aggiornare l achievement.');
    } finally {
      setEditingAchievement(false);
    }
  };

  const handleDeleteAchievement = async () => {
    setEditStatus('');
    const targetAchievementId = String(editAchievementId || '').trim();
    if (!targetAchievementId) {
      setEditStatus('Seleziona un achievement da eliminare.');
      return;
    }

    const selected = catalog.find((entry) => String(entry?.id || '') === targetAchievementId);
    const selectedName = String(selected?.name || targetAchievementId);
    const confirmed = window.confirm(`Confermi eliminazione achievement "${selectedName}"?`);
    if (!confirmed) return;

    setDeletingAchievement(true);
    try {
      const response = await api.deleteAchievement(targetAchievementId);
      const removedAwards = Number(response?.removedAwards || 0);
      setEditStatus(removedAwards > 0
        ? `Achievement eliminato. Rimossi ${removedAwards} riconoscimenti assegnati.`
        : 'Achievement eliminato con successo.');
      setEditAchievementId('');
      setAssignAchievementId('');
      await fetchAchievementData();
    } catch (requestError) {
      setEditStatus(requestError?.message || 'Impossibile eliminare l achievement.');
    } finally {
      setDeletingAchievement(false);
    }
  };

  const toggleAssignMember = (memberId) => {
    const id = String(memberId || '').trim();
    if (!id) return;
    setSelectedAssignIds((prev) => (
      prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]
    ));
  };

  const memberQuery = String(memberSearch || '').trim().toLowerCase();
  const visibleMembers = guildMembers.filter((entry) => {
    if (!memberQuery) return true;
    const name = String(entry?.name || '').toLowerCase();
    const username = String(entry?.username || '').toLowerCase();
    const id = String(entry?.id || '');
    return name.includes(memberQuery) || username.includes(memberQuery) || id.includes(memberQuery);
  });
  const visibleMemberIds = visibleMembers.map((entry) => String(entry.id));
  const allVisibleSelected = visibleMemberIds.length > 0
    && visibleMemberIds.every((id) => selectedAssignIds.includes(id));

  const cargo = pilot.profile?.cargo;
  const hasDiary = pilotLinked && (botConnected || Number(cargo?.bestKm) > 0);

  // DCSSB_MOCK only: pad the patch grid with catalog / sample patches to preview the 3x3 and its expansion.
  let shownAchievements = userAchievements;
  if (pilot.profile?.mock && userAchievements.length < 14) {
    const owned = new Set(userAchievements.map((a) => String(a.achievementId)));
    const pad = catalog.filter((c) => !owned.has(String(c.id))).map((c) => ({
      achievementId: c.id, name: c.name, description: c.description, imageUrl: c.imageUrl,
    }));
    while (userAchievements.length + pad.length < 14) pad.push({ achievementId: `sample-${pad.length}`, name: `Patch di prova ${pad.length + 1}`, imageUrl: '' });
    shownAchievements = [
      ...userAchievements,
      ...pad.slice(0, 14 - userAchievements.length).map((a, i) => ({ ...a, awardId: `mock-${a.achievementId}`, awardedAt: Date.now() - (i + 1) * 6 * 86400000 })),
    ];
  }

  return (
    <div className="profile pf">
      <div className={pilotLinked ? 'pf-top pf-top--split' : 'pf-top'}>
        <PilotHero
          user={user}
          displayName={displayName}
          avatarUrl={avatarUrl}
          pilot={pilot}
        />
        {pilotLinked && <KpiStrip profile={pilot.profile} boardPosition={ownPilotIndex >= 0 ? ownPilotIndex + 1 : null} />}
      </div>

      {pilot.profile?.unlocks?.length > 0 && (
        <UnlockRoadmap
          unlocks={pilot.profile.unlocks}
          level={pilot.profile.level?.level}
          linked={pilotLinked}
        />
      )}

      {pilotLinked && pilot.profile && !botConnected && (
        <p className="profile-msg pf-bot-notice">
          Combattimento, attività, ultime sortite, velivoli e rifornimenti in volo arrivano da DCSServerBot:
          compariranno quando il sito sarà collegato al bot.
        </p>
      )}

      {pilotLinked && combat?.monthly && (
        <Section title="Andamento">
          <MonthlyTrend monthly={combat.monthly} />
        </Section>
      )}

      {pilotLinked && botConnected && (
        <Section title="Attività">
          <div className="pf-grid-3 pf-grid-3--flush pf-activity">
            <ActivityCalendar activity={combat.activity} linked={pilotLinked} available={botConnected} />
            <FlightHours hours={combat.hours} />
            <TheatreSplit theatres={combat.theatres} />
          </div>
        </Section>
      )}

      <CombatRecord combat={combat} linked={pilotLinked} />

      {pilotLinked && botConnected && combat.aircraft?.length > 0 && (
        <Section title="Velivoli">
          <AircraftTable aircraft={combat.aircraft} />
        </Section>
      )}

      {pilotLinked && <TrapsRecord traps={combat?.traps} />}

      <SupportRecord
        linked={pilotLinked}
        cargo={cargo}
        refueling={combat?.refueling}
        botConnected={botConnected}
      />

      {hasDiary && (
        <Section title="Diario di volo">
          <div className="pf-grid-2">
            <RecentSorties sorties={combat?.sorties} linked={pilotLinked} available={botConnected} />
            <PersonalRecords records={combat?.records} cargo={cargo} linked={pilotLinked} available={botConnected} />
          </div>
        </Section>
      )}

      {pilotLinked && pilot.profile?.missionHistory && (
        <Section title="Storico missioni">
          <MissionHistory missions={pilot.profile.missionHistory} />
        </Section>
      )}

      <div className="pf-section pf-grid-2 pf-awards-row">
        <div className="pf-panel">
          <div className="profile__section-head">
            <h2 className="profile__section-title">Riconoscimenti</h2>
            <span className="pf-hint">{shownAchievements.length} patch</span>
          </div>
          {loading && (
            <div className="profile__status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Caricamento
            </div>
          )}
          <InlineError message={error} className="mb-3" />
          {shownAchievements.length === 0 && !loading ? (
            <p className="profile__empty">Nessuna patch assegnata.</p>
          ) : (
            <AwardsGrid
              achievements={shownAchievements}
              onSeen={rememberSeenAward}
            />
          )}
        </div>

        <div className="pf-panel">
          <div className="profile__section-head">
            <h2 className="profile__section-title">Classifica</h2>
            <span className="pf-hint">{boardTab === 'pilots' ? 'Livello' : 'Patch'}</span>
          </div>
          <div className="profile-ops__tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={boardTab === 'pilots'}
              className={`profile-ops__tab${boardTab === 'pilots' ? ' is-active' : ''}`}
              onClick={() => setBoardTab('pilots')}
            >
              Piloti
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={boardTab === 'patches'}
              className={`profile-ops__tab${boardTab === 'patches' ? ' is-active' : ''}`}
              onClick={() => setBoardTab('patches')}
            >
              Patch
            </button>
          </div>

          {boardTab === 'pilots' && (
            pilotLeaderboard.length === 0 ? (
              <p className="profile__empty">Nessun pilota collegato.</p>
            ) : (
              <div className="profile__standings-list">
                {standingsRows(pilotLeaderboard, ownPilotIndex).map(({ entry, index, gap }) => {
                  if (gap) return <div key="gap" className="pf-standings-gap" aria-hidden="true">···</div>;
                  const isSelf = String(entry?.discordId || '') === String(user?.id || '');
                  const rank = getPilotRank(entry?.level);
                  return (
                    <div key={entry.discordId || index} className={`profile__standings-row pf-standings-row${isSelf ? ' is-self' : ''}`}>
                      <span className={`profile__standings-pos${index < 3 ? ' is-top' : ''}`}>{index + 1}</span>
                      <span className="pf-standings-who">
                        <span className="profile__standings-name">{isSelf ? `${entry.name} · tu` : entry.name}</span>
                        <span className="pf-standings-rank">{rank.fullName}</span>
                      </span>
                      <span className="profile__standings-count">{rank.level}</span>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {boardTab === 'patches' && (
            leaderboard.length === 0 ? (
              <p className="profile__empty">Nessun dato.</p>
            ) : (
              <div className="profile__standings-list">
                {standingsRows(leaderboard, ownPatchIndex).map(({ entry, gap }) => {
                  if (gap) return <div key="gap" className="pf-standings-gap" aria-hidden="true">···</div>;
                  const isSelf = String(entry?.userId || '') === String(user?.id || '');
                  const rowName = normalizeUserName(entry?.displayName, entry?.userId);
                  const position = Number(entry?.position || 0);
                  return (
                    <div
                      key={`${entry?.userId || 'user'}-${entry?.position || 0}`}
                      className={`profile__standings-row${isSelf ? ' is-self' : ''}`}
                    >
                      <span className={`profile__standings-pos${position > 0 && position <= 3 ? ' is-top' : ''}`}>
                        {entry?.position || '—'}
                      </span>
                      <span className="profile__standings-name">{isSelf ? `${rowName} · tu` : rowName}</span>
                      <span className="profile__standings-count">{entry?.achievementCount || 0}</span>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>


          {canManageAchievements && (
            <section className="profile__ops">
              <button
                type="button"
                className="profile__ops-toggle"
                onClick={() => setManagementOpen((prev) => !prev)}
                aria-expanded={managementOpen}
              >
                Gestione
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${managementOpen ? 'rotate-180' : ''}`} />
              </button>

              {managementOpen && (
                <div className="profile-ops">
                  <div className="profile-ops__tabs" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsMode === 'assign'}
                      className={`profile-ops__tab${opsMode === 'assign' ? ' is-active' : ''}`}
                      onClick={() => setOpsMode('assign')}
                    >
                      Assegna
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsMode === 'create'}
                      className={`profile-ops__tab${opsMode === 'create' ? ' is-active' : ''}`}
                      onClick={() => setOpsMode('create')}
                    >
                      Nuova
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={opsMode === 'edit'}
                      className={`profile-ops__tab${opsMode === 'edit' ? ' is-active' : ''}`}
                      onClick={() => setOpsMode('edit')}
                    >
                      Modifica
                    </button>
                  </div>

                  {opsMode === 'assign' && (
                    <form onSubmit={handleAssignAchievement} className="profile-ops__form">
                      <label className="profile-ops__label">
                        Patch
                        <select
                          value={assignAchievementId}
                          onChange={(event) => setAssignAchievementId(event.target.value)}
                          className="profile-input"
                        >
                          {catalog.length === 0 ? (
                            <option value="">Nessuna patch</option>
                          ) : (
                            catalog.map((entry) => (
                              <option key={entry.id} value={entry.id}>{entry.name}</option>
                            ))
                          )}
                        </select>
                      </label>
                      <label className="profile-ops__label">
                        Piloti
                        <input
                          type="search"
                          value={memberSearch}
                          onChange={(event) => setMemberSearch(event.target.value)}
                          placeholder="Cerca nome o username"
                          className="profile-input"
                        />
                      </label>
                      <div className="profile-member-toolbar">
                        <span>{selectedAssignIds.length} selezionati</span>
                        <button
                          type="button"
                          className="profile-member-link"
                          disabled={visibleMemberIds.length === 0}
                          onClick={() => {
                            if (allVisibleSelected) {
                              setSelectedAssignIds((prev) => prev.filter((id) => !visibleMemberIds.includes(id)));
                              return;
                            }
                            setSelectedAssignIds((prev) => Array.from(new Set([...prev, ...visibleMemberIds])));
                          }}
                        >
                          {allVisibleSelected ? 'Deseleziona visibili' : 'Seleziona visibili'}
                        </button>
                        <button
                          type="button"
                          className="profile-member-link"
                          disabled={selectedAssignIds.length === 0}
                          onClick={() => setSelectedAssignIds([])}
                        >
                          Nessuno
                        </button>
                      </div>
                      <div className="profile-member-list" role="listbox" aria-multiselectable="true">
                        {guildMembersLoading && (
                          <p className="profile-msg">Caricamento membri Discord…</p>
                        )}
                        {!guildMembersLoading && guildMembersError && (
                          <p className="profile-msg is-warn">{guildMembersError}</p>
                        )}
                        {!guildMembersLoading && !guildMembersError && visibleMembers.length === 0 && (
                          <p className="profile-msg">Nessun membro trovato.</p>
                        )}
                        {!guildMembersLoading && visibleMembers.map((entry) => {
                          const selected = selectedAssignIds.includes(entry.id);
                          return (
                            <label
                              key={entry.id}
                              className={`profile-member${selected ? ' is-selected' : ''}`}
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleAssignMember(entry.id)}
                              />
                              <span className="profile-member__name">{entry.name}</span>
                              {entry.username ? (
                                <span className="profile-member__user">@{entry.username}</span>
                              ) : null}
                            </label>
                          );
                        })}
                      </div>
                      {assignStatus && (
                        <p className={`profile-msg${assignStatus.startsWith('Assegnata') || assignStatus.includes('successo') ? ' is-ok' : ' is-warn'}`}>
                          {assignStatus}
                        </p>
                      )}
                      <button
                        type="submit"
                        disabled={assigningAchievement || catalog.length === 0 || selectedAssignIds.length === 0}
                        className="profile-btn"
                      >
                        {assigningAchievement && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {selectedAssignIds.length > 1
                          ? `Assegna a ${selectedAssignIds.length}`
                          : 'Assegna'}
                      </button>
                    </form>
                  )}

                  {opsMode === 'create' && (
                    <form onSubmit={handleCreateAchievement} className="profile-ops__form profile-ops__form--split">
                      <label className="profile-file profile-file--drop">
                        {newAchievementImageUrl ? (
                          <img src={newAchievementImageUrl} alt="" />
                        ) : (
                          <span>
                            <Upload className="h-4 w-4" />
                            Immagine
                          </span>
                        )}
                        <input type="file" accept="image/*" className="hidden" onChange={handleImageFilePick} />
                      </label>
                      <div className="profile-ops__fields">
                        <input
                          type="text"
                          value={newAchievementName}
                          onChange={(event) => setNewAchievementName(event.target.value)}
                          placeholder="Nome"
                          className="profile-input"
                        />
                        <textarea
                          rows={2}
                          value={newAchievementDescription}
                          onChange={(event) => setNewAchievementDescription(event.target.value)}
                          placeholder="Descrizione"
                          className="profile-textarea"
                        />
                        {createStatus && (
                          <p className={`profile-msg${createStatus.includes('successo') ? ' is-ok' : ' is-warn'}`}>
                            {createStatus}
                          </p>
                        )}
                        <button type="submit" disabled={creatingAchievement} className="profile-btn">
                          {creatingAchievement && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                          Crea
                        </button>
                      </div>
                    </form>
                  )}

                  {opsMode === 'edit' && (
                    <form onSubmit={handleUpdateAchievement} className="profile-ops__form profile-ops__form--split">
                      <label className="profile-file profile-file--drop">
                        {editAchievementImageUrl ? (
                          <img src={editAchievementImageUrl} alt="" />
                        ) : (
                          <span>
                            <Upload className="h-4 w-4" />
                            Immagine
                          </span>
                        )}
                        <input type="file" accept="image/*" className="hidden" onChange={handleEditImageFilePick} />
                      </label>
                      <div className="profile-ops__fields">
                        <select
                          value={editAchievementId}
                          onChange={(event) => setEditAchievementId(event.target.value)}
                          className="profile-input"
                        >
                          {catalog.length === 0 ? (
                            <option value="">Nessuna patch</option>
                          ) : (
                            catalog.map((entry) => (
                              <option key={entry.id} value={entry.id}>{entry.name}</option>
                            ))
                          )}
                        </select>
                        <input
                          type="text"
                          value={editAchievementName}
                          onChange={(event) => setEditAchievementName(event.target.value)}
                          placeholder="Nome"
                          className="profile-input"
                        />
                        <textarea
                          rows={2}
                          value={editAchievementDescription}
                          onChange={(event) => setEditAchievementDescription(event.target.value)}
                          placeholder="Descrizione"
                          className="profile-textarea"
                        />
                        {editStatus && (
                          <p className={`profile-msg${editStatus.includes('successo') || editStatus.includes('Rimossi') ? ' is-ok' : ' is-warn'}`}>
                            {editStatus}
                          </p>
                        )}
                        <div className="profile-actions">
                          <button
                            type="submit"
                            disabled={editingAchievement || deletingAchievement || catalog.length === 0}
                            className="profile-btn"
                          >
                            {editingAchievement ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
                            Salva
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteAchievement}
                            disabled={editingAchievement || deletingAchievement || catalog.length === 0}
                            className="profile-btn profile-btn--danger"
                          >
                            {deletingAchievement ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                            Elimina
                          </button>
                        </div>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </section>
          )}

      <AccountFooter user={user} pilot={pilot} />

      {pendingClaim && (
        <div className="profile-claim">
          <p className="profile-claim__kicker">Nuovo riconoscimento</p>
          <p className="profile-claim__name">{pendingClaim.name || 'Achievement'}</p>
          <button type="button" onClick={handleClaimAchievement} className="profile-btn">
            Apri patch
          </button>
        </div>
      )}

      {typeof document !== 'undefined' && patchViewerAchievement ? createPortal(
        <PatchViewer achievement={patchViewerAchievement} onClose={closePatchViewer} />,
        document.body,
      ) : null}
    </div>
  );
}
