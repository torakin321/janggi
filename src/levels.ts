export interface Level {
  id: number;
  skill: number;
  depth: number;
  /** Hard cap so a long think-time setting cannot make a beginner search deeply. */
  maxMs: number;
}

export const LEVELS: Level[] = [
  { id: 1, skill: -12, depth: 1, maxMs: 400 },
  { id: 2, skill: -6, depth: 2, maxMs: 700 },
  { id: 3, skill: 0, depth: 4, maxMs: 1200 },
  { id: 4, skill: 5, depth: 6, maxMs: 2500 },
  { id: 5, skill: 10, depth: 8, maxMs: 5000 },
  { id: 6, skill: 14, depth: 12, maxMs: 10000 },
  { id: 7, skill: 18, depth: 16, maxMs: 20000 },
  { id: 8, skill: 20, depth: 24, maxMs: 60000 },
];

export const THINK_CHOICES = [1000, 2000, 5000, 10000, 30000];

export function levelById(id: number): Level {
  return LEVELS.find((level) => level.id === id) ?? LEVELS[3];
}

export function thinkBudget(levelId: number, requestedMs: number): number {
  const level = levelById(levelId);
  return Math.max(150, Math.min(requestedMs, level.maxMs));
}
