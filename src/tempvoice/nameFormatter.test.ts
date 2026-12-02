import { describe, expect, it } from 'vitest';
import { channelNameFor, formatChannelName, MAX_CHANNEL_NAME_LENGTH } from './nameFormatter.js';

describe('formatChannelName', () => {
  it('replaces placeholders', () => {
    expect(formatChannelName('Game {n}', { n: 3 })).toBe('Game 3');
    expect(formatChannelName('{activity} #{n}', { n: 2, activity: 'Minecraft' })).toBe(
      'Minecraft #2',
    );
  });

  it('normalises whitespace and falls back to the number when empty', () => {
    expect(formatChannelName('  {activity}   lobby ', { n: 1, activity: '' })).toBe('lobby');
    expect(formatChannelName('{activity}', { n: 4 })).toBe('4');
  });

  it('truncates to the Discord limit', () => {
    const name = formatChannelName('{activity}', { n: 1, activity: 'x'.repeat(150) });
    expect(name).toHaveLength(MAX_CHANNEL_NAME_LENGTH);
  });

  it('does not split composed emojis when truncating', () => {
    const family = '👨‍👩‍👧'; // 5 code points
    const name = formatChannelName('{activity}', { n: 1, activity: 'x'.repeat(97) + family });
    expect(name).toBe('x'.repeat(97));
  });
});

describe('channelNameFor', () => {
  const templates = { nameTemplate: 'Game {n}', activityNameTemplate: '{activity}' };

  it('uses the default template without an activity', () => {
    expect(channelNameFor(templates, 2, null)).toBe('Game 2');
  });

  it('uses the activity template with an activity', () => {
    expect(channelNameFor(templates, 2, 'Valorant')).toBe('Valorant');
  });
});
