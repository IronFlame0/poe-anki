import { expect, it } from 'vitest';
import { scoreShare } from './ui/scoreShare';

it('сравнивает каждую пару независимо от других друзей', () => {
  expect(scoreShare(156,98)).toBeCloseTo(61.42);
  expect(scoreShare(156,156)).toBe(50);
  expect(scoreShare(156,312)).toBeCloseTo(33.33);
  expect(scoreShare(0,1)).toBe(0);
  expect(scoreShare(1,0)).toBe(100);
});

it('оставляет шкалу пустой без данных или при двух нулях', () => {
  expect(scoreShare(0,0)).toBeNull();
  expect(scoreShare(12,undefined)).toBeNull();
  expect(scoreShare(undefined,12)).toBeNull();
});
