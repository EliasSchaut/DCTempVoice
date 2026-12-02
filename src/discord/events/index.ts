import { Events, type Client } from 'discord.js';
import type { LobbyRepository } from '../../db/lobbyRepository.js';
import type { Logger } from '../../logger.js';
import type { LobbyConfigService } from '../../tempvoice/lobbyConfig.js';
import type { TempChannelService } from '../../tempvoice/tempChannelService.js';
import { onChannelDelete } from './channelDelete.js';
import { onInteractionCreate } from './interactionCreate.js';
import { onPresenceUpdate } from './presenceUpdate.js';
import { onVoiceStateUpdate } from './voiceStateUpdate.js';

export interface EventDeps {
  lobbies: LobbyConfigService;
  lobbyRepository: LobbyRepository;
  tempChannels: TempChannelService;
  logger: Logger;
}

/** Wires gateway events to their handlers; errors are logged instead of crashing the process. */
export function registerEventHandlers(client: Client, deps: EventDeps): void {
  const { logger } = deps;
  const guard =
    <Args extends unknown[]>(event: string, handler: (...args: Args) => unknown) =>
    (...args: Args): void => {
      Promise.resolve()
        .then(() => handler(...args))
        .catch((error: unknown) => {
          logger.error({ err: error, event }, 'Event handler failed');
        });
    };

  client.on(
    Events.VoiceStateUpdate,
    guard(Events.VoiceStateUpdate, (oldState, newState) =>
      onVoiceStateUpdate(oldState, newState, deps),
    ),
  );
  client.on(
    Events.PresenceUpdate,
    guard(Events.PresenceUpdate, (_old, presence) => {
      onPresenceUpdate(presence, deps);
    }),
  );
  client.on(
    Events.ChannelDelete,
    guard(Events.ChannelDelete, (channel) => {
      onChannelDelete(channel, deps);
    }),
  );
  client.on(
    Events.InteractionCreate,
    guard(Events.InteractionCreate, (interaction) => onInteractionCreate(interaction, deps)),
  );

  client.on(Events.Warn, (message) => {
    logger.warn({ source: 'discord.js' }, message);
  });
  client.on(Events.Error, (error) => {
    logger.error({ err: error }, 'Discord client error');
  });
  client.on(Events.ShardDisconnect, (event, shardId) => {
    logger.warn({ shardId, code: event.code }, 'Gateway disconnected');
  });
  client.on(Events.ShardResume, (shardId) => {
    logger.info({ shardId }, 'Gateway resumed');
  });
}
