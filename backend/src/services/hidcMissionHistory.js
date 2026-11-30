/** Mission history of the pilot profile, shared by zone missions and cargo transports. */
export const HISTORY_PER_PILOT = 50;

/** Keeps the latest closed missions of every pilot (history is newest first), so busy pilots do not push out the others. */
export function trimHistory(history) {
  const counts = new Map();
  return history.filter((entry) => {
    const count = (counts.get(entry.discordId) || 0) + 1;
    counts.set(entry.discordId, count);
    return count <= HISTORY_PER_PILOT;
  });
}

/** In progress first, then the closed ones, newest first. */
export function mergeHistory(...lists) {
  return lists.flat()
    .sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1)
      || (b.closedAt || b.acceptedAt || 0) - (a.closedAt || a.acceptedAt || 0))
    .slice(0, HISTORY_PER_PILOT);
}
