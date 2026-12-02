/**
 * Registers the slash commands without starting the bot: `npm run commands:register`.
 * Uses DISCORD_TOKEN and (optionally) DISCORD_DEV_GUILD_ID from the environment.
 */
import { REST, Routes, type APIApplication } from 'discord.js';
import { parseEnv } from '../../config/env.js';
import { commandDefinitions } from './index.js';

const env = parseEnv();
const rest = new REST().setToken(env.DISCORD_TOKEN);
const application = (await rest.get(Routes.currentApplication())) as APIApplication;

const route = env.DISCORD_DEV_GUILD_ID
  ? Routes.applicationGuildCommands(application.id, env.DISCORD_DEV_GUILD_ID)
  : Routes.applicationCommands(application.id);
await rest.put(route, { body: commandDefinitions });

console.log(
  `Registered ${commandDefinitions.length} command(s) ${
    env.DISCORD_DEV_GUILD_ID ? `for guild ${env.DISCORD_DEV_GUILD_ID}` : 'globally'
  }.`,
);
