import { describe, expect, it } from 'vitest';
import { EnvValidationError, parseEnv } from './env.js';

const TOKEN = { DISCORD_TOKEN: 'token' };

describe('parseEnv', () => {
  it('applies defaults when only the token is set', () => {
    const env = parseEnv(TOKEN);
    expect(env).toMatchObject({
      DEFAULT_LOBBY_CHANNEL_IDS: [],
      DEFAULT_NAME_TEMPLATE: 'Game {n}',
      DEFAULT_ACTIVITY_NAME_TEMPLATE: '{activity}',
      DEFAULT_PLACEMENT: 'below-lobby',
      DEFAULT_SORT_ORDER: 'ascending',
      RENAME_DEBOUNCE_MS: 5000,
      LOG_LEVEL: 'info',
      LOG_PRETTY: false,
      HEALTH_PORT: 8080,
    });
    expect(env.DEFAULT_CATEGORY_ID).toBeUndefined();
  });

  it('treats empty strings as unset so defaults still apply', () => {
    const env = parseEnv({
      ...TOKEN,
      DEFAULT_NAME_TEMPLATE: '',
      HEALTH_PORT: '',
      DISCORD_DEV_GUILD_ID: '',
    });
    expect(env.DEFAULT_NAME_TEMPLATE).toBe('Game {n}');
    expect(env.HEALTH_PORT).toBe(8080);
    expect(env.DISCORD_DEV_GUILD_ID).toBeUndefined();
  });

  it('parses a comma-separated lobby list', () => {
    const env = parseEnv({
      ...TOKEN,
      DEFAULT_LOBBY_CHANNEL_IDS: ' 123456789012345678, 223456789012345678 ,',
    });
    expect(env.DEFAULT_LOBBY_CHANNEL_IDS).toEqual(['123456789012345678', '223456789012345678']);
  });

  it('coerces numbers and booleans', () => {
    const env = parseEnv({ ...TOKEN, RENAME_DEBOUNCE_MS: '250', LOG_PRETTY: 'true' });
    expect(env.RENAME_DEBOUNCE_MS).toBe(250);
    expect(env.LOG_PRETTY).toBe(true);
  });

  it('rejects a missing token and invalid values', () => {
    expect(() => parseEnv({})).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...TOKEN, DEFAULT_PLACEMENT: 'sideways' })).toThrow(
      /DEFAULT_PLACEMENT/,
    );
    expect(() => parseEnv({ ...TOKEN, DEFAULT_LOBBY_CHANNEL_IDS: 'abc' })).toThrow(
      /DEFAULT_LOBBY_CHANNEL_IDS/,
    );
  });

  it('requires a category when placement is "category"', () => {
    expect(() => parseEnv({ ...TOKEN, DEFAULT_PLACEMENT: 'category' })).toThrow(
      /DEFAULT_CATEGORY_ID/,
    );
    expect(
      parseEnv({
        ...TOKEN,
        DEFAULT_PLACEMENT: 'category',
        DEFAULT_CATEGORY_ID: '123456789012345678',
      }).DEFAULT_CATEGORY_ID,
    ).toBe('123456789012345678');
  });
});
