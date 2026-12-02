import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RenameScheduler, type RenameOutcome } from './renameScheduler.js';

const MINUTE = 60_000;

function setup(apply?: (channelId: string, name: string) => Promise<RenameOutcome>) {
  const calls: string[] = [];
  const onError = vi.fn();
  const scheduler = new RenameScheduler({
    debounceMs: 1000,
    onError,
    apply:
      apply ??
      ((_channelId, name) => {
        calls.push(name);
        return Promise.resolve({ status: 'applied' });
      }),
  });
  return { scheduler, calls, onError };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('RenameScheduler', () => {
  it('debounces and only applies the latest desired name', async () => {
    const { scheduler, calls } = setup();
    scheduler.request('c1', 'Minecraft', 'Game 1');
    await vi.advanceTimersByTimeAsync(500);
    scheduler.request('c1', 'Valorant', 'Game 1');
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(['Valorant']);
  });

  it('does nothing when the desired name is already applied', async () => {
    const { scheduler, calls } = setup();
    scheduler.request('c1', 'Game 1', 'Game 1');
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toEqual([]);
  });

  it('cancels a pending rename when the desired name reverts', async () => {
    const { scheduler, calls } = setup();
    scheduler.request('c1', 'Minecraft', 'Game 1');
    scheduler.request('c1', 'Game 1', 'Game 1');
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toEqual([]);
  });

  it('does not restart the debounce for repeated identical requests', async () => {
    const { scheduler, calls } = setup();
    scheduler.request('c1', 'Minecraft', 'Game 1');
    await vi.advanceTimersByTimeAsync(800);
    scheduler.request('c1', 'Minecraft', 'Game 1');
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual(['Minecraft']);
  });

  it('respects the budget of two renames per ten minutes', async () => {
    const { scheduler, calls } = setup();
    scheduler.request('c1', 'A', 'Game 1');
    await vi.advanceTimersByTimeAsync(1000); // t=1s: A
    scheduler.request('c1', 'B', 'A');
    await vi.advanceTimersByTimeAsync(1000); // t=2s: B
    scheduler.request('c1', 'C', 'B');
    scheduler.request('c1', 'D', 'B');
    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(calls).toEqual(['A', 'B']);

    // The first slot frees up 10 minutes after the first rename (t=10m+1s).
    await vi.advanceTimersByTimeAsync(10 * MINUTE + 1000 - Date.now() - 1);
    expect(calls).toEqual(['A', 'B']);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(['A', 'B', 'D']);
  });

  it('retries after a rate limit reported by Discord', async () => {
    const calls: string[] = [];
    let limited = true;
    const { scheduler } = setup((_id, name) => {
      calls.push(name);
      if (limited) {
        limited = false;
        return Promise.resolve({ status: 'rate-limited', retryAfterMs: 30_000 });
      }
      return Promise.resolve({ status: 'applied' });
    });
    scheduler.request('c1', 'A', 'Game 1');
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(['A']);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(calls).toEqual(['A']);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toEqual(['A', 'A']);
  });

  it('re-schedules when the desired name changed while a rename was in flight', async () => {
    const calls: string[] = [];
    let release: (() => void) | undefined;
    const { scheduler } = setup((_id, name) => {
      calls.push(name);
      return new Promise((resolve) => {
        release = () => {
          resolve({ status: 'applied' });
        };
      });
    });
    scheduler.request('c1', 'A', 'Game 1');
    await vi.advanceTimersByTimeAsync(1000);
    scheduler.request('c1', 'B', 'Game 1');
    release?.();
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(['A', 'B']);
  });

  it('backs off after an error and waits for the next request', async () => {
    const calls: string[] = [];
    const { scheduler, onError } = setup((_id, name) => {
      calls.push(name);
      return Promise.reject(new Error('Missing Permissions'));
    });
    scheduler.request('c1', 'A', 'Game 1');
    await vi.advanceTimersByTimeAsync(1000);
    expect(onError).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(5 * MINUTE);
    expect(calls).toEqual(['A']); // no automatic retry loop

    scheduler.request('c1', 'A', 'Game 1');
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(['A', 'A']);
  });

  it('drops state for gone channels and on forget()', async () => {
    const { scheduler, calls } = setup();
    scheduler.request('c1', 'A', 'Game 1');
    scheduler.forget('c1');
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).toEqual([]);
  });
});
