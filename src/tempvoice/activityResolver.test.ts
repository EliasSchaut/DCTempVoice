import { ActivityType } from 'discord.js';
import { describe, expect, it } from 'vitest';
import {
  ActivityTracker,
  collectActivities,
  pickActivity,
  resolveChannelActivity,
  type MemberActivities,
} from './activityResolver.js';

const playing = (name: string, createdTimestamp = 0) => ({
  name,
  type: ActivityType.Playing,
  createdTimestamp,
});
const member = (...activities: MemberActivities['activities']): MemberActivities => ({
  isBot: false,
  activities,
});

describe('collectActivities', () => {
  it('only counts "Playing" activities of non-bot members', () => {
    const candidates = collectActivities([
      member(playing('Minecraft'), {
        name: 'Custom Status',
        type: ActivityType.Custom,
        createdTimestamp: 0,
      }),
      member({ name: 'Spotify', type: ActivityType.Listening, createdTimestamp: 0 }),
      { isBot: true, activities: [playing('Minecraft')] },
    ]);
    expect(candidates).toEqual([{ name: 'Minecraft', count: 1, startedAt: 0 }]);
  });

  it('counts each activity once per member and keeps the earliest start', () => {
    const candidates = collectActivities([
      member(playing('Minecraft', 50), playing('Minecraft', 40)),
      member(playing('Minecraft', 10)),
    ]);
    expect(candidates).toEqual([{ name: 'Minecraft', count: 2, startedAt: 10 }]);
  });
});

describe('pickActivity', () => {
  it('returns null without activities', () => {
    expect(pickActivity([], new Map())).toBeNull();
  });

  it('prefers the majority', () => {
    const winner = pickActivity(
      [
        { name: 'A', count: 1, startedAt: 0 },
        { name: 'B', count: 2, startedAt: 100 },
      ],
      new Map([
        ['A', 0],
        ['B', 100],
      ]),
    );
    expect(winner).toBe('B');
  });

  it('breaks ties by what was in the channel first', () => {
    const winner = pickActivity(
      [
        { name: 'A', count: 1, startedAt: 0 },
        { name: 'B', count: 1, startedAt: 500 },
      ],
      new Map([
        ['A', 200],
        ['B', 100],
      ]),
    );
    expect(winner).toBe('B');
  });

  it('falls back to the earliest start time, then the name', () => {
    const firstSeen = new Map([
      ['A', 100],
      ['B', 100],
      ['C', 100],
    ]);
    expect(
      pickActivity(
        [
          { name: 'A', count: 1, startedAt: 50 },
          { name: 'B', count: 1, startedAt: 10 },
        ],
        firstSeen,
      ),
    ).toBe('B');
    expect(
      pickActivity(
        [
          { name: 'C', count: 1, startedAt: 10 },
          { name: 'A', count: 1, startedAt: 10 },
        ],
        firstSeen,
      ),
    ).toBe('A');
  });
});

describe('resolveChannelActivity', () => {
  it('keeps the first activity on a tie and switches on a new majority', () => {
    const tracker = new ActivityTracker();
    const alice = member(playing('Minecraft', 1000));
    const bob = member(playing('Valorant', 0)); // started earlier, but joined the channel later

    expect(resolveChannelActivity(tracker, 'c1', [alice], 1)).toBe('Minecraft');
    expect(resolveChannelActivity(tracker, 'c1', [alice, bob], 2)).toBe('Minecraft');

    const carol = member(playing('Valorant', 0));
    expect(resolveChannelActivity(tracker, 'c1', [alice, bob, carol], 3)).toBe('Valorant');
  });

  it('forgets activities that disappeared', () => {
    const tracker = new ActivityTracker();
    const alice = member(playing('Minecraft'));
    const bob = member(playing('Valorant'));

    resolveChannelActivity(tracker, 'c1', [alice], 1);
    resolveChannelActivity(tracker, 'c1', [bob], 2); // Minecraft gone
    expect(resolveChannelActivity(tracker, 'c1', [alice, bob], 3)).toBe('Valorant');
  });

  it('returns null when nobody plays anything', () => {
    expect(resolveChannelActivity(new ActivityTracker(), 'c1', [member()], 1)).toBeNull();
  });
});
