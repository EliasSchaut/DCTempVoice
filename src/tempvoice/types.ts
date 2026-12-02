export const PLACEMENTS = ['below-lobby', 'category'] as const;
/**
 * - `below-lobby`: temp channels go into the lobby's category, directly below the lobby.
 * - `category`: temp channels go into a dedicated category.
 */
export type Placement = (typeof PLACEMENTS)[number];

export const SORT_ORDERS = ['ascending', 'descending'] as const;
/**
 * - `ascending`: lowest number on top, new channels are appended below.
 * - `descending`: highest number on top, new channels appear above older ones.
 */
export type SortOrder = (typeof SORT_ORDERS)[number];

/** Effective configuration for one lobby after merging guild overrides with env defaults. */
export interface ResolvedLobbyConfig {
  lobbyChannelId: string;
  guildId: string;
  nameTemplate: string;
  activityNameTemplate: string;
  placement: Placement;
  /** Target category for `placement = category`; ignored for `below-lobby`. */
  categoryId: string | null;
  sortOrder: SortOrder;
}
