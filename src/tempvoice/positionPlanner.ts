import type { SortOrder } from './types.js';

export interface PlannerInput {
  /** Voice channel IDs inside the target parent, in their current visual order (top to bottom). */
  currentOrder: readonly string[];
  /** The lobby's channel ID; temp channels are placed directly below it when it is in the same parent. */
  lobbyChannelId: string;
  /** This lobby's temp channels inside the target parent. */
  tempChannels: readonly { id: string; number: number }[];
  sortOrder: SortOrder;
}

/**
 * Computes the desired top-to-bottom order of the voice channels in a parent. The lobby's temp
 * channels form one block, sorted by number, placed right below the lobby (if it lives in the same
 * parent) or at the end otherwise. All other channels keep their relative order.
 */
export function planChannelOrder(input: PlannerInput): string[] {
  const tempIds = new Set(input.tempChannels.map((c) => c.id));
  const others = input.currentOrder.filter((id) => !tempIds.has(id));
  const block = [...input.tempChannels]
    .sort((a, b) => (input.sortOrder === 'ascending' ? a.number - b.number : b.number - a.number))
    .map((c) => c.id);

  const lobbyIndex = others.indexOf(input.lobbyChannelId);
  const insertAt = lobbyIndex === -1 ? others.length : lobbyIndex + 1;
  return [...others.slice(0, insertAt), ...block, ...others.slice(insertAt)];
}

/** True when two orders differ, i.e. a position update is necessary. */
export function orderChanged(current: readonly string[], desired: readonly string[]): boolean {
  return current.length !== desired.length || current.some((id, i) => id !== desired[i]);
}
