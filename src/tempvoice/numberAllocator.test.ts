import { describe, expect, it } from 'vitest';
import { lowestFreeNumber } from './numberAllocator.js';

describe('lowestFreeNumber', () => {
  it('starts at 1', () => {
    expect(lowestFreeNumber([])).toBe(1);
  });

  it('appends after a contiguous range', () => {
    expect(lowestFreeNumber([1, 2, 3])).toBe(4);
  });

  it('reuses the lowest gap', () => {
    expect(lowestFreeNumber([3, 1, 4])).toBe(2);
  });
});
