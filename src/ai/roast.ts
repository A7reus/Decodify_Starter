import { aiConfig, askLines } from '@/ai/client';
import { runLog, roastFacts, type RoastFact, type RunLogData } from '@/systems/RunLog';

/**
 * NPCs that tease the Nerd about how he has actually been playing.
 *
 * The facts come from the run log (what hurt him, what he missed). The model
 * only gets to phrase them: it is told to use the given facts and nothing else.
 * Every roast has a hand-written template fallback built from the same facts,
 * shown at once and replaced if (and only if) a good model reply arrives.
 */

export type Roaster = 'mog' | 'gus' | 'chad';

const PERSONAS: Record<Roaster, string> = {
  mog:
    'You are Mog, a sly goblin who sells trinkets. Mog always talks about himself in the third person ' +
    '("Mog thinks...", "Mog saw..."), in short, blunt sentences, and is always trying to sell something.',
  gus:
    'You are Old Gus, a grumpy old prisoner who escaped the dungeon with the hero and now follows him around. ' +
    'You call him "lad". Your teasing is brutal but fond, like a disappointed grandfather.',
  chad:
    'You are Chad, the Demon King: the hero\'s smug, muscle-bound older brother who kidnapped Pookie, ' +
    'the hero\'s girlfriend. You call the hero "little brother" or "Nerd". You are theatrical, arrogant and mocking.',
};

const RULES = [
  'The player is the Nerd, a scrawny hero with a crossbow on his way to rescue his girlfriend Pookie.',
  'Roast the player using ONLY the facts given. Do not invent numbers, items or events.',
  'Quote every number exactly as written in the facts. Never do arithmetic with them.',
  'Playful and cutting, PG-13: no slurs, no profanity, nothing about real people.',
  'Plain text: no emojis, no quotation marks, no speaker names, no lists.',
].join('\n');

const MAX_LINE = 120;

/* -------------------------------------------------------------- fallback */

function cap(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function times(n = 0): string {
  return n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`;
}

type Template = (f: RoastFact) => string;

const TEMPLATES: Record<Roaster, Partial<Record<RoastFact['kind'], Template>>> = {
  mog: {
    knockout: (f) => `Mog saw ${f.subject} knock you flat ${times(f.count)}. Mog sells bandages. Hint, hint.`,
    hits: (f) => `${cap(f.subject ?? 'Something')} hit you ${f.count} times. Mog keeps count. Mog likes counting.`,
    secret: (f) => `You walked past ${f.subject} in ${f.where}. Mog would have sold it back to you.`,
    coins: (f) => `Only ${f.count} coins in ${f.where}? Mog's customers usually have pockets.`,
    chests: (f) => `${f.count} chest${f.count === 1 ? '' : 's'} left shut. Mog weeps for the gold.`,
    citizens: () => 'Mog heard about the townsfolk. Mog charges extra for monsters.',
    curse: () => 'Still wearing the cursed thing? Mog says no refunds. Mog always says no refunds.',
    retries: (f) => `${f.count} tries at ${f.where}. Mog sells maps too. Mog is joking. Mog has no maps.`,
    slow: (f) => `${f.count} minutes in ${f.where}. Mog closed the shop twice waiting.`,
    potions: (f) => `${f.count} potions left on the floor. Mog picked them up. Mog sells them now.`,
    pacifist: () => 'Not one monster beaten. Mog respects it. Mog does not understand it.',
  },
  gus: {
    knockout: (f) => `${cap(f.subject ?? 'Something')} put you down ${times(f.count)}, lad. I've seen braver porridge.`,
    hits: (f) => `${cap(f.subject ?? 'Something')} hit you ${f.count} times. You do know you can jump, lad?`,
    secret: (f) => `You left ${f.subject} behind in ${f.where}. Eyes open next time, lad.`,
    coins: (f) => `${f.count} coins out of ${f.subject} in ${f.where}. Allergic to gold, are we?`,
    chests: (f) => `${f.count} treasure chest${f.count === 1 ? '' : 's'} you never opened. They don't bite, lad.`,
    citizens: (f) => `${f.count} innocent folk hurt. Pookie will hear of it, lad.`,
    curse: () => 'Bought a cursed trinket from Mog? Never trust a goblin with a smile.',
    retries: (f) => `${f.count} tries at ${f.where}. Even I got out of there quicker, and I've a bad hip.`,
    slow: (f) => `${f.count} minutes in ${f.where}. Pookie's waiting, lad, not getting younger.`,
    potions: (f) => `${f.count} potions left lying about. Free medicine and you walk past it.`,
    pacifist: () => 'Not one monster beaten yet. Gentle soul, or just bad aim?',
  },
  chad: {
    knockout: (f) => `${cap(f.subject ?? 'Something')} beat you ${times(f.count)}, little brother. And now you face ME?`,
    hits: (f) => `${cap(f.subject ?? 'Something')} hit you ${f.count} times. My minions sent me the highlights.`,
    secret: (f) => `You walked right past ${f.subject} in ${f.where}. Some hero.`,
    coins: (f) => `${f.count} coins in ${f.where}? Even your treasure hunting is pathetic, Nerd.`,
    chests: (f) => `${f.count} chest${f.count === 1 ? '' : 's'} left unopened. I put those there to taunt you, you know.`,
    citizens: (f) => `${f.count} innocent subjects harmed. Careful, little brother. You're starting to sound like me.`,
    curse: () => 'You bought a cursed trinket. From a goblin. Mother always said you were the clever one.',
    retries: (f) => `${f.count} tries at ${f.where}. I watched every one. I laughed every time.`,
    slow: (f) => `${f.count} minutes in ${f.where}. Pookie and I played cards to pass the time.`,
    potions: (f) => `${f.count} potions on the floor. Too proud to drink, too weak to win.`,
    pacifist: () => 'Not one monster defeated. Planning to bore me to death, Nerd?',
  },
};

