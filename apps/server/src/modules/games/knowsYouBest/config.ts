import { redis } from '../../../db/redis';
import { prisma } from '../../../db/prisma';
import { getEventGame } from '../../events/registry';
import { getPromptBankSync, KYB_BUILTIN_CATEGORIES, type KnowsYouBestPrompt } from './promptBank';

export interface KnowsYouBestRoomConfig {
  totalRounds: number;
  // Which of KYB_BUILTIN_CATEGORIES to draw from -- at least one required.
  // The category screen picks exactly one per game, but this stays an array so
  // a room can still be seeded with more than one.
  categories: string[];
}

// Used when a host starts the game without ever visiting the config panel.
export function defaultKnowsYouBestConfig(): KnowsYouBestRoomConfig {
  return { totalRounds: 3, categories: [...KYB_BUILTIN_CATEGORIES] };
}

// Same TTL ballpark as trivia's config -- set up during an actively-configured
// lobby, not meant to outlive it by much.
const CONFIG_TTL_SECONDS = 60 * 60 * 6;
const configKey = (code: string) => `bahjah:kyb-config:${code}`;

export async function saveKnowsYouBestRoomConfig(code: string, config: KnowsYouBestRoomConfig): Promise<void> {
  await redis.set(configKey(code), JSON.stringify(config), 'EX', CONFIG_TTL_SECONDS);
}

export async function getKnowsYouBestRoomConfig(code: string): Promise<KnowsYouBestRoomConfig | null> {
  const raw = await redis.get(configKey(code));
  return raw ? (JSON.parse(raw) as KnowsYouBestRoomConfig) : null;
}

export async function clearKnowsYouBestRoomConfig(code: string): Promise<void> {
  await redis.del(configKey(code));
}

// A config saved before the categories were renamed still names them the old
// way. Configs outlive the deploy that renames them -- they sit in Redis for
// six hours -- so without this a room set up minutes earlier would filter the
// bank down to nothing and draw no questions at all.
const LEGACY_CATEGORY_NAMES: Record<string, string> = {
  Easy: 'Break the Ice',
  Moderate: 'Imagine If',
  Hard: 'For Close Ones Only',
  'Close Friends Only': 'For Close Ones Only',
};

export function canonicalCategory(name: string): string {
  return LEGACY_CATEGORY_NAMES[name] ?? name;
}

// The host runs the room and never plays, so the pool is only ever the built-in
// bank filtered to the chosen category. Rooms used to be able to mix in
// host-authored prompts; that is gone along with the rest of the custom-question
// feature, so there is nothing to merge here any more.
export async function resolveKnowsYouBestPool(
  code: string,
  config: KnowsYouBestRoomConfig
): Promise<KnowsYouBestPrompt[]> {
  const wanted = new Set(config.categories.map(canonicalCategory));
  // An event can narrow the categories its rooms offer (EventGame.kybCategories).
  const allowed = await eventKybCategories(code);
  const bank = getPromptBankSync();
  const pool = bank.filter((p) => wanted.has(canonicalCategory(p.category)) && (!allowed || allowed.has(canonicalCategory(p.category))));
  // A config that only named categories the event leaves out still plays.
  return pool.length || !allowed ? pool : bank.filter((p) => allowed.has(canonicalCategory(p.category)));
}

async function eventKybCategories(code: string): Promise<Set<string> | null> {
  const room = await prisma.room.findUnique({ where: { code }, select: { eventId: true } });
  const list = getEventGame(room?.eventId, 'knows-you-best')?.kybCategories;
  return list && list.length ? new Set(list.map(canonicalCategory)) : null;
}
