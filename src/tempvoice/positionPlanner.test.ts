import { describe, expect, it } from 'vitest';
import { orderChanged, planChannelOrder } from './positionPlanner.js';

describe('planChannelOrder', () => {
  const temps = [
    { id: 't2', number: 2 },
    { id: 't1', number: 1 },
    { id: 't3', number: 3 },
  ];

  it('places temp channels ascending directly below the lobby', () => {
    expect(
      planChannelOrder({
        currentOrder: ['a', 'lobby', 't1', 'b', 't2', 't3'],
        lobbyChannelId: 'lobby',
        tempChannels: temps,
        sortOrder: 'ascending',
      }),
    ).toEqual(['a', 'lobby', 't1', 't2', 't3', 'b']);
  });

  it('places temp channels descending below the lobby', () => {
    expect(
      planChannelOrder({
        currentOrder: ['lobby', 'b', 't1', 't2', 't3'],
        lobbyChannelId: 'lobby',
        tempChannels: temps,
        sortOrder: 'descending',
      }),
    ).toEqual(['lobby', 't3', 't2', 't1', 'b']);
  });

  it('appends the block when the lobby is in another parent', () => {
    expect(
      planChannelOrder({
        currentOrder: ['t2', 'x', 't1'],
        lobbyChannelId: 'lobby',
        tempChannels: temps.slice(0, 2),
        sortOrder: 'ascending',
      }),
    ).toEqual(['x', 't1', 't2']);
  });

  it('leaves other lobbies’ channels untouched', () => {
    expect(
      planChannelOrder({
        currentOrder: ['lobby', 't1', 'other-lobby', 'o1'],
        lobbyChannelId: 'lobby',
        tempChannels: [
          { id: 't1', number: 1 },
          { id: 't2', number: 2 },
        ],
        sortOrder: 'ascending',
      }),
    ).toEqual(['lobby', 't1', 't2', 'other-lobby', 'o1']);
  });
});

describe('orderChanged', () => {
  it('detects differences', () => {
    expect(orderChanged(['a', 'b'], ['a', 'b'])).toBe(false);
    expect(orderChanged(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(orderChanged(['a'], ['a', 'b'])).toBe(true);
  });
});