/** Template roast from the run log facts. Empty when there is nothing to tease. */
export function fallbackRoast(who: Roaster, facts: RoastFact[], count: number): string[] {
  const lines: string[] = [];
  for (const fact of facts) {
    const template = TEMPLATES[who][fact.kind];
    if (template) lines.push(template(fact));
    if (lines.length >= count) break;
  }
  return lines;
}

/* -------------------------------------------------------------------- AI */

/** Clean a model reply into at most `count` short bubble-sized lines. */
export function sanitizeRoast(lines: string[], count: number): string[] {
  return lines
    .map((line) =>
      line
        .replace(/^\s*(mog|old gus|gus|chad)\s*:\s*/i, '')
        .replace(/[*_#`"“”]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((line) => line.length >= 8 && line.length <= MAX_LINE)
    .slice(0, count);
}

const cache = new Map<string, Promise<string[] | null>>();

/** Ask the model for a roast. Resolves `null` on any failure; never throws. */
export function aiRoast(who: Roaster, facts: RoastFact[], count: number, context: string): Promise<string[] | null> {
  if (facts.length === 0) return Promise.resolve(null);
  const key = `${who}|${count}|${context}|${facts.map((f) => f.text).join(';')}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const prompt = [
    `Setting: ${context}`,
    'Facts about how the player has played so far:',
    ...facts.map((f) => `- The player ${f.text}.`),
    `Write exactly ${count} line${count === 1 ? '' : 's'} of dialogue, one per line, each under 16 words.`,
  ].join('\n');

  const reasoning = /gpt-oss/i.test(aiConfig().model) ? ('low' as const) : undefined;
  const request = askLines(prompt, {
    system: `${PERSONAS[who]}\n${RULES}`,
    temperature: 0.95,
    timeoutMs: 12_000,
    reasoningEffort: reasoning,
  }).then((lines) => {
    const clean = lines ? sanitizeRoast(lines, count) : [];
    return clean.length > 0 ? clean : null;
  });
  // A failed request may be retried later (the network might come back).
  request.then((lines) => lines ?? cache.delete(key));
  cache.set(key, request);
  return request;
}

export interface Roast {
  /** Template lines from the run log, available at once (empty: nothing to say). */
  lines: string[];
  /** The model's version, or null when it is offline or says something unusable. */
  ai: Promise<string[] | null>;
}

/** Fallback now, AI later. Callers show `lines`, then swap in `ai` if it lands. */
export function roast(who: Roaster, context: string, count = 2, log: Readonly<RunLogData> = runLog.data): Roast {
  const facts = roastFacts(log);
  return { lines: fallbackRoast(who, facts, count), ai: aiRoast(who, facts, count, context) };
}
