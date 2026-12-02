/**
 * Discord only allows ~2 name changes per channel per 10 minutes. Instead of renaming on every
 * presence update, the scheduler keeps the latest *desired* name per channel, debounces changes,
 * respects a local rename budget, and only ever sends the most recent desired name.
 */

export type RenameOutcome =
  | { status: 'applied' }
  | { status: 'rate-limited'; retryAfterMs: number }
  /** The channel no longer exists; its state is dropped. */
  | { status: 'gone' };

export interface RenameSchedulerOptions {
  debounceMs: number;
  apply: (channelId: string, name: string) => Promise<RenameOutcome>;
  onError?: (channelId: string, error: unknown) => void;
  maxRenamesPerWindow?: number;
  windowMs?: number;
  /** Delay before retrying after an unexpected error (e.g. missing permissions). */
  errorBackoffMs?: number;
  now?: () => number;
}

interface ChannelState {
  desired: string;
  applied: string;
  /** Timestamps of successful renames inside the current window. */
  history: number[];
  blockedUntil: number;
  timer: NodeJS.Timeout | undefined;
  inFlight: boolean;
}

export class RenameScheduler {
  private readonly states = new Map<string, ChannelState>();
  private readonly maxRenames: number;
  private readonly windowMs: number;
  private readonly errorBackoffMs: number;
  private readonly now: () => number;

  constructor(private readonly options: RenameSchedulerOptions) {
    this.maxRenames = options.maxRenamesPerWindow ?? 2;
    this.windowMs = options.windowMs ?? 10 * 60 * 1000;
    this.errorBackoffMs = options.errorBackoffMs ?? 60 * 1000;
    this.now = options.now ?? Date.now;
  }

  /**
   * Requests that `channelId` be named `desired`. `currentName` is the name Discord currently
   * reports; it is trusted whenever no rename is in flight (e.g. after a manual rename).
   */
  request(channelId: string, desired: string, currentName: string): void {
    let state = this.states.get(channelId);
    if (!state) {
      state = {
        desired,
        applied: currentName,
        history: [],
        blockedUntil: 0,
        timer: undefined,
        inFlight: false,
      };
      this.states.set(channelId, state);
    }
    const changed = state.desired !== desired;
    state.desired = desired;
    if (state.inFlight) return; // re-evaluated once the current request finishes
    state.applied = currentName;

    if (state.desired === state.applied) {
      this.clearTimer(state);
      return;
    }
    if (state.timer && !changed) return; // already scheduled for this name
    this.schedule(channelId, state, this.now() + this.options.debounceMs);
  }

  /** Drops all state for a channel (e.g. after it was deleted). */
  forget(channelId: string): void {
    const state = this.states.get(channelId);
    if (state) this.clearTimer(state);
    this.states.delete(channelId);
  }

  /** Earliest time (ms epoch) at which the next rename for this channel may be sent. */
  nextAllowedAt(channelId: string): number {
    const state = this.states.get(channelId);
    return state ? this.nextSlot(state) : this.now();
  }

  dispose(): void {
    for (const state of this.states.values()) this.clearTimer(state);
    this.states.clear();
  }

  private nextSlot(state: ChannelState): number {
    const now = this.now();
    state.history = state.history.filter((t) => t > now - this.windowMs);
    const budgetSlot =
      state.history.length < this.maxRenames
        ? now
        : (state.history[state.history.length - this.maxRenames] ?? now) + this.windowMs;
    return Math.max(budgetSlot, state.blockedUntil);
  }

  private schedule(channelId: string, state: ChannelState, earliest: number): void {
    this.clearTimer(state);
    const dueAt = Math.max(earliest, this.nextSlot(state));
    state.timer = setTimeout(() => {
      state.timer = undefined;
      void this.fire(channelId, state);
    }, dueAt - this.now());
    state.timer.unref();
  }

  private async fire(channelId: string, state: ChannelState): Promise<void> {
    if (this.states.get(channelId) !== state || state.desired === state.applied) return;
    if (this.nextSlot(state) > this.now()) {
      this.schedule(channelId, state, this.now());
      return;
    }

    const target = state.desired;
    state.inFlight = true;
    let retryAt: number | undefined;
    let failed = false;
    try {
      const outcome = await this.options.apply(channelId, target);
      switch (outcome.status) {
        case 'applied':
          state.applied = target;
          state.history.push(this.now());
          break;
        case 'rate-limited':
          retryAt = this.now() + outcome.retryAfterMs;
          break;
        case 'gone':
          this.forget(channelId);
          return;
      }
    } catch (error) {
      // Do not retry on our own; the next request() will, after the backoff.
      failed = true;
      state.blockedUntil = this.now() + this.errorBackoffMs;
      this.options.onError?.(channelId, error);
    } finally {
      state.inFlight = false;
    }

    if (failed || this.states.get(channelId) !== state || state.desired === state.applied) return;
    // The desired name changed while the request was in flight, or we were rate limited.
    this.schedule(channelId, state, retryAt ?? this.now() + this.options.debounceMs);
  }

  private clearTimer(state: ChannelState): void {
    if (state.timer) clearTimeout(state.timer);
    state.timer = undefined;
  }
}
