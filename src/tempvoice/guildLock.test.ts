import { describe, expect, it } from 'vitest';
import { KeyedLock } from './guildLock.js';

describe('KeyedLock', () => {
  it('serialises tasks with the same key and keeps running after errors', async () => {
    const lock = new KeyedLock();
    const log: string[] = [];
    const task = (label: string, delay: number, fail = false) =>
      lock.run('g1', async () => {
        log.push(`start ${label}`);
        await new Promise((r) => setTimeout(r, delay));
        log.push(`end ${label}`);
        if (fail) throw new Error(label);
        return label;
      });

    const results = await Promise.allSettled([task('a', 20, true), task('b', 1), task('c', 1)]);

    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled', 'fulfilled']);
  });

  it('runs different keys concurrently', async () => {
    const lock = new KeyedLock();
    const log: string[] = [];
    const slow = lock.run('g1', async () => {
      await new Promise((r) => setTimeout(r, 20));
      log.push('g1');
    });
    const fast = lock.run('g2', () => {
      log.push('g2');
      return Promise.resolve();
    });
    await Promise.all([slow, fast]);
    expect(log).toEqual(['g2', 'g1']);
  });
});
