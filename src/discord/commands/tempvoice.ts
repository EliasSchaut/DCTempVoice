import {
  ChannelType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type Guild,
  type SlashCommandSubcommandBuilder,
} from 'discord.js';
import type { LobbyOverrides, LobbyRepository } from '../../db/lobbyRepository.js';
import type { LobbyConfigEntry, LobbyConfigService } from '../../tempvoice/lobbyConfig.js';
import {
  PLACEMENTS,
  SORT_ORDERS,
  type Placement,
  type ResolvedLobbyConfig,
  type SortOrder,
} from '../../tempvoice/types.js';

const VOICE_CHANNEL_TYPES = [ChannelType.GuildVoice, ChannelType.GuildStageVoice] as const;

const RESETTABLE = {
  'name-template': 'nameTemplate',
  'activity-name-template': 'activityNameTemplate',
  placement: 'placement',
  category: 'categoryId',
  'sort-order': 'sortOrder',
} as const satisfies Record<string, keyof LobbyOverrides>;

function addConfigOptions(sub: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder {
  return sub
    .addChannelOption((o) =>
      o
        .setName('channel')
        .setDescription('The lobby voice channel')
        .addChannelTypes(...VOICE_CHANNEL_TYPES)
        .setRequired(true),
    )
    .addStringOption((o) =>
      o
        .setName('name-template')
        .setDescription('Name without activity, e.g. "Game {n}"')
        .setMaxLength(100),
    )
    .addStringOption((o) =>
      o
        .setName('activity-name-template')
        .setDescription('Name while an activity is running, e.g. "{activity}" or "{activity} {n}"')
        .setMaxLength(100),
    )
    .addStringOption((o) =>
      o
        .setName('placement')
        .setDescription('Where temp channels are created')
        .addChoices(
          { name: 'Directly below the lobby', value: 'below-lobby' },
          { name: 'In a specific category', value: 'category' },
        ),
    )
    .addChannelOption((o) =>
      o
        .setName('category')
        .setDescription('Target category (used with placement "category")')
        .addChannelTypes(ChannelType.GuildCategory),
    )
    .addStringOption((o) =>
      o
        .setName('sort-order')
        .setDescription('Order of temp channels')
        .addChoices(
          { name: 'Ascending (1 on top, new ones below)', value: 'ascending' },
          { name: 'Descending (newest on top)', value: 'descending' },
        ),
    );
}

export const tempvoiceCommand = new SlashCommandBuilder()
  .setName('tempvoice')
  .setDescription('Configure temporary voice channels')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setContexts(InteractionContextType.Guild)
  .addSubcommandGroup((group) =>
    group
      .setName('lobby')
      .setDescription('Manage lobby channels')
      .addSubcommand((sub) =>
        addConfigOptions(sub.setName('add').setDescription('Turn a voice channel into a lobby')),
      )
      .addSubcommand((sub) =>
        addConfigOptions(
          sub.setName('edit').setDescription('Change the settings of a lobby'),
        ).addStringOption((o) =>
          o
            .setName('reset')
            .setDescription('Reset a setting to the bot default')
            .addChoices(...Object.keys(RESETTABLE).map((key) => ({ name: key, value: key })), {
              name: 'all',
              value: 'all',
            }),
        ),
      )
      .addSubcommand((sub) =>
        sub
          .setName('remove')
          .setDescription('Stop using a voice channel as lobby')
          .addChannelOption((o) =>
            o
              .setName('channel')
              .setDescription('The lobby voice channel')
              .addChannelTypes(...VOICE_CHANNEL_TYPES)
              .setRequired(true),
          ),
      )
      .addSubcommand((sub) =>
        sub.setName('list').setDescription('Show all lobbies of this server'),
      ),
  );

export interface TempvoiceCommandDeps {
  lobbies: LobbyConfigService;
  lobbyRepository: LobbyRepository;
}

export async function handleTempvoiceCommand(
  interaction: ChatInputCommandInteraction,
  deps: TempvoiceCommandDeps,
): Promise<void> {
  const guild = interaction.guild;
  if (!guild) {
    await reply(interaction, 'This command can only be used in a server.');
    return;
  }

  const sub = interaction.options.getSubcommand(true);
  switch (sub) {
    case 'add':
    case 'edit':
      await handleAddOrEdit(interaction, guild, deps, sub);
      return;
    case 'remove':
      await handleRemove(interaction, guild, deps);
      return;
    case 'list':
      await reply(interaction, formatLobbyList(guild, deps.lobbies));
      return;
    default:
      await reply(interaction, `Unknown subcommand \`${sub}\`.`);
  }
}

async function handleAddOrEdit(
  interaction: ChatInputCommandInteraction,
  guild: Guild,
  deps: TempvoiceCommandDeps,
  mode: 'add' | 'edit',
): Promise<void> {
  const channel = interaction.options.getChannel('channel', true, [...VOICE_CHANNEL_TYPES]);
  const existing = deps.lobbies.resolve(channel.id, guild.id);

  if (mode === 'add' && existing) {
    await reply(
      interaction,
      `${channel.toString()} is already a lobby. Use \`/tempvoice lobby edit\`.`,
    );
    return;
  }
  if (mode === 'edit' && !existing) {
    await reply(interaction, `${channel.toString()} is not a lobby. Use \`/tempvoice lobby add\`.`);
    return;
  }

  const overrides: LobbyOverrides = { enabled: true };
  const nameTemplate = interaction.options.getString('name-template');
  const activityNameTemplate = interaction.options.getString('activity-name-template');
  const placement = interaction.options.getString('placement') as Placement | null;
  const category = interaction.options.getChannel('category', false, [ChannelType.GuildCategory]);
  const sortOrder = interaction.options.getString('sort-order') as SortOrder | null;
  if (nameTemplate !== null) overrides.nameTemplate = nameTemplate;
  if (activityNameTemplate !== null) overrides.activityNameTemplate = activityNameTemplate;
  if (placement !== null && PLACEMENTS.includes(placement)) overrides.placement = placement;
  if (category !== null) overrides.categoryId = category.id;
  if (sortOrder !== null && SORT_ORDERS.includes(sortOrder)) overrides.sortOrder = sortOrder;

  const reset = mode === 'edit' ? interaction.options.getString('reset') : null;
  if (reset === 'all') {
    for (const field of Object.values(RESETTABLE)) overrides[field] = null;
  } else if (reset !== null && reset in RESETTABLE) {
    overrides[RESETTABLE[reset as keyof typeof RESETTABLE]] = null;
  }

  deps.lobbyRepository.upsert(channel.id, guild.id, overrides);
  const config = deps.lobbies.resolve(channel.id, guild.id);
  if (!config) {
    await reply(interaction, 'Something went wrong while saving the lobby.');
    return;
  }

  const warnings = collectWarnings(guild, config);
  await reply(
    interaction,
    [
      `${mode === 'add' ? 'Added' : 'Updated'} lobby ${channel.toString()}:`,
      formatConfig(config),
      ...warnings.map((w) => `⚠️ ${w}`),
    ].join('\n'),
  );
}

async function handleRemove(
  interaction: ChatInputCommandInteraction,
  guild: Guild,
  deps: TempvoiceCommandDeps,
): Promise<void> {
  const channel = interaction.options.getChannel('channel', true, [...VOICE_CHANNEL_TYPES]);
  if (!deps.lobbies.resolve(channel.id, guild.id)) {
    await reply(interaction, `${channel.toString()} is not a lobby.`);
    return;
  }
  if (deps.lobbies.isEnvLobby(channel.id)) {
    // Env lobbies cannot be deleted from the config file, so they are disabled for this guild.
    deps.lobbyRepository.upsert(channel.id, guild.id, { enabled: false });
  } else {
    deps.lobbyRepository.delete(channel.id);
  }
  await reply(
    interaction,
    `${channel.toString()} is no longer a lobby. Existing temp channels stay until they are empty.`,
  );
}

function formatLobbyList(guild: Guild, lobbies: LobbyConfigService): string {
  const entries = lobbies.listForGuild(guild.id, new Set(guild.channels.cache.keys()));
  if (entries.length === 0) {
    return 'No lobbies configured. Use `/tempvoice lobby add` to create one.';
  }
  return entries.map((entry) => formatEntry(guild, entry)).join('\n\n');
}

function formatEntry(guild: Guild, entry: LobbyConfigEntry): string {
  const source = entry.source === 'env' ? 'bot default' : 'added via command';
  const warnings = collectWarnings(guild, entry.config).map((w) => `⚠️ ${w}`);
  return [
    `<#${entry.config.lobbyChannelId}> (${source})`,
    formatConfig(entry.config, entry.overridden),
    ...warnings,
  ].join('\n');
}

function formatConfig(
  config: ResolvedLobbyConfig,
  overridden?: LobbyConfigEntry['overridden'],
): string {
  const mark = (field: LobbyConfigEntry['overridden'][number]) =>
    overridden?.includes(field) ? ' *(custom)*' : '';
  const placement =
    config.placement === 'category' && config.categoryId
      ? `in category <#${config.categoryId}>`
      : 'directly below the lobby';
  return [
    `• Name: \`${config.nameTemplate}\`${mark('nameTemplate')}`,
    `• Name with activity: \`${config.activityNameTemplate}\`${mark('activityNameTemplate')}`,
    `• Placement: ${placement}${mark('placement') || mark('categoryId')}`,
    `• Order: ${config.sortOrder}${mark('sortOrder')}`,
  ].join('\n');
}

function collectWarnings(guild: Guild, config: ResolvedLobbyConfig): string[] {
  const warnings: string[] = [];
  const lobby = guild.channels.cache.get(config.lobbyChannelId);
  let parent = lobby && 'parent' in lobby ? lobby.parent : null;

  if (config.placement === 'category') {
    const category = config.categoryId ? guild.channels.cache.get(config.categoryId) : undefined;
    if (category?.type === ChannelType.GuildCategory) {
      parent = category;
    } else {
      warnings.push(
        'Placement is "category", but no valid category of this server is set. Channels will be created below the lobby.',
      );
    }
  }
  if (!config.activityNameTemplate.includes('{activity}')) {
    warnings.push('The activity name template does not contain `{activity}`.');
  }

  const me = guild.members.me;
  if (me) {
    const required = [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.MoveMembers,
      PermissionFlagsBits.Connect,
    ];
    const permissions = parent ? me.permissionsIn(parent) : me.permissions;
    if (!permissions.has(required)) {
      warnings.push(
        'The bot is missing permissions (View Channel, Manage Channels, Move Members, Connect) where temp channels are created.',
      );
    }
  }
  return warnings;
}

async function reply(interaction: ChatInputCommandInteraction, content: string): Promise<void> {
  await interaction.reply({
    content,
    flags: MessageFlags.Ephemeral,
    allowedMentions: { parse: [] },
  });
}
