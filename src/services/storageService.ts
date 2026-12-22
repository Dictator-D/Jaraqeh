import type {
  AppSettings,
  BlockedAccount,
  CommentItem,
  DraftItem,
  GameItem,
  HistoryEntry,
  QuestItem,
  UserProfile,
} from '../types/app';
import {
  INITIAL_BLOCKED,
  INITIAL_COMMENTS,
  INITIAL_DRAFTS,
  INITIAL_GAMES,
  INITIAL_QUESTS,
  INITIAL_SETTINGS,
  INITIAL_USER,
} from '../data/initialData';
import { normalizeRemixTitle } from './titleUtils';

/**
 * In-Memory Hot Cache & Idle Write-Behind Persistence (ARCH-WRITE-BEHIND-STORAGE)
 * - Hydrates once at boot with schemaVersion validation & corruption recovery.
 * - Serves all reads synchronously from RAM (zero JSON.parse during interactions).
 * - Coalesces writes and flushes asynchronously inside requestIdleCallback (250ms fallback).
 * - Immediately flushes dirty keys on pagehide / visibilitychange so zero data is lost.
 */

const SCHEMA_VERSION = 3;
const META_KEY = 'jaraqeh_schema_version';

const KEYS = {
  bestScores: 'jaraqeh_best_scores_v1',
  likedIds: 'jaraqeh_liked_ids_v1',
  bookmarkedIds: 'jaraqeh_bookmarked_ids_v1',
  followedHandles: 'jaraqeh_followed_v1',
  settings: 'jaraqeh_settings_v1',
  user: 'jaraqeh_user_v1',
  drafts: 'jaraqeh_drafts_v1',
  customGames: 'jaraqeh_custom_games_v1',
  history: 'jaraqeh_history_v1',
  comments: 'jaraqeh_comments_v1',
  blocked: 'jaraqeh_blocked_v1',
  quests: 'jaraqeh_quests_v1',
} as const;

type StorageKey = (typeof KEYS)[keyof typeof KEYS];

const DEFAULT_BEST_SCORES: Record<string, number> = {
  'game-spark-1': 0,
  'game-flux-1': 0,
  'game-pocket-1': 18,
  'game-stack-1': 12,
  'game-hop-1': 16,
};

const DEFAULT_HISTORY: HistoryEntry[] = [
  {
    id: 'hist-1',
    gameId: 'game-spark-1',
    title: 'توپ جرقه',
    posterVariant: 'spark-neon',
    score: 24,
    best: 24,
    playedAt: Date.now() - 3600000 * 2,
  },
  {
    id: 'hist-2',
    gameId: 'game-stack-1',
    title: 'برج کاغذی',
    posterVariant: 'stack-paper',
    score: 12,
    best: 12,
    playedAt: Date.now() - 3600000 * 5,
  },
];

function readJsonSafe<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== typeof fallback) return fallback;
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

class WriteBehindStorageService {
  private cache = new Map<StorageKey, unknown>();
  private dirty = new Set<StorageKey>();
  private flushScheduled = false;
  private idleHandle: number | null = null;
  private fallbackTimer: number | null = null;
  private abortController: AbortController | null = null;
  private hydrated = false;

  constructor() {
    this.hydrate();
    this.bindLifecycleFlush();
  }

