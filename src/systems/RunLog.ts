import type { StorageLike } from '@/systems/SaveManager';

/**
 * A log of how the player has actually been playing: what hurt them, what
 * knocked them out, what they left behind. NPCs read it (through `roastFacts`)
 * to tease the player, with or without an AI model.
 *
 * Kept separate from the save file: it is flavour, not progress, and a broken
 * or missing log must never cost anyone their unlocks.
 */

export const RUN_LOG_KEY = 'decodify.runlog.v1';

export interface LevelRecord {
  name: string;
  attempts: number;
  clears: number;
  knockouts: number;
  /** From the latest clear. */
  coinsGot: number;
  coinsTotal: number;
  secretFound: boolean;
  /** What the secret was ('scrunchie', 'crystal', 'scroll'), if the stage has one. */
  secretKind?: string;
  chestsMissed: number;
  potionsMissed: number;
  citizensHarmed: number;
  timeSec: number;
}

export interface RunLogData {
  version: 1;
  /** Damage taken, by source ("a bat", "the spikes"). */
  hits: Record<string, number>;
  /** Final blows, by source. */
  knockouts: Record<string, number>;
  /** Enemies defeated, by name. */
  kills: Record<string, number>;
  levels: Record<string, LevelRecord>;
  purchases: string[];
  cursesFound: number;
  potionsDrunk: number;
}

export interface LevelClear {
  coinsGot: number;
  coinsTotal: number;
  secretFound: boolean;
  secretKind?: string;
  chestsMissed: number;
  potionsMissed: number;
  citizensHarmed: number;
  timeSec: number;
}

function emptyLog(): RunLogData {
  return { version: 1, hits: {}, knockouts: {}, kills: {}, levels: {}, purchases: [], cursesFound: 0, potionsDrunk: 0 };
}

function detectStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function bump(map: Record<string, number>, key: string, by = 1): void {
  map[key] = (map[key] ?? 0) + by;
}

export class RunLog {
  private log: RunLogData;
  private lastHitSource = 'something';

  constructor(private readonly storage: StorageLike | null = detectStorage()) {
    this.log = this.load();
  }

  get data(): Readonly<RunLogData> {
    return this.log;
  }

  startLevel(id: string, name: string): void {
    this.level(id, name).attempts += 1;
    this.persist();
  }

  recordHit(source: string): void {
    this.lastHitSource = source;
    bump(this.log.hits, source);
    this.persist();
  }

  /** Out of hearts: blame whatever landed the last hit. */
  recordKnockout(levelId: string): void {
    bump(this.log.knockouts, this.lastHitSource);
    const level = this.log.levels[levelId];
    if (level) level.knockouts += 1;
    this.persist();
  }

  recordKill(name: string): void {
    bump(this.log.kills, name);
    this.persist();
  }

  completeLevel(id: string, name: string, clear: LevelClear): void {
    const level = this.level(id, name);
    level.clears += 1;
    Object.assign(level, clear);
    this.persist();
  }

  recordPurchase(name: string): void {
    this.log.purchases.push(name);
    this.persist();
  }

  recordCurse(): void {
    this.log.cursesFound += 1;
    this.persist();
  }

  recordPotion(): void {
    this.log.potionsDrunk += 1;
    this.persist();
  }

  reset(): void {
    this.log = emptyLog();
    this.persist();
  }

  private level(id: string, name: string): LevelRecord {
    this.log.levels[id] ??= {
      name,
      attempts: 0,
      clears: 0,
      knockouts: 0,
      coinsGot: 0,
      coinsTotal: 0,
      secretFound: false,
      chestsMissed: 0,
      potionsMissed: 0,
      citizensHarmed: 0,
      timeSec: 0,
    };
    return this.log.levels[id];
  }

  private load(): RunLogData {
    try {
      const raw = this.storage?.getItem(RUN_LOG_KEY);
      if (!raw) return emptyLog();
      const parsed = JSON.parse(raw) as Partial<RunLogData>;
      if (parsed?.version !== 1) return emptyLog();
      return { ...emptyLog(), ...parsed } as RunLogData;
    } catch {
      return emptyLog();
    }
  }

  private persist(): void {
    try {
      this.storage?.setItem(RUN_LOG_KEY, JSON.stringify(this.log));
    } catch {
      // Storage full or blocked: the log is flavour, losing it is fine.
    }
  }
}

export const runLog = new RunLog();

