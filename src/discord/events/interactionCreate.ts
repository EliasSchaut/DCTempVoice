import { MessageFlags, type Interaction } from 'discord.js';
import type { Logger } from '../../logger.js';
import { handleTempvoiceCommand, type TempvoiceCommandDeps } from '../commands/tempvoice.js';

export async function onInteractionCreate(
  interaction: Interaction,
  deps: TempvoiceCommandDeps & { logger: Logger },
): Promise<void> {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'tempvoice') return;
  try {
    await handleTempvoiceCommand(interaction, deps);
  } catch (error) {
    deps.logger.error(
      { err: error, guildId: interaction.guildId, command: interaction.commandName },
      'Command failed',
    );
    const content = 'Something went wrong while running this command.';
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
    } else {
      await interaction.reply({ content, flags: MessageFlags.Ephemeral });
    }
  }
}