  private hydrate(): void {
    if (this.hydrated || typeof localStorage === 'undefined') return;
    try {
      const storedVer = Number(localStorage.getItem(META_KEY) || '0');
      if (storedVer !== SCHEMA_VERSION) {
        // Safely upgrade schema marker while keeping valid existing data
        localStorage.setItem(META_KEY, String(SCHEMA_VERSION));
      }
    } catch {
      // ignore storage errors
    }

    this.cache.set(KEYS.bestScores, readJsonSafe(KEYS.bestScores, { ...DEFAULT_BEST_SCORES }));
    this.cache.set(KEYS.likedIds, readJsonSafe(KEYS.likedIds, ['game-stack-1']));
    this.cache.set(
      KEYS.bookmarkedIds,
      readJsonSafe(KEYS.bookmarkedIds, ['game-spark-1']).filter((id) => id !== 'game-asphalt-1')
    );
    this.cache.set(KEYS.followedHandles, readJsonSafe(KEYS.followedHandles, ['amir_dev', 'kian_ux']));
    const hydratedSettings: AppSettings = {
      ...INITIAL_SETTINGS,
      ...readJsonSafe<Partial<AppSettings>>(KEYS.settings, {}),
    };
    if (hydratedSettings.email === 'player@jaraqeh.ir' && !hydratedSettings.emailVerified) {
      hydratedSettings.email = '';
    }
    this.cache.set(KEYS.settings, hydratedSettings);

    const hydratedUser: UserProfile = {
      ...INITIAL_USER,
      ...readJsonSafe<Partial<UserProfile>>(KEYS.user, {}),
    };
    const isRealVerified = Boolean(hydratedUser.isOfficialCreator) || Boolean(hydratedUser.emailVerified);
    hydratedUser.verified = isRealVerified;
    hydratedUser.isVerified = isRealVerified;
    hydratedUser.email = hydratedUser.email ?? hydratedSettings.email ?? '';
    hydratedUser.emailVerified = Boolean(hydratedUser.emailVerified && hydratedSettings.emailVerified);
    this.cache.set(KEYS.user, hydratedUser);
    const rawDrafts = readJsonSafe<DraftItem[]>(KEYS.drafts, [...INITIAL_DRAFTS]);
    const cleanDrafts = rawDrafts
      .filter((d) => (d.engineId as string) !== 'asphalt-apex')
      .map((d) => ({ ...d, title: normalizeRemixTitle(d.title, d.isRemix) }));
    this.cache.set(KEYS.drafts, cleanDrafts.length > 0 ? cleanDrafts : [...INITIAL_DRAFTS]);
    const rawCustomGames = readJsonSafe<GameItem[]>(KEYS.customGames, []);
    this.cache.set(
      KEYS.customGames,
      rawCustomGames
        .filter((g) => (g.engineId as string) !== 'asphalt-apex')
        .map((g) => ({ ...g, title: normalizeRemixTitle(g.title, g.isRemix) }))
    );
    this.cache.set(
      KEYS.history,
      readJsonSafe<HistoryEntry[]>(KEYS.history, [...DEFAULT_HISTORY]).filter(
        (h) => h.gameId !== 'game-asphalt-1' && h.gameId !== 'game-asphalt-night'
      )
    );
    this.cache.set(KEYS.comments, readJsonSafe<Record<string, CommentItem[]>>(KEYS.comments, { ...INITIAL_COMMENTS }));
    this.cache.set(KEYS.blocked, readJsonSafe<BlockedAccount[]>(KEYS.blocked, [...INITIAL_BLOCKED]));
    this.cache.set(KEYS.quests, readJsonSafe<QuestItem[]>(KEYS.quests, [...INITIAL_QUESTS]));
    this.hydrated = true;
  }

  private bindLifecycleFlush(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.abortController = new AbortController();
    const { signal } = this.abortController;

    window.addEventListener('pagehide', () => this.flushNow(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.flushNow();
      },
      { signal }
    );
  }

  private get<T>(key: StorageKey, fallback: T): T {
    if (!this.hydrated) this.hydrate();
    return (this.cache.has(key) ? this.cache.get(key) : fallback) as T;
  }

  private set<T>(key: StorageKey, value: T): void {
    this.cache.set(key, value);
    this.dirty.add(key);
    this.scheduleFlush();
  }

  private scheduleFlush(): void {
    if (this.flushScheduled || typeof window === 'undefined') return;
    this.flushScheduled = true;

    const run = () => {
      this.flushNow();
    };

    const ric = (window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    }).requestIdleCallback;

