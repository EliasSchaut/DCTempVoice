import { ActivityType } from 'discord.js';

/** Minimal view of a member's presence; decoupled from discord.js classes for testability. */
export interface MemberActivities {
  isBot: boolean;
  activities: readonly { name: string; type: ActivityType; createdTimestamp: number }[];
}

/** Activity types that drive channel names. Custom status, listening, streaming etc. are ignored. */
const RELEVANT_TYPES: ReadonlySet<ActivityType> = new Set([ActivityType.Playing]);

export interface ActivityCandidate {
  name: string;
  /** Number of (non-bot) members in the channel doing this activity. */
  count: number;
  /** Earliest `createdTimestamp` of this activity among the members (when they started it). */
  startedAt: number;
}

/** Aggregates the relevant activities of all members of a channel. */
export function collectActivities(members: Iterable<MemberActivities>): ActivityCandidate[] {
  const byName = new Map<string, ActivityCandidate>();
  for (const member of members) {
    if (member.isBot) continue;
    const seenForMember = new Set<string>();
    for (const activity of member.activities) {
      const name = activity.name.trim();
      if (!RELEVANT_TYPES.has(activity.type) || name.length === 0 || seenForMember.has(name)) {
        continue;
      }
      seenForMember.add(name);
      const existing = byName.get(name);
      if (existing) {
        existing.count++;
        existing.startedAt = Math.min(existing.startedAt, activity.createdTimestamp);
      } else {
        byName.set(name, { name, count: 1, startedAt: activity.createdTimestamp });
      }
    }
  }
  return [...byName.values()];
}

/**
 * Picks the activity a channel should be named after:
 * 1. the activity most members are doing,
 * 2. on a tie, the one that was present in the channel first (`firstSeen`, tracked by the bot),
 * 3. then the one started earliest (relevant right after a restart, when `firstSeen` is equal),
 * 4. then alphabetically, to stay deterministic.
 */
export function pickActivity(
  candidates: readonly ActivityCandidate[],
  firstSeen: ReadonlyMap<string, number>,
): string | null {
  const seen = (name: string) => firstSeen.get(name) ?? Number.POSITIVE_INFINITY;
  const sorted = [...candidates].sort(
    (a, b) =>
      b.count - a.count ||
      seen(a.name) - seen(b.name) ||
      a.startedAt - b.startedAt ||
      a.name.localeCompare(b.name),
  );
  return sorted[0]?.name ?? null;
}

/**
 * Remembers, per channel, when each activity was first observed in it. Activities that
 * disappear are forgotten, so if they come back they count as "new" again.
 */
export class ActivityTracker {
  private readonly firstSeenByChannel = new Map<string, Map<string, number>>();

  /** Records the currently present activity names and returns the first-seen map. */
  observe(channelId: string, names: Iterable<string>, now: number): ReadonlyMap<string, number> {
    const previous = this.firstSeenByChannel.get(channelId) ?? new Map<string, number>();
    const next = new Map<string, number>();
    for (const name of names) next.set(name, previous.get(name) ?? now);
    this.firstSeenByChannel.set(channelId, next);
    return next;
  }

  forget(channelId: string): void {
    this.firstSeenByChannel.delete(channelId);
  }
}

/** Convenience: observe the channel's activities and pick the winner. */
export function resolveChannelActivity(
  tracker: ActivityTracker,
  channelId: string,
  members: Iterable<MemberActivities>,
  now: number,
): string | null {
  const candidates = collectActivities(members);
  const firstSeen = tracker.observe(
    channelId,
    candidates.map((c) => c.name),
    now,
  );
  return pickActivity(candidates, firstSeen);
}
