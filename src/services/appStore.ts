import { useEffect, useRef, useState } from 'react';
import { useSyncExternalStore } from 'react';
import type {
  ActiveSheet,
  AppSettings,
  AppTab,
  BlockedAccount,
  CommentItem,
  DraftItem,
  FeedSort,
  GameItem,
  HistoryEntry,
  NotificationItem,
  QuestItem,
  UserProfile,
} from '../types/app';

/**
 * Lightweight zero-dependency atomic subscription store (ARCH-SLICE-STORE)
 * Powered by React useSyncExternalStore with shallow equality selector checks.
 */

export interface AppStoreState {
  settings: AppSettings;
  profile: UserProfile;
  social: {
    likedIds: string[];
    bookmarkedIds: string[];
    followedHandles: string[];
    commentsMap: Record<string, CommentItem[]>;
    notifications: NotificationItem[];
    blocked: BlockedAccount[];
    quests: QuestItem[];
    bestScores: Record<string, number>;
    history: HistoryEntry[];
  };
  drafts: {
    items: DraftItem[];
    games: GameItem[];
  };
  ui: {
    activeTab: AppTab;
    feedSort: FeedSort;
    drawerOpen: boolean;
    activeSheet: ActiveSheet;
    shareMode: 'game' | 'profile';
    focusExploreSearch: boolean;
    playlistFilter: 'all' | 'mine' | 'following' | 'liked' | 'saved';
    currentIndex: number;
    deckDirection: number;
  };
}

type StoreListener = () => void;

export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false;
  }
  const keysA = Object.keys(a) as Array<keyof T>;
  const keysB = Object.keys(b) as Array<keyof T>;
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

class AtomicAppStore {
  private state: AppStoreState | null = null;
  private listeners = new Set<StoreListener>();

  public init(initial: AppStoreState): void {
    this.state = initial;
  }

  public getState(): AppStoreState {
    if (!this.state) {
      throw new Error('AppStore accessed before init()');
    }
    return this.state;
  }

  public setState(updater: (prev: AppStoreState) => AppStoreState): void {
    if (!this.state) return;
    const next = updater(this.state);
    if (next === this.state) return;
    this.state = next;
    this.listeners.forEach((l) => l());
  }

  public patchSlice<K extends keyof AppStoreState>(
    slice: K,
    patch: Partial<AppStoreState[K]>
  ): void {
    this.setState((prev) => ({
      ...prev,
      [slice]: { ...prev[slice], ...patch },
    }));
  }

  public subscribe = (listener: StoreListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

export const appStore = new AtomicAppStore();

export function useAppSelector<T>(selector: (state: AppStoreState) => T): T {
  const selectorRef = useRef(selector);
  selectorRef.current = selector;

  const cacheRef = useRef<{ hasValue: boolean; value: T }>({
    hasValue: false,
    value: undefined as T,
  });

  const getSnapshot = () => {
    const next = selectorRef.current(appStore.getState());
    if (cacheRef.current.hasValue && shallowEqual(cacheRef.current.value, next)) {
      return cacheRef.current.value;
    }
    cacheRef.current.hasValue = true;
    cacheRef.current.value = next;
    return next;
  };

  return useSyncExternalStore(appStore.subscribe, getSnapshot, getSnapshot);
}

/**
 * Isolated Toast listener driven solely by the Micro Event-Bus.
 * Avoids re-rendering the entire App tree whenever a toast appears or hides.
 */
export function useToastEventState(
  subscribe: (handler: (payload: { message: string; durationMs?: number }) => void) => () => void
): string | null {
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribe((payload) => {
      setMessage(payload.message);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setMessage((prev) => (prev === payload.message ? null : prev));
        timerRef.current = null;
      }, payload.durationMs ?? 2200);
    });
  }, [subscribe]);

  return message;
}