    if (typeof ric === 'function') {
      this.idleHandle = ric(run, { timeout: 250 });
    } else {
      this.fallbackTimer = window.setTimeout(run, 250);
    }
  }

  public flushNow(): void {
    if (this.idleHandle !== null && typeof window !== 'undefined') {
      const cancelRic = (window as unknown as { cancelIdleCallback?: (id: number) => void })
        .cancelIdleCallback;
      cancelRic?.(this.idleHandle);
      this.idleHandle = null;
    }
    if (this.fallbackTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.flushScheduled = false;

    if (this.dirty.size === 0 || typeof localStorage === 'undefined') return;
    this.dirty.forEach((key) => {
      try {
        localStorage.setItem(key, JSON.stringify(this.cache.get(key)));
      } catch {
        // ignore quota errors
      }
    });
    this.dirty.clear();
  }

  public getBestScores(): Record<string, number> {
    return { ...this.get<Record<string, number>>(KEYS.bestScores, DEFAULT_BEST_SCORES) };
  }
  public setBestScore(gameId: string, score: number): number {
    const scores = this.getBestScores();
    const next = Math.max(scores[gameId] ?? 0, score);
    scores[gameId] = next;
    this.set(KEYS.bestScores, scores);
    return next;
  }
  public clearBestScores(): void {
    this.set(KEYS.bestScores, {});
  }

  public getLikedIds(): string[] {
    return this.get<string[]>(KEYS.likedIds, ['game-stack-1']);
  }
  public setLikedIds(ids: string[]): void {
    this.set(KEYS.likedIds, ids);
  }

  public getBookmarkedIds(): string[] {
    return this.get<string[]>(KEYS.bookmarkedIds, ['game-spark-1']);
  }
  public setBookmarkedIds(ids: string[]): void {
    this.set(KEYS.bookmarkedIds, ids);
  }

  public getFollowedHandles(): string[] {
    return this.get<string[]>(KEYS.followedHandles, ['amir_dev', 'kian_ux']);
  }
  public setFollowedHandles(handles: string[]): void {
    this.set(KEYS.followedHandles, handles);
  }

  public getSettings(): AppSettings {
    return this.get<AppSettings>(KEYS.settings, INITIAL_SETTINGS);
  }
  public setSettings(settings: AppSettings): void {
    this.set(KEYS.settings, settings);
  }

  public getUser(): UserProfile {
    return this.get<UserProfile>(KEYS.user, INITIAL_USER);
  }
  public setUser(user: UserProfile): void {
    this.set(KEYS.user, user);
  }

  public getDrafts(): DraftItem[] {
    return this.get<DraftItem[]>(KEYS.drafts, INITIAL_DRAFTS);
  }
  public setDrafts(drafts: DraftItem[]): void {
    this.set(KEYS.drafts, drafts);
  }

  public getCustomGames(): GameItem[] {
    return this.get<GameItem[]>(KEYS.customGames, []);
  }
  public setCustomGames(games: GameItem[]): void {
    this.set(KEYS.customGames, games);
  }

  public getAllGames(): GameItem[] {
    const custom = this.getCustomGames();
    return [...custom, ...INITIAL_GAMES];
  }

  public getHistory(): HistoryEntry[] {
    return this.get<HistoryEntry[]>(KEYS.history, DEFAULT_HISTORY);
  }
  public addHistory(entry: HistoryEntry): HistoryEntry[] {
    const existing = this.getHistory();
    const next = [entry, ...existing].slice(0, 30);
    this.set(KEYS.history, next);
    return next;
  }
  public clearHistory(): void {
    this.set(KEYS.history, []);
  }

  public getComments(): Record<string, CommentItem[]> {
    return this.get<Record<string, CommentItem[]>>(KEYS.comments, INITIAL_COMMENTS);
  }
  public setComments(comments: Record<string, CommentItem[]>): void {
    this.set(KEYS.comments, comments);
  }

  public getBlocked(): BlockedAccount[] {
    return this.get<BlockedAccount[]>(KEYS.blocked, INITIAL_BLOCKED);
  }
  public setBlocked(blocked: BlockedAccount[]): void {
    this.set(KEYS.blocked, blocked);
  }

  public getQuests(): QuestItem[] {
    return this.get<QuestItem[]>(KEYS.quests, INITIAL_QUESTS);
  }
  public setQuests(quests: QuestItem[]): void {
    this.set(KEYS.quests, quests);
  }

  public resetScoresAndCache(): void {
    this.set(KEYS.bestScores, {});
    this.set(KEYS.history, []);
    this.flushNow();
  }

  public dispose(): void {
    this.flushNow();
    this.abortController?.abort();
    this.abortController = null;
  }
}

export const storageService = new WriteBehindStorageService();
