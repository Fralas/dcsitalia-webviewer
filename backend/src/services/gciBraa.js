import fs from 'fs';

/**
 * GCI -> pilot BRAA calls in game.
 *
 * A signed-in user who measures a BRAA on the map from a BLUE player track to another track "hooks" that
 * target for the pilot. The site keeps every hook here and writes the active ones to Export_Gci_Braa.json
 * (owned by the webviewer, read by DCORE DBRIDGE_Gci.lua), grouped by the player's DCS unit name.
 * DCS computes the BRAA itself from the live positions and sends it only to that pilot, at the period the pilot
 * picked in the F10 menu (all of a pilot's targets in the same cycle, one message each).
 *
 * The browser sends its whole list of hooks (PUT, full replacement per user) whenever it changes and again as
 * a heartbeat: hooks of a user who closed the page expire after HOOK_TTL_MS. The file is rewritten when
 * something changes and every FILE_HEARTBEAT_MS, so DCS can drop it when the site stops writing.
 */

export const MAX_TARGETS_PER_PLAYER = 3;
const MAX_HOOKS_PER_USER = 8;
const HOOK_TTL_MS = 75 * 1000;
const FILE_HEARTBEAT_MS = 15 * 1000;
const SWEEP_MS = 5 * 1000;

/**
 * @param {object} deps
 * @param {string|null} deps.file  Export_Gci_Braa.json
 * @param {() => { aircraft: Array }} deps.getTracks  current aircraft tracks (services/aircraftTracks.js)
 */
export function createGciBraa({ file, getTracks }) {
  // userId -> { name, seenAt, hooks: [{ id, player, target, createdAt }] }
  const users = new Map();
  let lastSignature = '';
  let lastWriteAt = 0;
  let timer = null;

  const trackIndex = () => {
    const index = new Map();
    (getTracks()?.aircraft || []).forEach((track) => index.set(track.id, track));
    return index;
  };

  /** Active hooks grouped by player unit; at most MAX_TARGETS_PER_PLAYER per pilot, oldest hooks first. */
  function activePlayers() {
    const all = [];
    users.forEach((entry, userId) => {
      entry.hooks.forEach((hook) => all.push({ ...hook, userId, by: entry.name }));
    });
    all.sort((a, b) => a.createdAt - b.createdAt);
    const byPlayer = new Map();
    const accepted = new Set();
    all.forEach((hook) => {
      const list = byPlayer.get(hook.player) || [];
      if (list.length >= MAX_TARGETS_PER_PLAYER || list.some((t) => t.id === hook.target)) return;
      list.push({ id: hook.target, by: hook.by });
      byPlayer.set(hook.player, list);
      accepted.add(`${hook.userId}:${hook.id}`);
    });
    return { byPlayer, accepted };
  }

  function writeFile(force = false) {
    if (!file) return;
    const { byPlayer } = activePlayers();
    const players = [...byPlayer.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([unit, targets]) => ({ unit, targets }));
    const signature = JSON.stringify(players);
    const now = Date.now();
    if (!force && signature === lastSignature && now - lastWriteAt < FILE_HEARTBEAT_MS) return;
    const body = JSON.stringify({ updated_at: Math.floor(now / 1000), players });
    try {
      fs.writeFileSync(`${file}.tmp`, body);
      fs.renameSync(`${file}.tmp`, file);
      lastSignature = signature;
      lastWriteAt = now;
    } catch (error) {
      console.error('Failed to write GCI BRAA file:', error.message);
    }
  }

  function sweep() {
    const now = Date.now();
    let changed = false;
    users.forEach((entry, userId) => {
      if (now - entry.seenAt > HOOK_TTL_MS) {
        users.delete(userId);
        changed = true;
      }
    });
    writeFile(changed);
  }

  /**
   * Replace the hooks of a user. Each hook: { id, player, target } with track ids from /api/aircraft-tracks.
   * Only a BLUE player in the air or on the ground can receive calls; the target must be a current track.
   * Returns the ids of the hooks that reach the game (the others are dropped or over the per-pilot cap).
   */
  function setUserHooks(user, rawHooks) {
    const tracks = trackIndex();
    const previous = new Map((users.get(user.id)?.hooks || []).map((hook) => [`${hook.id}`, hook]));
    const now = Date.now();
    const hooks = [];
    (Array.isArray(rawHooks) ? rawHooks : []).slice(0, MAX_HOOKS_PER_USER).forEach((raw) => {
      const id = String(raw?.id || '').trim().slice(0, 64);
      const player = String(raw?.player || '').trim();
      const target = String(raw?.target || '').trim();
      if (!id || !player || !target || player === target) return;
      const playerTrack = tracks.get(player);
      if (!playerTrack || playerTrack.side !== 'blue' || !playerTrack.player) return;
      if (!tracks.has(target)) {
        // The target may have left the snapshot for a moment: keep a hook that already existed.
        const old = previous.get(id);
        if (!old || old.target !== target) return;
      }
      const old = previous.get(id);
      hooks.push({ id, player, target, createdAt: old && old.player === player && old.target === target ? old.createdAt : now });
    });
    if (hooks.length) {
      users.set(user.id, {
        name: String(user.global_name || user.username || 'GCI').slice(0, 32),
        seenAt: now,
        hooks,
      });
    } else {
      users.delete(user.id);
    }
    writeFile();
    const { accepted } = activePlayers();
    return {
      maxTargetsPerPlayer: MAX_TARGETS_PER_PLAYER,
      accepted: hooks.filter((hook) => accepted.has(`${user.id}:${hook.id}`)).map((hook) => hook.id),
    };
  }

  function registerRoutes(app) {
    // Hooks reach real pilots: Discord login required (guests keep their BRAA on the map only).
    app.put('/api/gci/braa', (req, res) => {
      const user = req.session?.user;
      if (!user?.id) {
        res.status(401).json({ error: 'Not authenticated' });
        return;
      }
      if (!file) {
        res.status(503).json({ error: 'GCI bridge not configured' });
        return;
      }
      res.set('Cache-Control', 'no-store');
      res.json(setUserHooks(user, req.body?.hooks));
    });
  }

  return {
    registerRoutes,
    setUserHooks,
    start() {
      if (timer || !file) return;
      writeFile(true); // no hooks survive a restart of the site
      timer = setInterval(sweep, SWEEP_MS);
      timer.unref?.();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