/* ------------------------------------------------------------------ facts */

export interface RoastFact {
  /** Plain statement about the player, e.g. "was knocked out by a bat 3 times". */
  text: string;
  /** How embarrassing it is: higher gets mentioned first. */
  weight: number;
  /** Fact kind, for the non-AI templates. */
  kind: 'knockout' | 'hits' | 'secret' | 'coins' | 'chests' | 'citizens' | 'curse' | 'retries' | 'slow' | 'pacifist' | 'potions';
  /** Template slots. */
  subject?: string;
  count?: number;
  where?: string;
}

const SECRET_NAMES: Record<string, string> = {
  scrunchie: "Pookie's scrunchie",
  crystal: 'a golden crystal shard',
  scroll: 'a lore scroll',
};

function times(n: number): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}

function top(map: Record<string, number>): [string, number] | undefined {
  return Object.entries(map).sort((a, b) => b[1] - a[1])[0];
}

/** Turn the log into short, true statements ranked by how much they sting. */
export function roastFacts(log: Readonly<RunLogData>, limit = 5): RoastFact[] {
  const facts: RoastFact[] = [];

  const ko = top(log.knockouts);
  if (ko) facts.push({ kind: 'knockout', subject: ko[0], count: ko[1], weight: 6 + ko[1], text: `was knocked out by ${ko[0]} ${times(ko[1])}` });

  const hit = top(log.hits);
  if (hit && hit[1] >= 3 && hit[0] !== ko?.[0]) {
    facts.push({ kind: 'hits', subject: hit[0], count: hit[1], weight: 3 + hit[1] / 2, text: `got hit by ${hit[0]} ${times(hit[1])}` });
  }

  let chests = 0;
  let potions = 0;
  for (const level of Object.values(log.levels)) {
    if (level.clears > 0 && level.secretKind && !level.secretFound) {
      const name = SECRET_NAMES[level.secretKind] ?? 'a hidden secret';
      const pookie = level.secretKind === 'scrunchie';
      facts.push({ kind: 'secret', subject: name, where: level.name, weight: pookie ? 9 : 5, text: `walked right past ${name} in ${level.name}` });
    }
    if (level.clears > 0 && level.coinsTotal > 0 && level.coinsGot / level.coinsTotal < 0.6) {
      facts.push({
        kind: 'coins',
        count: level.coinsGot,
        subject: String(level.coinsTotal),
        where: level.name,
        weight: 4,
        text: `picked up only ${level.coinsGot} of ${level.coinsTotal} coins in ${level.name}`,
      });
    }
    const failed = level.attempts - level.clears;
    if (failed >= 3) facts.push({ kind: 'retries', count: level.attempts, where: level.name, weight: 3 + failed / 2, text: `needed ${level.attempts} tries at ${level.name}` });
    if (level.clears > 0 && level.timeSec > 420) facts.push({ kind: 'slow', count: Math.round(level.timeSec / 60), where: level.name, weight: 2, text: `took ${Math.round(level.timeSec / 60)} minutes to get through ${level.name}` });
    chests += level.clears > 0 ? level.chestsMissed : 0;
    potions += level.clears > 0 ? level.potionsMissed : 0;
  }
  if (chests > 0) facts.push({ kind: 'chests', count: chests, weight: 3 + chests, text: `left ${chests} treasure chest${chests === 1 ? '' : 's'} unopened` });
  if (potions > 1) facts.push({ kind: 'potions', count: potions, weight: 2, text: `left ${potions} potions lying on the ground` });

  const harmed = Object.values(log.levels).reduce((sum, level) => sum + level.citizensHarmed, 0);
  if (harmed > 0) facts.push({ kind: 'citizens', count: harmed, weight: 7, text: `harmed ${harmed} innocent townsfolk` });
  if (log.cursesFound > 0) facts.push({ kind: 'curse', count: log.cursesFound, weight: 5, text: `paid good gold for ${log.cursesFound === 1 ? 'a cursed artifact' : `${log.cursesFound} cursed artifacts`}` });

  const cleared = Object.values(log.levels).some((level) => level.clears > 0);
  const kills = Object.values(log.kills).reduce((a, b) => a + b, 0);
  if (cleared && kills === 0) facts.push({ kind: 'pacifist', weight: 2, text: 'has not defeated a single enemy yet' });

  return facts.sort((a, b) => b.weight - a.weight).slice(0, limit);
}
