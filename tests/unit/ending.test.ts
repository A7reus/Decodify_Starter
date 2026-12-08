import { describe, expect, it, vi } from 'vitest';

// The scene module imports Phaser, which needs a browser; the route rule doesn't.
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('@/ui/Button', () => ({ Button: class {} }));

const { endingRoute } = await import('@/scenes/EndingScene');

describe('endingRoute', () => {
  it('is pacifist only when nobody innocent was harmed', () => {
    expect(endingRoute(0)).toBe('pacifist');
    expect(endingRoute(1)).toBe('militarist');
    expect(endingRoute(12)).toBe('militarist');
  });
});
