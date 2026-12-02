import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DbHandle } from './client.js';
import { LobbyRepository } from './lobbyRepository.js';
import { TempChannelRepository } from './tempChannelRepository.js';

let handle: DbHandle;

beforeEach(() => {
  handle = openDatabase(':memory:');
});

afterEach(() => {
  handle.close();
});

describe('LobbyRepository', () => {
  it('upserts and merges overrides', () => {
    const repo = new LobbyRepository(handle.db);
    repo.upsert('100', 'g1', { nameTemplate: 'Squad {n}' });
    const updated = repo.upsert('100', 'g1', { sortOrder: 'descending' });

    expect(updated).toMatchObject({
      channelId: '100',
      guildId: 'g1',
      enabled: true,
      nameTemplate: 'Squad {n}',
      sortOrder: 'descending',
      placement: null,
    });
    expect(repo.listByGuild('g1')).toHaveLength(1);
  });

  it('resets a field to the env default with null', () => {
    const repo = new LobbyRepository(handle.db);
    repo.upsert('100', 'g1', { nameTemplate: 'Squad {n}' });
    expect(repo.upsert('100', 'g1', { nameTemplate: null }).nameTemplate).toBeNull();
  });

  it('deletes', () => {
    const repo = new LobbyRepository(handle.db);
    repo.upsert('100', 'g1', {});
    expect(repo.delete('100')).toBe(true);
    expect(repo.delete('100')).toBe(false);
    expect(repo.find('100')).toBeUndefined();
  });
});

describe('TempChannelRepository', () => {
  it('inserts, lists and deletes', () => {
    const repo = new TempChannelRepository(handle.db);
    repo.insert({ channelId: 'c1', guildId: 'g1', lobbyChannelId: 'l1', number: 1, ownerId: 'u1' });
    repo.insert({ channelId: 'c2', guildId: 'g1', lobbyChannelId: 'l1', number: 2, ownerId: 'u2' });

    expect(repo.listByLobby('l1').map((c) => c.number)).toEqual([1, 2]);
    expect(repo.find('c1')?.createdAt).toBeInstanceOf(Date);
    expect(repo.delete('c1')).toBe(true);
    expect(repo.listAll()).toHaveLength(1);
  });

  it('enforces unique numbers per lobby', () => {
    const repo = new TempChannelRepository(handle.db);
    repo.insert({ channelId: 'c1', guildId: 'g1', lobbyChannelId: 'l1', number: 1, ownerId: 'u1' });
    expect(() =>
      repo.insert({
        channelId: 'c2',
        guildId: 'g1',
        lobbyChannelId: 'l1',
        number: 1,
        ownerId: 'u2',
      }),
    ).toThrow();
  });
});
