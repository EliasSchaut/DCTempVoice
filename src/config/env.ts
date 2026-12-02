import { z } from 'zod';
import { PLACEMENTS, SORT_ORDERS } from '../tempvoice/types.js';

const snowflake = z.string().regex(/^\d{17,20}$/, 'must be a Discord snowflake ID');

/** Treats empty strings (e.g. `FOO=` in a .env file) as "not set", so defaults still apply. */
const blank = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema);

const snowflakeList = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => id.length > 0),
  )
  .pipe(z.array(snowflake));

const envSchema = z.object({
  DISCORD_TOKEN: z.string({ error: 'is required' }).min(1, 'is required'),
  DISCORD_DEV_GUILD_ID: blank(snowflake.optional()),

  DEFAULT_LOBBY_CHANNEL_IDS: snowflakeList,
  DEFAULT_NAME_TEMPLATE: blank(z.string().min(1).max(100).default('Game {n}')),
  DEFAULT_ACTIVITY_NAME_TEMPLATE: blank(z.string().min(1).max(100).default('{activity}')),
  DEFAULT_PLACEMENT: blank(z.enum(PLACEMENTS).default('below-lobby')),
  DEFAULT_CATEGORY_ID: blank(snowflake.optional()),
  DEFAULT_SORT_ORDER: blank(z.enum(SORT_ORDERS).default('ascending')),

  RENAME_DEBOUNCE_MS: blank(z.coerce.number().int().min(0).default(5000)),
  DATABASE_PATH: blank(z.string().min(1).default('./data/tempvoice.db')),
  LOG_LEVEL: blank(
    z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  ),
  LOG_PRETTY: blank(z.stringbool().default(false)),
  HEALTH_PORT: blank(z.coerce.number().int().min(0).max(65535).default(8080)),
});

export type Env = z.infer<typeof envSchema>;

export class EnvValidationError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(
      result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
    );
  }
  const env = result.data;
  if (env.DEFAULT_PLACEMENT === 'category' && !env.DEFAULT_CATEGORY_ID) {
    throw new EnvValidationError([
      'DEFAULT_CATEGORY_ID: is required when DEFAULT_PLACEMENT is "category"',
    ]);
  }
  return env;
}
