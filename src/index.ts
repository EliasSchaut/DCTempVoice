import { Events } from 'discord.js';
import { EnvValidationError, parseEnv, type Env } from './config/env.js';
import { openDatabase } from './db/client.js';
import { LobbyRepository } from './db/lobbyRepository.js';
import { TempChannelRepository } from './db/tempChannelRepository.js';
import { createDiscordClient } from './discord/client.js';
import { registerCommands } from './discord/commands/index.js';
import { registerEventHandlers } from './discord/events/index.js';
import { startHealthServer } from './health/server.js';
import { createLogger } from './logger.js';
import { LobbyConfigService } from './tempvoice/lobbyConfig.js';
import { TempChannelService } from './tempvoice/tempChannelService.js';

function loadEnv(): Env {
  try {
    return parseEnv();
  } catch (error) {
    if (error instanceof EnvValidationError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL, env.LOG_PRETTY);

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});

const database = openDatabase(env.DATABASE_PATH);
logger.info({ path: env.DATABASE_PATH }, 'Database ready');

const lobbyRepository = new LobbyRepository(database.db);
const lobbies = new LobbyConfigService(env, lobbyRepository);
const client = createDiscordClient();
const tempChannels = new TempChannelService({
  client,
  lobbies,
  tempChannels: new TempChannelRepository(database.db),
  logger,
  renameDebounceMs: env.RENAME_DEBOUNCE_MS,
});

registerEventHandlers(client, { lobbies, lobbyRepository, tempChannels, logger });

client.once(Events.ClientReady, (readyClient) => {
  logger.info(
    { user: readyClient.user.tag, guilds: readyClient.guilds.cache.size },
    'Connected to Discord',
  );
  void (async () => {
    try {
      const scope = await registerCommands(readyClient, env.DISCORD_DEV_GUILD_ID);
      logger.info({ scope }, 'Registered slash commands');
    } catch (error) {
      logger.error({ err: error }, 'Failed to register slash commands');
    }
    try {
      await tempChannels.reconcile();
    } catch (error) {
      logger.error({ err: error }, 'Failed to reconcile temp channels');
    }
  })();
});

const healthServer = startHealthServer(env.HEALTH_PORT, () => client.isReady() && database.ping());

let shuttingDown = false;
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  tempChannels.dispose();
  healthServer.close();
  await client.destroy();
  database.close();
  process.exit(0);
}
process.once('SIGTERM', (signal) => void shutdown(signal));
process.once('SIGINT', (signal) => void shutdown(signal));

try {
  await client.login(env.DISCORD_TOKEN);
} catch (error) {
  const hint =
    error instanceof Error && /disallowed intents/i.test(error.message)
      ? 'Enable the "Presence Intent" for the bot in the Discord Developer Portal.'
      : undefined;
  logger.fatal({ err: error, hint }, 'Failed to log in to Discord');
  healthServer.close();
  database.close();
  process.exit(1);
}
