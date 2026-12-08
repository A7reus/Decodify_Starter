import { SAVE_KEY } from '@/config/game';
import { artifactDef, type ArtifactId, type OwnedArtifact } from '@/content/artifacts';

/** Minimal storage interface so the save system is testable in Node. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BestEntry {
  coins: number;
  score: number;
}

export interface SaveData {
  version: 1;
  /** Level ids the player may enter. */
  unlocked: string[];
  /** Personal bests per level id. */
  best: Record<string, BestEntry>;
  /** Citizens killed on the latest clear of each level (decides the ending). */
  karma?: Record<string, number>;
  /** Techniques learned from defeated generals (grapple, doublejump). */
  abilities?: string[];
  /** The story intro has been shown once. */
  introSeen?: boolean;
  /** Gold carried between stages (spent in Mog's shop). */
  wallet?: number;
  /** Artifacts bought from Mog. */
  artifacts?: OwnedArtifact[];
}

const DEFAULT_UNLOCKED = ['1'];

function defaultSave(): SaveData {
  return { version: 1, unlocked: [...DEFAULT_UNLOCKED], best: {}, karma: {}, abilities: [] };
}

function detectStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Progress persistence. Deliberately boring: one JSON blob, one version field.
 *
 * If you add fields later, bump `version` and extend `migrate()` so old saves
 * keep working instead of silently resetting a participant's progress.
 */
export class SaveManager {
  private data: SaveData;

  constructor(private storage: StorageLike | null = detectStorage()) {
    this.data = this.load();
  }

  private load(): SaveData {
    if (!this.storage) return defaultSave();
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      return this.migrate(JSON.parse(raw) as Partial<SaveData>);
    } catch {
      return defaultSave();
    }
  }

  private migrate(raw: Partial<SaveData>): SaveData {
    if (raw.version !== 1) return defaultSave();
    return {
      version: 1,
      unlocked:
        Array.isArray(raw.unlocked) && raw.unlocked.length > 0
          ? [...new Set([...DEFAULT_UNLOCKED, ...raw.unlocked])]
          : [...DEFAULT_UNLOCKED],
      best: raw.best && typeof raw.best === 'object' ? raw.best : {},
      karma: raw.karma && typeof raw.karma === 'object' ? raw.karma : {},
      abilities: Array.isArray(raw.abilities) ? raw.abilities.filter((a) => typeof a === 'string') : [],
      introSeen: raw.introSeen === true,
      wallet: Number.isFinite(raw.wallet) ? Math.max(0, Math.floor(raw.wallet as number)) : 0,
      artifacts: Array.isArray(raw.artifacts)
        ? raw.artifacts.filter((a): a is OwnedArtifact => !!a && typeof a === 'object' && !!artifactDef((a as OwnedArtifact).id))
        : [],
    };
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Private mode / quota — progress simply will not persist.
    }
  }

  get snapshot(): SaveData {
    return {
      version: this.data.version,
      unlocked: [...this.data.unlocked],
      best: { ...this.data.best },
      karma: { ...this.data.karma },
      abilities: [...(this.data.abilities ?? [])],
      introSeen: this.data.introSeen === true,
      wallet: this.data.wallet ?? 0,
      artifacts: (this.data.artifacts ?? []).map((a) => ({ ...a })),
    };
  }

  isUnlocked(levelId: string): boolean {
    return this.data.unlocked.includes(levelId);
  }

  unlock(levelId: string): void {
    if (this.isUnlocked(levelId)) return;
    this.data.unlocked.push(levelId);
    this.persist();
  }

  /** Unlock every provided level id (used by the Level Select judge shortcut). */
  unlockAll(levelIds: string[]): void {
    let changed = false;
    for (const id of levelIds) {
      if (!this.isUnlocked(id)) {
        this.data.unlocked.push(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  /** Remember how many citizens fell on this clear (replaces older clears). */
  recordKarma(levelId: string, citizensKilled: number): void {
    this.data.karma = { ...this.data.karma, [levelId]: Math.max(0, Math.floor(citizensKilled)) };
    this.persist();
  }

  /** Citizens killed across the latest clear of every level. */
  totalKarma(): number {
    return Object.values(this.data.karma ?? {}).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
  }

  hasAbility(ability: string): boolean {
    return (this.data.abilities ?? []).includes(ability);
  }

  unlockAbility(ability: string): void {
    if (this.hasAbility(ability)) return;
    this.data.abilities = [...(this.data.abilities ?? []), ability];
    this.persist();
  }

  get introSeen(): boolean {
    return this.data.introSeen === true;
  }

  markIntroSeen(): void {
    if (this.data.introSeen) return;
    this.data.introSeen = true;
    this.persist();
  }

  get wallet(): number {
    return this.data.wallet ?? 0;
  }

  addGold(amount: number): void {
    if (!(amount > 0)) return;
    this.data.wallet = this.wallet + Math.floor(amount);
    this.persist();
  }

  /** Spend gold; false (and nothing changes) when there isn't enough. */
  spendGold(amount: number): boolean {
    if (amount > this.wallet) return false;
    this.data.wallet = this.wallet - amount;
    this.persist();
    return true;
  }

  get artifacts(): OwnedArtifact[] {
    return (this.data.artifacts ?? []).map((a) => ({ ...a }));
  }

  ownsArtifact(id: ArtifactId): boolean {
    return (this.data.artifacts ?? []).some((a) => a.id === id);
  }

  addArtifact(artifact: OwnedArtifact): void {
    if (this.ownsArtifact(artifact.id)) return;
    this.data.artifacts = [...(this.data.artifacts ?? []), { ...artifact }];
    this.persist();
  }

  removeArtifact(id: ArtifactId): void {
    this.data.artifacts = (this.data.artifacts ?? []).filter((a) => a.id !== id);
    this.persist();
  }

  /** Reveal hidden blessings and curses; returns the ones just revealed. */
  revealArtifacts(): OwnedArtifact[] {
    const fresh = (this.data.artifacts ?? []).filter((a) => !a.revealed);
    if (fresh.length === 0) return [];
    this.data.artifacts = (this.data.artifacts ?? []).map((a) => ({ ...a, revealed: true }));
    this.persist();
    return fresh.map((a) => ({ ...a, revealed: true }));
  }

  bestFor(levelId: string): BestEntry | undefined {
    return this.data.best[levelId];
  }

  recordBest(levelId: string, entry: BestEntry): void {
    const previous = this.data.best[levelId];
    this.data.best[levelId] = {
      coins: Math.max(previous?.coins ?? 0, entry.coins),
      score: Math.max(previous?.score ?? 0, entry.score),
    };
    this.persist();
  }

  reset(): void {
    this.data = defaultSave();
    this.persist();
  }
}

export const save = new SaveManager();
