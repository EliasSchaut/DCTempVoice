import { Client, GatewayIntentBits, Options } from 'discord.js';

export function createDiscordClient(): Client {
  return new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
      // Privileged intent: must be enabled in the Discord Developer Portal.
      GatewayIntentBits.GuildPresences,
    ],
    makeCache: Options.cacheWithLimits({
      ...Options.DefaultMakeCacheSettings,
      MessageManager: 0,
      ReactionManager: 0,
    }),
    rest: {
      // Channel renames have a strict sublimit (2 per 10 min). Instead of letting discord.js block the
      // request queue for minutes, fail fast and let the RenameScheduler retry later.
      rejectOnRateLimit: (data) =>
        data.route === '/channels/:id' && data.method.toUpperCase() === 'PATCH',
    },
  });
}
