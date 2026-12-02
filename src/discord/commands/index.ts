import type { Client, RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import { tempvoiceCommand } from './tempvoice.js';

export const commandDefinitions: RESTPostAPIChatInputApplicationCommandsJSONBody[] = [
  tempvoiceCommand.toJSON(),
];

/**
 * Registers slash commands. With a dev guild ID they are registered for that guild only (available
 * immediately); otherwise globally (may take a moment to show up in clients).
 */
export async function registerCommands(client: Client<true>, devGuildId?: string): Promise<string> {
  if (devGuildId) {
    await client.application.commands.set(commandDefinitions, devGuildId);
    return `guild ${devGuildId}`;
  }
  await client.application.commands.set(commandDefinitions);
  return 'global';
}
