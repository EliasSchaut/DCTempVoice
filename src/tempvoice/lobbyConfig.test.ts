import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase, type DbHandle } from '../db/client.js';
import { LobbyRepository } from '../db/lobbyRepository.js';
import { LobbyConfigService, type LobbyDefaults } from './lobbyConfig.js';

const defaults: LobbyDefaults = {
  DEFAULT_LOBBY_CHANNEL_IDS: ['env-lobby'],
  DEFAULT_NAME_TEMPLATE: 'Game {n}',
  DEFAULT_ACTIVITY_NAME_TEMPLATE: '{activity}',
  DEFAULT_PLACEMENT: 'below-lobby',
  DEFAULT_CATEGORY_ID: undefined,
  DEFAULT_SORT_ORDER: 'ascending',
};

let handle: DbHandle;
let repo: LobbyRepository;
let service: LobbyConfigService;

beforeEach(() => {
  handle = openDatabase(':memory:');
  repo = new LobbyRepository(handle.db);
  service = new LobbyConfigService(defaults, repo);
});

afterEach(() => {
  handle.close();
});

describe('LobbyConfigService', () => {
  it('resolves env lobbies with defaults', () => {
    expect(service.resolve('env-lobby', 'g1')).toEqual({
      lobbyChannelId: 'env-lobby',
      guildId: 'g1',
      nameTemplate: 'Game {n}',
      activityNameTemplate: '{activity}',
      placement: 'below-lobby',
      categoryId: null,
      sortOrder: 'ascending',
    });
    expect(service.resolve('unknown', 'g1')).toBeNull();
  });

  it('applies guild overrides on top of the defaults', () => {
    repo.upsert('cmd-lobby', 'g1', { sortOrder: 'descending', nameTemplate: 'Squad {n}' });
    expect(service.resolve('cmd-lobby', 'g1')).toMatchObject({
      nameTemplate: 'Squad {n}',
      sortOrder: 'descending',
      placement: 'below-lobby',
    });
  });

  it('ignores rows that belong to another guild', () => {
    repo.upsert('cmd-lobby', 'g1', {});
    expect(service.resolve('cmd-lobby', 'g2')).toBeNull();
  });

  it('lets a guild disable an env lobby', () => {
    repo.upsert('env-lobby', 'g1', { enabled: false });
    expect(service.resolve('env-lobby', 'g1')).toBeNull();
    expect(service.resolveForTempChannel('env-lobby', 'g1').nameTemplate).toBe('Game {n}');
  });

  it('lists env and command lobbies of a guild with their overrides', () => {
    repo.upsert('cmd-lobby', 'g1', { placement: 'category', categoryId: 'cat' });
    repo.upsert('other-guild', 'g2', {});

    const entries = service.listForGuild('g1', new Set(['env-lobby', 'cmd-lobby']));
    expect(entries.map((e) => [e.config.lobbyChannelId, e.source, e.overridden])).toEqual([
      ['env-lobby', 'env', []],
      ['cmd-lobby', 'command', ['placement', 'categoryId']],
    ]);
    expect(service.listForGuild('g3', new Set())).toEqual([]);
  });
});
