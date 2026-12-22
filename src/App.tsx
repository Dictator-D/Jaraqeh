import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'framer-motion';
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
} from './types/app';
import { CREATORS_MAP, INITIAL_NOTIFICATIONS, toPersianDigits } from './data/initialData';
import { storageService } from './services/storageService';
import { soundService } from './services/soundService';
import { frameScheduler } from './services/frameScheduler';
import { perfMonitor } from './services/perfMonitor';
import { eventBus } from './services/eventBus';
import { appStore } from './services/appStore';
import { decodeRemixFromUrl } from './services/promptMutator';
import { SPRING_IOS_SHEET, getSpring } from './constants/motion';
import { FeedView } from './components/FeedView';
import { ExploreView } from './components/ExploreView';
import { DraftsView } from './components/DraftsView';
import { ProfileView } from './components/ProfileView';
import { FloatingSplitDock } from './components/FloatingSplitDock';
import { PlaylistsDrawer } from './components/PlaylistsDrawer';
import { ShareSheet } from './components/ShareSheet';
import { SettingsView } from './components/SettingsView';
import { CreateStudioSheet, type StudioTab } from './components/CreateStudioSheet';
import { GameEditorView, type EditorSubmitPayload, type EditorTarget } from './components/GameEditorView';
import { PublishSheet } from './components/PublishSheet';
import { CommentsSheet } from './components/CommentsSheet';
import { NotificationsSheet } from './components/NotificationsSheet';
import { CreatorModal } from './components/CreatorModal';
import { CloseIcon, CoinIcon, TrophyIcon } from './components/Icons';
import { GamePosterArtwork } from './components/GamePosterArtwork';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastHost } from './components/ToastHost';
import { FpsHudOverlay } from './components/FpsHudOverlay';
import { generateAutoCover } from './services/coverService';
import { normalizeRemixTitle } from './services/titleUtils';
import { evaluateVerification } from './services/verificationService';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('feed');
  const [feedSort, setFeedSort] = useState<FeedSort>('for-you');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerClosingHold, setDrawerClosingHold] = useState(false);
  const drawerCloseTimerRef = useRef<number | null>(null);

  const handleOpenDrawer = useCallback(() => {
    if (drawerCloseTimerRef.current !== null) {
      window.clearTimeout(drawerCloseTimerRef.current);
      drawerCloseTimerRef.current = null;
    }
    setDrawerClosingHold(false);
    setDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
    setDrawerClosingHold(true);
    if (drawerCloseTimerRef.current !== null) window.clearTimeout(drawerCloseTimerRef.current);
    drawerCloseTimerRef.current = window.setTimeout(() => {
      setDrawerClosingHold(false);
      drawerCloseTimerRef.current = null;
    }, 260);
  }, []);
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [shareMode, setShareMode] = useState<'game' | 'profile'>('game');
  const [focusExploreSearch, setFocusExploreSearch] = useState(false);
  const [playlistFilter, setPlaylistFilter] = useState<'all' | 'mine' | 'following' | 'liked' | 'saved'>('all');

  const [games, setGames] = useState<GameItem[]>(() => storageService.getAllGames());
  const [drafts, setDrafts] = useState<DraftItem[]>(() => storageService.getDrafts());
  const [bestScores, setBestScores] = useState<Record<string, number>>(() => storageService.getBestScores());
  const [likedIds, setLikedIds] = useState<string[]>(() => storageService.getLikedIds());
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => storageService.getBookmarkedIds());
  const [followedHandles, setFollowedHandles] = useState<string[]>(() => storageService.getFollowedHandles());
  const [settings, setSettings] = useState<AppSettings>(() => storageService.getSettings());
  const [user, setUser] = useState<UserProfile>(() => storageService.getUser());
  const [history, setHistory] = useState<HistoryEntry[]>(() => storageService.getHistory());
  const [commentsMap, setCommentsMap] = useState<Record<string, CommentItem[]>>(() => storageService.getComments());
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [blocked, setBlocked] = useState<BlockedAccount[]>(() => storageService.getBlocked());
  const [quests, setQuests] = useState<QuestItem[]>(() => storageService.getQuests());

  const [currentIndex, setCurrentIndex] = useState(0);
  const [deckDirection, setDeckDirection] = useState(1);
  const [selectedGame, setSelectedGame] = useState<GameItem | null>(null);
  const [editorTarget, setEditorTarget] = useState<EditorTarget | null>(null);
  const [studioInitialTab, setStudioInitialTab] = useState<StudioTab>('prompt');
  const [publishTarget, setPublishTarget] = useState<{
    draftId?: string;
    title: string;
    caption: string;
    hint: string;
    engineId: GameItem['engineId'];
    posterVariant: string;
    coverImage?: string;
    category: GameItem['category'];
    config: GameItem['config'];
    customHtml?: string;
    isRemix?: boolean;
  } | null>(null);
  const [selectedCreatorHandle, setSelectedCreatorHandle] = useState<string | null>(null);
  const [isPageHidden, setIsPageHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [isViewportAnimating, setIsViewportAnimating] = useState(false);

  const springEnabled = settings.springMotion;

  // One-time atomic store bootstrap (ARCH-SLICE-STORE)
  const storeInitializedRef = useRef(false);
  if (!storeInitializedRef.current) {
    storeInitializedRef.current = true;
    appStore.init({
      settings,
      profile: user,
      social: {
        likedIds,
        bookmarkedIds,
        followedHandles,
        commentsMap,
        notifications,
        blocked,
        quests,
        bestScores,
        history,
      },
      drafts: {
        items: drafts,
        games,
      },
      ui: {
        activeTab,
        feedSort,
        drawerOpen,
        activeSheet,
        shareMode,
        focusExploreSearch,
        playlistFilter,
        currentIndex,
        deckDirection,
      },
    });
  }

  // Keep atomic store slices synchronized
  useEffect(() => {
    appStore.patchSlice('settings', settings);
  }, [settings]);

  useEffect(() => {
    appStore.patchSlice('profile', user);
  }, [user]);

  useEffect(() => {
    appStore.patchSlice('social', {
      likedIds,
      bookmarkedIds,
      followedHandles,
      commentsMap,
      notifications,
      blocked,
      quests,
      bestScores,
      history,
    });
  }, [likedIds, bookmarkedIds, followedHandles, commentsMap, notifications, blocked, quests, bestScores, history]);

  useEffect(() => {
    appStore.patchSlice('drafts', { items: drafts, games });
  }, [drafts, games]);

  useEffect(() => {
    appStore.patchSlice('ui', {
      activeTab,
      feedSort,
      drawerOpen,
      activeSheet,
      shareMode,
      focusExploreSearch,
      playlistFilter,
      currentIndex,
      deckDirection,
    });
  }, [activeTab, feedSort, drawerOpen, activeSheet, shareMode, focusExploreSearch, playlistFilter, currentIndex, deckDirection]);

  // Bind telemetry foundation to Master Frame Scheduler + Idle Pre-warm (ARCH-IDLE-PREWARM)
  useEffect(() => {
    perfMonitor.bindTaskCountProvider(() => frameScheduler.getActiveTaskCount());
    frameScheduler.setTelemetryHook((dtMs) => perfMonitor.recordFrameDelta(dtMs));

    const prewarm = () => {
      const fontsReady =
        typeof document !== 'undefined' && 'fonts' in document
          ? document.fonts.ready
          : Promise.resolve();
      void fontsReady.then(() => {
        soundService.warmUp();
      });
    };

    let idleHandle: number | null = null;
    let timeoutHandle: number | null = null;
    const win = typeof window !== 'undefined' ? window : null;
    if (win) {
      if (typeof win.requestIdleCallback === 'function') {
        idleHandle = win.requestIdleCallback(prewarm, { timeout: 1200 });
      } else {
        timeoutHandle = globalThis.setTimeout(prewarm, 180) as unknown as number;
      }
    }

    return () => {
      frameScheduler.setTelemetryHook(null);
      if (win) {
        if (idleHandle !== null && typeof win.cancelIdleCallback === 'function') {
          win.cancelIdleCallback(idleHandle);
        }
        if (timeoutHandle !== null) {
          globalThis.clearTimeout(timeoutHandle);
        }
      }
    };
  }, []);

  // Enable/disable live performance telemetry dynamically (zero overhead when off)
  useEffect(() => {
    perfMonitor.setEnabled(settings.showFpsHud || activeSheet === 'settings');
  }, [settings.showFpsHud, activeSheet]);

  // Track active tab / overlay context
  useEffect(() => {
    const contextMap: Record<NonNullable<ActiveSheet>, [string, string]> = {
      share: ['share', 'شیت اشتراک'],
      comments: ['comments', 'شیت کامنت'],
      tweak: ['tweak', 'شیت ریمیکس'],
      editor: ['editor', 'ادیتور بازی'],
      create: ['create', 'استودیو ساخت'],
      settings: ['settings', 'تنظیمات'],
      notifications: ['notifications', 'اعلان‌ها'],
      creator: ['creator', 'پروفایل سازنده'],
      quests: ['quests', 'ماموریت‌ها'],
      history: ['history', 'تاریخچه'],
    };
    if (drawerOpen) {
      perfMonitor.setActiveContext('drawer', 'منوی پلی‌لیست‌ها');
    } else if (activeSheet) {
      const [key, label] = contextMap[activeSheet];
      perfMonitor.setActiveContext(key, label);
    } else {
      perfMonitor.setActiveContext(activeTab);
    }
  }, [activeTab, activeSheet, drawerOpen]);

  // Track tab switch completion duration
  useEffect(() => {
    perfMonitor.markTabSwitchEnd(activeTab);
  }, [activeTab]);

  // Apply real Live Liquid Glass quality toggle to document root
  useEffect(() => {
    document.documentElement.dataset.glassQuality = settings.glassQuality;
  }, [settings.glassQuality]);

  // Sync audio & haptics live with Settings and unlock Web Audio on first user gesture
  useEffect(() => {
    soundService.bindUnlockListeners();
    soundService.configure(settings.soundEnabled, settings.soundVolume, settings.hapticsEnabled);
  }, [settings.soundEnabled, settings.soundVolume, settings.hapticsEnabled]);

  // Freeze background RAF immediately when tab/app goes hidden (ARCH-MEMORY-HYGIENE)
  useEffect(() => {
    const controller = new AbortController();
    document.addEventListener(
      'visibilitychange',
      () => setIsPageHidden(document.hidden),
      { signal: controller.signal }
    );
    return () => controller.abort();
  }, []);

  // Event-bus toast emission (never re-renders App.tsx!)
  const showToast = useCallback((message: string) => {
    eventBus.emit('toast', { message });
  }, []);

  // Load shared remix link (#remix=...) on boot if present
  const remixBootedRef = useRef(false);
  useEffect(() => {
    if (remixBootedRef.current) return;
    remixBootedRef.current = true;
    const shared = decodeRemixFromUrl();
    if (!shared) return;
    const base = games.find((g) => g.id === shared.gameId) ?? games[0];
    if (!base) return;
    const sharedGame: GameItem = {
      ...base,
      id: `shared-${Date.now()}`,
      title: shared.title,
      caption: 'ریمیکس اشتراکی بارگذاری‌شده از لینک',
      config: shared.config,
      isRemix: true,
      createdAt: Date.now(),
    };
    setGames((prev) => [sharedGame, ...prev]);
    setPlaylistFilter('all');
    setCurrentIndex(0);
    setActiveTab('feed');
    showToast(`ریمیکس «${shared.title}» بارگذاری شد!`);
  }, [games, showToast]);

  // Build ordered feed games based on sort & drawer filter
  const feedGames = useMemo(() => {
    let list = [...games];
    if (playlistFilter === 'liked') {
      const liked = list.filter((g) => likedIds.includes(g.id));
      if (liked.length > 0) list = liked;
    } else if (playlistFilter === 'saved') {
      const saved = list.filter((g) => bookmarkedIds.includes(g.id));
      if (saved.length > 0) list = saved;
    } else if (playlistFilter === 'following') {
      const fol = list.filter((g) => followedHandles.includes(g.creatorHandle));
      if (fol.length > 0) list = fol;
    } else if (playlistFilter === 'mine') {
      const mine = list.filter((g) => g.isUserCreated || g.creatorHandle === user.handle);
      if (mine.length > 0) list = mine;
    }
    if (feedSort === 'trending') {
      list.sort((a, b) => b.livePlayers - a.livePlayers);
    }
    return list;
  }, [games, feedSort, playlistFilter, likedIds, bookmarkedIds, followedHandles, user.handle]);

  const activeFeedGame = feedGames[currentIndex % Math.max(1, feedGames.length)] ?? games[0];
  const unreadNotifications = notifications.filter((n) => n.unread).length;

  const isBottomSheetOpen =
    activeSheet === 'share' ||
    activeSheet === 'comments' ||
    activeSheet === 'tweak' ||
    activeSheet === 'editor' ||
    activeSheet === 'notifications' ||
    activeSheet === 'create' ||
    activeSheet === 'creator' ||
    activeSheet === 'quests' ||
    activeSheet === 'history';

  const isAnyOverlayOpen =
    isBottomSheetOpen || Boolean(publishTarget) || drawerOpen || activeSheet === 'settings';

  const isFeedPaused =
    isAnyOverlayOpen || drawerClosingHold || activeTab !== 'feed' || isPageHidden;

  useEffect(() => {
    if (isAnyOverlayOpen) {
      setIsViewportAnimating(true);
    }
  }, [isAnyOverlayOpen]);

  const unclaimedQuests = useMemo(
    () => quests.filter((q) => !q.claimed && q.progress >= q.target).length,
    [quests]
  );

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      storageService.setSettings(next);
      return next;
    });
  }, []);

  const handleUpdateUser = useCallback(
    (patch: Partial<UserProfile>) => {
      setUser((prev) => {
        const merged = { ...prev, ...patch };
        const evalRes = evaluateVerification(merged, merged.email ?? settings.email, drafts, games);
        const next: UserProfile = {
          ...merged,
          verified: evalRes.isVerified,
          isVerified: evalRes.isVerified,
        };
        storageService.setUser(next);
        return next;
      });
    },
    [drafts, games, settings.email]
  );

  const handleSaveEmail = useCallback(
    (email: string, emailVerified: boolean) => {
      setSettings((prev) => {
        const next = { ...prev, email, emailVerified };
        storageService.setSettings(next);
        return next;
      });
      setUser((prev) => {
        const merged: UserProfile = { ...prev, email, emailVerified };
        const evalRes = evaluateVerification(merged, email, drafts, games);
        const next: UserProfile = {
          ...merged,
          verified: evalRes.isVerified,
          isVerified: evalRes.isVerified,
        };
        storageService.setUser(next);
        return next;
      });
    },
    [drafts, games]
  );

  const handleScoreUpdate = useCallback(
    (gameId: string, score: number, isGameOver: boolean) => {
      setBestScores((prev) => {
        const current = prev[gameId] ?? 0;
        if (score > current) {
          const updated = { ...prev, [gameId]: score };
          storageService.setBestScore(gameId, score);
          if (isGameOver) storageService.flushNow();
          return updated;
        }
        return prev;
      });
      if (isGameOver) {
        const g = games.find((item) => item.id === gameId);
        if (g) {
          const best = Math.max(bestScores[gameId] ?? 0, score);
          const nextHistory = storageService.addHistory({
            id: `hist-${Date.now()}`,
            gameId,
            title: g.title,
            posterVariant: g.posterVariant,
            score,
            best,
            playedAt: Date.now(),
          });
          setHistory(nextHistory);
        }
      }
    },
    [games, bestScores]
  );

  const handleToggleLike = useCallback((gameId: string) => {
    setLikedIds((prev) => {
      const exists = prev.includes(gameId);
      const next = exists ? prev.filter((id) => id !== gameId) : [...prev, gameId];
      storageService.setLikedIds(next);
      if (!exists) soundService.playLike();
      else soundService.playTick();
      return next;
    });
  }, []);

  const handleToggleBookmark = useCallback(
    (gameId: string) => {
      setBookmarkedIds((prev) => {
        const exists = prev.includes(gameId);
        const next = exists ? prev.filter((id) => id !== gameId) : [...prev, gameId];
        storageService.setBookmarkedIds(next);
        soundService.playTick();
        showToast(exists ? 'از ذخیره‌شده‌ها برداشته شد' : 'به ذخیره‌شده‌ها اضافه شد');
        return next;
      });
    },
    [showToast]
  );

  const handleToggleFollow = useCallback(
    (handle: string) => {
      setFollowedHandles((prev) => {
        const exists = prev.includes(handle);
        const next = exists ? prev.filter((h) => h !== handle) : [...prev, handle];
        storageService.setFollowedHandles(next);
        soundService.playToggle(!exists);
        showToast(exists ? `لغو دنبال @${handle}` : `@${handle} دنبال شد`);
        return next;
      });
    },
    [showToast]
  );

  const handleNextGame = useCallback(() => {
    setDeckDirection(1);
    setCurrentIndex((prev) => (prev + 1) % Math.max(1, feedGames.length));
    soundService.playSwipe();
  }, [feedGames.length]);

  const handlePreviousGame = useCallback(() => {
    setDeckDirection(-1);
    setCurrentIndex((prev) => Math.max(0, prev - 1));
    soundService.playSwipe();
  }, []);

  const handlePlayGameById = useCallback(
    (gameId: string) => {
      setPlaylistFilter('all');
      const idx = games.findIndex((g) => g.id === gameId);
      if (idx >= 0) {
        setDeckDirection(1);
        setCurrentIndex(idx);
      }
      setActiveTab('feed');
      soundService.playTick();
    },
    [games]
  );

  // Drive smooth build progress for any Draft currently in 'building' state
  const hasBuildingDrafts = drafts.some((d) => d.buildStatus === 'building');
  useEffect(() => {
    if (!hasBuildingDrafts) return;
    const timer = window.setInterval(() => {
      let finishedTitles: string[] = [];
      setDrafts((prev) => {
        let changed = false;
        const next = prev.map((d) => {
          if (d.buildStatus !== 'building') return d;
          changed = true;
          const nextProgress = Math.min(100, (d.buildProgress ?? 0) + 6);
          if (nextProgress >= 100) {
            finishedTitles.push(d.title);
            return {
              ...d,
              buildStatus: 'ready' as const,
              buildProgress: 100,
              buildStageLabel: 'آماده اجرا',
              updatedAt: Date.now(),
            };
          }
          const stageLabel =
            nextProgress < 30
              ? 'تحلیل ایده و فیزیک...'
              : nextProgress < 60
                ? 'تنظیم کنترل‌ها و صدا...'
                : nextProgress < 88
                  ? 'آماده‌سازی کاور و بررسی خطا...'
                  : 'نهایی‌سازی پیش‌نویس...';
          return {
            ...d,
            buildProgress: nextProgress,
            buildStageLabel: stageLabel,
          };
        });
        if (changed && finishedTitles.length > 0) {
          storageService.setDrafts(next);
          storageService.flushNow();
        }
        return changed ? next : prev;
      });
      if (finishedTitles.length > 0) {
        soundService.playBonus();
        showToast(`«${finishedTitles[0]}» در پیش‌نویس‌ها آماده شد!`);
      }
    }, 170);
    return () => window.clearInterval(timer);
  }, [hasBuildingDrafts, showToast]);

  const handleOpenEditorTarget = useCallback((target: EditorTarget) => {
    soundService.playTick();
    setEditorTarget(target);
    setActiveSheet('editor');
  }, []);

  const handleQueueBuild = useCallback(
    (payload: EditorSubmitPayload) => {
      const stamp = Date.now();
      const draftId = payload.existingDraftId || `draft-${stamp}`;
      const coverImage =
        payload.coverImage ||
        generateAutoCover(payload.title, payload.category, payload.config, payload.engineId);

      const newDraft: DraftItem = {
        id: draftId,
        title: payload.title,
        engineId: payload.engineId,
        posterVariant: payload.posterVariant,
        coverImage,
        category: payload.category,
        caption: payload.caption,
        hint: payload.hint,
        config: payload.config,
        updatedAt: stamp,
        isPublished: false,
        buildStatus: 'building',
        buildProgress: 8,
        buildStageLabel: 'تحلیل ایده و فیزیک...',
        buildStartedAt: stamp,
        buildPrompt: payload.buildPrompt,
        creatorHandle: user.handle,
        isRemix: payload.isRemix,
        sourceGameId: payload.sourceGameId,
        firstPromptAsked: payload.firstPromptAsked,
      };

      setDrafts((prev) => {
        const exists = prev.some((d) => d.id === draftId);
        const next = exists
          ? prev.map((d) => (d.id === draftId ? newDraft : d))
          : [newDraft, ...prev];
        storageService.setDrafts(next);
        return next;
      });

      if (payload.isRemix) {
        setQuests((prev) => {
          const next = prev.map((q) =>
            q.id === 'q2' ? { ...q, progress: Math.min(q.target, q.progress + 1) } : q
          );
          storageService.setQuests(next);
          return next;
        });
      }

      // Close Editor and land on Drafts so user watches the GPU-only halo build card
      setEditorTarget(null);
      setStudioInitialTab('drafts');
      setActiveSheet(null);
      setActiveTab('drafts');
      soundService.playTick();
      showToast(`«${payload.title}» وارد صف ساخت شد`);
    },
    [user.handle, showToast]
  );

  const handleAutoSaveDraft = useCallback(
    (payload: EditorSubmitPayload): string => {
      const stamp = Date.now();
      const draftId = payload.existingDraftId || `draft-${stamp}`;
      const cleanTitle = normalizeRemixTitle(payload.title, payload.isRemix);
      const coverImage =
        payload.coverImage ||
        generateAutoCover(cleanTitle, payload.category, payload.config, payload.engineId);

      const savedDraft: DraftItem = {
        id: draftId,
        title: cleanTitle,
        engineId: payload.engineId,
        posterVariant: payload.posterVariant,
        coverImage,
        category: payload.category,
        caption: payload.caption,
        hint: payload.hint,
        config: payload.config,
        customHtml: payload.customHtml,
        updatedAt: stamp,
        isPublished: false,
        buildStatus: 'ready',
        buildProgress: 100,
        buildStageLabel: 'آماده اجرا',
        buildPrompt: payload.buildPrompt,
        creatorHandle: user.handle,
        isRemix: payload.isRemix,
        sourceGameId: payload.sourceGameId,
        firstPromptAsked: payload.firstPromptAsked,
      };

      setDrafts((prev) => {
        const exists = prev.some((d) => d.id === draftId);
        const next = exists
          ? prev.map((d) => (d.id === draftId ? savedDraft : d))
          : [savedDraft, ...prev];
        storageService.setDrafts(next);
        return next;
      });
      return draftId;
    },
    [user.handle]
  );

  const handlePublishDraft = useCallback(
    (draft: DraftItem) => {
      if (draft.buildStatus === 'building') return;
      soundService.playTick();
      setPublishTarget({
        draftId: draft.id,
        title: normalizeRemixTitle(draft.title, draft.isRemix),
        caption: draft.caption || `ساخته‌شده توسط @${user.handle}`,
        hint: draft.hint,
        engineId: draft.engineId,
        posterVariant: draft.posterVariant,
        coverImage: draft.coverImage,
        category: draft.category,
        config: draft.config,
        customHtml: draft.customHtml,
        isRemix: draft.isRemix,
      });
    },
    [user.handle]
  );

  const handleConfirmPublish = useCallback(
    (finalData: { draftId?: string; title: string; coverImage?: string }) => {
      if (!publishTarget) return;
      const stamp = Date.now();
      const cleanTitle = normalizeRemixTitle(finalData.title, publishTarget.isRemix);
      const coverImage =
        finalData.coverImage ||
        publishTarget.coverImage ||
        generateAutoCover(cleanTitle, publishTarget.category, publishTarget.config, publishTarget.engineId);
      const pubGameId = `pub-${finalData.draftId ?? 'game'}-${stamp}`;

      const publishedGame: GameItem = {
        id: pubGameId,
        engineId: publishTarget.customHtml ? 'custom-html' : publishTarget.engineId,
        posterVariant: publishTarget.posterVariant,
        coverImage,
        title: cleanTitle,
        caption: publishTarget.caption || `ساخته‌شده توسط @${user.handle}`,
        hint: publishTarget.hint,
        category: publishTarget.category,
        creatorHandle: user.handle,
        creatorName: user.displayName,
        creatorVerified: user.verified,
        creatorAvatarId: user.avatarId,
        likes: 0,
        commentsCount: 0,
        remixes: 0,
        livePlayers: 16,
        challengeCode: `JRQ-${Math.floor(100 + Math.random() * 899)}`,
        config: publishTarget.config,
        customHtml: publishTarget.customHtml,
        isRemix: publishTarget.isRemix,
        isUserCreated: true,
        isPublishing: true,
        createdAt: stamp,
      };

      setGames((prev) => [publishedGame, ...prev]);
      if (finalData.draftId) {
        setDrafts((prev) => {
          const next = prev.map((d) =>
            d.id === finalData.draftId
              ? { ...d, title: cleanTitle, coverImage, isPublished: true, updatedAt: stamp }
              : d
          );
          storageService.setDrafts(next);
          return next;
        });
      }

      setPublishTarget(null);
      setEditorTarget(null);
      setActiveSheet(null);
      setPlaylistFilter('all');
      setCurrentIndex(0);
      setActiveTab('feed');
      showToast(`«${cleanTitle}» در حال منتشر شدن در فید...`);

      window.setTimeout(() => {
        setGames((prev) => {
          const next = prev.map((g) => (g.id === pubGameId ? { ...g, isPublishing: false } : g));
          storageService.setCustomGames(next.filter((g) => g.isUserCreated));
          storageService.flushNow();
          return next;
        });
        soundService.playBonus();
        showToast(`«${cleanTitle}» روی فید منتشر شد!`);
      }, 1150);
    },
    [publishTarget, user, showToast]
  );

  const handlePlayDraft = useCallback(
    (draft: DraftItem) => {
      if (draft.buildStatus === 'building') {
        showToast('بازی هنوز در حال ساخت است');
        return;
      }
      const existing = games.find((g) => g.title === draft.title && g.engineId === draft.engineId);
      if (existing) {
        handlePlayGameById(existing.id);
        return;
      }
      const tempGame: GameItem = {
        id: `draft-play-${draft.id}`,
        engineId: draft.engineId,
        posterVariant: draft.posterVariant,
        coverImage: draft.coverImage,
        title: draft.title,
        caption: draft.caption,
        hint: draft.hint,
        category: draft.category,
        creatorHandle: draft.creatorHandle || user.handle,
        creatorName: user.displayName,
        creatorVerified: user.verified,
        creatorAvatarId: user.avatarId,
        likes: 0,
        commentsCount: 0,
        remixes: 0,
        livePlayers: 1,
        challengeCode: 'JRQ-DRF',
        config: draft.config,
        isUserCreated: true,
        customHtml: draft.customHtml,
        createdAt: draft.updatedAt,
      };
      setGames((prev) => [tempGame, ...prev]);
      setCurrentIndex(0);
      setActiveTab('feed');
    },
    [games, user, handlePlayGameById, showToast]
  );

  const handleTweakDraft = useCallback(
    (draft: DraftItem) => {
      if (draft.buildStatus === 'building') return;
      handleOpenEditorTarget({
        source: 'draft',
        id: draft.id,
        title: draft.title,
        caption: draft.caption,
        hint: draft.hint,
        engineId: draft.engineId,
        posterVariant: draft.posterVariant,
        coverImage: draft.coverImage,
        category: draft.category,
        config: { ...draft.config, palette: { ...draft.config.palette } },
        customHtml: draft.customHtml,
        sourceGameId: draft.sourceGameId,
        firstPromptAsked: draft.firstPromptAsked ?? true,
      });
    },
    [handleOpenEditorTarget]
  );

  const handleDeleteDraft = useCallback((id: string) => {
    setDrafts((prev) => {
      const next = prev.filter((d) => d.id !== id);
      storageService.setDrafts(next);
      return next;
    });
    soundService.playTick();
    showToast('پیش‌نویس حذف شد');
  }, [showToast]);

  const handleAddComment = useCallback(
    (text: string) => {
      const gid = selectedGame?.id ?? activeFeedGame.id;
      const item: CommentItem = {
        id: `c-${Date.now()}`,
        gameId: gid,
        handle: user.handle,
        displayName: user.displayName,
        verified: user.verified,
        avatarId: user.avatarId,
        text,
        timeAgo: 'الان',
        likes: 0,
      };
      setCommentsMap((prev) => {
        const next = { ...prev, [gid]: [item, ...(prev[gid] ?? [])] };
        storageService.setComments(next);
        return next;
      });
      setGames((prev) =>
        prev.map((g) => (g.id === gid ? { ...g, commentsCount: g.commentsCount + 1 } : g))
      );
      soundService.playCopy();
    },
    [selectedGame, activeFeedGame, user]
  );

  const handleToggleCommentLike = useCallback(
    (commentId: string) => {
      const gid = selectedGame?.id ?? activeFeedGame.id;
      setCommentsMap((prev) => {
        const list = (prev[gid] ?? []).map((c) =>
          c.id === commentId
            ? { ...c, likedByMe: !c.likedByMe, likes: c.likes + (c.likedByMe ? -1 : 1) }
            : c
        );
        const next = { ...prev, [gid]: list };
        storageService.setComments(next);
        return next;
      });
      soundService.playTick();
    },
    [selectedGame, activeFeedGame]
  );

  const handleClaimQuest = useCallback(
    (questId: string) => {
      setQuests((prev) => {
        const q = prev.find((i) => i.id === questId);
        if (!q || q.claimed || q.progress < q.target) return prev;
        handleUpdateUser({ coins: user.coins + q.rewardCoins });
        soundService.playBonus();
        showToast(`${toPersianDigits(q.rewardCoins)} سکه به حسابت اضافه شد!`);
        const next = prev.map((i) => (i.id === questId ? { ...i, claimed: true } : i));
        storageService.setQuests(next);
        return next;
      });
    },
    [handleUpdateUser, user.coins, showToast]
  );

  const handleOpenSettings = useCallback(() => {
    soundService.playTick();
    setActiveSheet('settings');
  }, []);

  const handleOpenShareProfile = useCallback(() => {
    setShareMode('profile');
    setActiveSheet('share');
    soundService.playTick();
  }, []);

  const handleOpenQuests = useCallback(() => setActiveSheet('quests'), []);
  const handleOpenHistory = useCallback(() => setActiveSheet('history'), []);
  const handleOpenCreate = useCallback(() => {
    soundService.playTick();
    setActiveSheet('create');
  }, []);
  const handleCloseSheet = useCallback(() => setActiveSheet(null), []);
  const handleSelectTab = useCallback((tab: AppTab) => {
    perfMonitor.markTabSwitchStart(tab);
    setFocusExploreSearch(false);
    setActiveTab(tab);
    soundService.playTick();
  }, []);
  const handleClearHistory = useCallback(() => {
    storageService.clearHistory();
    setHistory([]);
  }, []);
  const handleUnblock = useCallback(
    (handle: string) => {
      setBlocked((prev) => {
        const next = prev.filter((b) => b.handle !== handle);
        storageService.setBlocked(next);
        return next;
      });
      showToast(`@${handle} رفع بلاک شد`);
    },
    [showToast]
  );
  const handleResetScores = useCallback(() => {
    storageService.resetScoresAndCache();
    setBestScores({});
    setHistory([]);
  }, []);

  const selectedCreator = selectedCreatorHandle
    ? CREATORS_MAP[selectedCreatorHandle] ?? null
    : null;
  const creatorGames = selectedCreatorHandle
    ? games.filter((g) => g.creatorHandle === selectedCreatorHandle)
    : [];

  // GPU compositor-only depth scaling & drawer push (ARCH-ROOT-COMPOSITOR: ZERO filter/borderRadius animation!)
  const viewportAnimate = drawerOpen
    ? { x: '-78%', scale: 0.9, y: 0 }
    : isBottomSheetOpen
      ? { x: 0, scale: 0.93, y: 8 }
      : { x: 0, scale: 1, y: 0 };

  const scrimOpacity = isBottomSheetOpen ? 0.5 : drawerOpen ? 0.35 : 0;

  return (
    <MotionConfig reducedMotion={settings.springMotion ? 'user' : 'always'}>
      <div className="jaraqeh-backdrop">
        <div
          className="jaraqeh-shell"
          data-overlay-open={isAnyOverlayOpen ? 'true' : 'false'}
        >
        {/* Main receding / sliding app viewport (transform-only GPU layer) */}
        <motion.main
          animate={viewportAnimate}
          transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
          onAnimationStart={() => setIsViewportAnimating(true)}
          onAnimationComplete={() => setIsViewportAnimating(false)}
          className={`relative h-full w-full overflow-hidden bg-black origin-center ${
            isViewportAnimating || isAnyOverlayOpen ? 'gpu-promoting' : ''
          }`}
        >
          {/* ARCH-KEEP-ALIVE: Permanent stacked tabs hibernated with CSS contain: strict */}
          <div className="relative h-full w-full overflow-hidden">
            <div
              className="keep-alive-tab"
              data-tab-active={activeTab === 'feed' ? 'true' : 'false'}
              aria-hidden={activeTab !== 'feed'}
            >
              <ErrorBoundary fallbackTitle="فید متوقف شد">
                <FeedView
                  games={feedGames}
                  currentIndex={currentIndex}
                  direction={deckDirection}
                  feedSort={feedSort}
                  unreadNotifications={unreadNotifications}
                  bestScores={bestScores}
                  likedIds={likedIds}
                  bookmarkedIds={bookmarkedIds}
                  followedHandles={followedHandles}
                  soundEnabled={settings.soundEnabled}
                  showHint={settings.showFeedHint}
                  autoNextOnGameOver={settings.autoNextOnGameOver}
                  springEnabled={springEnabled}
                  isPaused={isFeedPaused}
                  isTabActive={activeTab === 'feed'}
                  onChangeSort={(s) => {
                    setFeedSort(s);
                    setCurrentIndex(0);
                    soundService.playTick();
                  }}
                  onOpenDrawer={() => {
                    soundService.playTick();
                    handleOpenDrawer();
                  }}
                  onOpenSearch={() => {
                    perfMonitor.markTabSwitchStart('explore');
                    setFocusExploreSearch(true);
                    setActiveTab('explore');
                    soundService.playTick();
                  }}
                  onOpenNotifications={() => {
                    soundService.playTick();
                    setActiveSheet('notifications');
                  }}
                  onScoreUpdate={handleScoreUpdate}
                  onToggleLike={handleToggleLike}
                  onOpenComments={(gid) => {
                    setSelectedGame(games.find((g) => g.id === gid) ?? activeFeedGame);
                    setActiveSheet('comments');
                    soundService.playTick();
                  }}
                  onOpenTweak={(game) => {
                    handleOpenEditorTarget({
                      source: 'remix',
                      id: game.id,
                      title: game.title,
                      caption: game.caption,
                      hint: game.hint,
                      engineId: game.engineId,
                      posterVariant: game.posterVariant,
                      coverImage: game.coverImage,
                      category: game.category,
                      config: { ...game.config, palette: { ...game.config.palette } },
                      customHtml: game.customHtml,
                      sourceGameId: game.id,
                      firstPromptAsked: false,
                    });
                  }}
                  onOpenShare={(game) => {
                    setSelectedGame(game);
                    setShareMode('game');
                    setActiveSheet('share');
                    soundService.playTick();
                  }}
                  onToggleBookmark={handleToggleBookmark}
                  onToggleMute={() => {
                    handleUpdateSettings({ soundEnabled: !settings.soundEnabled });
                    showToast(settings.soundEnabled ? 'صدا قطع شد' : 'صدا وصل شد');
                  }}
                  onToggleFollow={handleToggleFollow}
                  onOpenCreator={(handle) => {
                    setSelectedCreatorHandle(handle);
                    setActiveSheet('creator');
                    soundService.playTick();
                  }}
                  onNextGame={handleNextGame}
                  onPreviousGame={handlePreviousGame}
                />
              </ErrorBoundary>
            </div>

            <div
              className="keep-alive-tab"
              data-tab-active={activeTab === 'explore' ? 'true' : 'false'}
              aria-hidden={activeTab !== 'explore'}
            >
              <ErrorBoundary fallbackTitle="کاوش متوقف شد">
                <ExploreView
                  games={games}
                  initialFocusSearch={focusExploreSearch}
                  springEnabled={springEnabled}
                  isTabActive={activeTab === 'explore'}
                  onPlayGame={handlePlayGameById}
                />
              </ErrorBoundary>
            </div>

            <div
              className="keep-alive-tab"
              data-tab-active={activeTab === 'drafts' ? 'true' : 'false'}
              aria-hidden={activeTab !== 'drafts'}
            >
              <ErrorBoundary fallbackTitle="ساخته‌ها متوقف شد">
                <DraftsView
                  drafts={drafts}
                  userHandle={user.handle}
                  springEnabled={springEnabled}
                  isTabActive={activeTab === 'drafts'}
                  onPlayDraft={handlePlayDraft}
                  onTweakDraft={handleTweakDraft}
                  onPublishDraft={handlePublishDraft}
                  onDeleteDraft={handleDeleteDraft}
                  onOpenCreate={() => {
                    setStudioInitialTab('prompt');
                    setActiveSheet('create');
                  }}
                />
              </ErrorBoundary>
            </div>

            <div
              className="keep-alive-tab"
              data-tab-active={activeTab === 'profile' ? 'true' : 'false'}
              aria-hidden={activeTab !== 'profile'}
            >
              <ErrorBoundary fallbackTitle="پروفایل متوقف شد">
                <ProfileView
                  user={user}
                  games={games}
                  drafts={drafts}
                  likedIds={likedIds}
                  bookmarkedIds={bookmarkedIds}
                  history={history}
                  bestScores={bestScores}
                  unclaimedQuests={unclaimedQuests}
                  springEnabled={springEnabled}
                  isTabActive={activeTab === 'profile'}
                  email={settings.email}
                  onUpdateUser={handleUpdateUser}
                  onSaveEmail={handleSaveEmail}
                  onToast={showToast}
                  onOpenSettings={handleOpenSettings}
                  onShareProfile={handleOpenShareProfile}
                  onOpenQuests={handleOpenQuests}
                  onOpenHistory={handleOpenHistory}
                  onPlayGame={handlePlayGameById}
                  onOpenCreate={handleOpenCreate}
                  onGoToFeed={() => handleSelectTab('feed')}
                />
              </ErrorBoundary>
            </div>
          </div>

          {/* Floating Split Liquid Glass Dock */}
          <FloatingSplitDock
            activeTab={activeTab}
            draftsBadgeCount={drafts.length}
            springEnabled={springEnabled}
            onSelectTab={handleSelectTab}
            onNextGame={handleNextGame}
            onOpenCreate={handleOpenCreate}
          />
        </motion.main>

        {/* Opacity-only sibling scrim above receding viewport (ARCH-ROOT-COMPOSITOR) */}
        <motion.div
          aria-hidden="true"
          animate={{ opacity: scrimOpacity }}
          transition={{ duration: springEnabled ? 0.22 : 0.01 }}
          className="pointer-events-none absolute inset-0 z-30 bg-black"
        />

        {/* Slide-Out Playlists Drawer */}
        <ErrorBoundary fallbackTitle="فهرست پلی‌لیست‌ها متوقف شد" onRetry={handleCloseDrawer}>
          <PlaylistsDrawer
            open={drawerOpen}
            games={games}
            likedIds={likedIds}
            bookmarkedIds={bookmarkedIds}
            historyCount={history.length}
            springEnabled={springEnabled}
            onClose={handleCloseDrawer}
            onSelectFilter={(filter) => {
              setPlaylistFilter(filter);
              setCurrentIndex(0);
              setActiveTab('feed');
            }}
            onPlayGame={handlePlayGameById}
            onOpenSettings={() => setActiveSheet('settings')}
            onOpenHistory={() => setActiveSheet('history')}
          />
        </ErrorBoundary>

        {/* Animated Liquid Glass Share Sheet */}
        <ErrorBoundary fallbackTitle="اشتراک‌گذاری متوقف شد" onRetry={handleCloseSheet}>
          <ShareSheet
            open={activeSheet === 'share'}
            game={selectedGame ?? activeFeedGame}
            profile={user}
            mode={shareMode}
            springEnabled={springEnabled}
            onClose={handleCloseSheet}
            onToast={showToast}
          />
        </ErrorBoundary>

        {/* Comments Sheet */}
        <ErrorBoundary fallbackTitle="نظرات متوقف شد" onRetry={handleCloseSheet}>
          <CommentsSheet
            open={activeSheet === 'comments'}
            gameTitle={(selectedGame ?? activeFeedGame).title}
            comments={commentsMap[(selectedGame ?? activeFeedGame).id] ?? []}
            springEnabled={springEnabled}
            onClose={handleCloseSheet}
            onSubmitComment={handleAddComment}
            onToggleCommentLike={handleToggleCommentLike}
          />
        </ErrorBoundary>

        {/* Agentic Chat Game & Remix Editor (V4.4) */}
        <ErrorBoundary fallbackTitle="چت ادیتور متوقف شد" actionLabel="رفع خطا" onRetry={handleCloseSheet}>
          <GameEditorView
            open={activeSheet === 'editor'}
            target={editorTarget}
            springEnabled={springEnabled}
            userHandle={user.handle}
            onClose={handleCloseSheet}
            onAutoSaveDraft={handleAutoSaveDraft}
            onOpenPublish={(payload) => setPublishTarget(payload)}
            onToast={showToast}
          />
        </ErrorBoundary>

        {/* Create Studio Sheet (Loopit hub: Prompt + Templates + Drafts) */}
        <ErrorBoundary fallbackTitle="استودیو ساخت متوقف شد" actionLabel="رفع خطا" onRetry={handleCloseSheet}>
          <CreateStudioSheet
            open={activeSheet === 'create'}
            springEnabled={springEnabled}
            drafts={drafts}
            userHandle={user.handle}
            initialTab={studioInitialTab}
            onClose={handleCloseSheet}
            onQueueBuild={handleQueueBuild}
            onOpenEditorTarget={handleOpenEditorTarget}
            onPlayDraft={handlePlayDraft}
            onPublishDraft={handlePublishDraft}
            onDeleteDraft={handleDeleteDraft}
            onToast={showToast}
          />
        </ErrorBoundary>

        {/* Notifications Sheet */}
        <ErrorBoundary fallbackTitle="اعلان‌ها متوقف شد" onRetry={handleCloseSheet}>
          <NotificationsSheet
            open={activeSheet === 'notifications'}
            notifications={notifications}
            springEnabled={springEnabled}
            onClose={handleCloseSheet}
            onMarkAllRead={() => {
              setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
              showToast('همه اعلان‌ها خوانده شد');
            }}
            onSelectNotification={(item) => {
              setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, unread: false } : n)));
              setActiveSheet(null);
              if (item.gameId) handlePlayGameById(item.gameId);
            }}
          />
        </ErrorBoundary>

        {/* Creator Profile Sheet */}
        <ErrorBoundary fallbackTitle="پروفایل سازنده متوقف شد" onRetry={handleCloseSheet}>
          <CreatorModal
            open={activeSheet === 'creator'}
            creator={selectedCreator}
            games={creatorGames}
            followed={selectedCreatorHandle ? followedHandles.includes(selectedCreatorHandle) : false}
            springEnabled={springEnabled}
            onClose={handleCloseSheet}
            onToggleFollow={handleToggleFollow}
            onPlayGame={handlePlayGameById}
          />
        </ErrorBoundary>

        {/* Quests / Creator Hub Sheet */}
        <ErrorBoundary fallbackTitle="ماموریت‌ها متوقف شد" onRetry={handleCloseSheet}>
          <AnimatePresence>
            {activeSheet === 'quests' && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={handleCloseSheet}
                  className="absolute inset-0 z-40 bg-black/52"
                />
                <motion.div
                  role="dialog"
                  aria-label="مرکز سازنده"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
                  className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 rounded-t-[32px] px-4 pb-7 pt-2.5"
                >
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
                  <div className="mb-4 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <TrophyIcon size={18} className="text-[#FF9F0A]" />
                      <h2 className="text-[16px] font-extrabold text-white">ماموریت‌ها و جوایز</h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleCloseSheet}
                      aria-label="بستن"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                    >
                      <CloseIcon size={17} />
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {quests.map((q) => {
                      const ready = q.progress >= q.target && !q.claimed;
                      const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
                      return (
                        <div key={q.id} className="glass-static contain-card rounded-[20px] p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-[13.5px] font-bold text-white">{q.title}</div>
                              <div className="text-[11.5px] text-white/60">{q.subtitle}</div>
                            </div>
                            <button
                              type="button"
                              disabled={!ready}
                              onClick={() => handleClaimQuest(q.id)}
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11.5px] font-bold tabular-nums ${
                                q.claimed
                                  ? 'bg-[#30D158]/20 text-[#30D158]'
                                  : ready
                                    ? 'liquid-glass-bright text-[#09090B] cursor-pointer'
                                    : 'bg-white/10 text-white/60'
                              }`}
                            >
                              <CoinIcon size={13} />
                              {q.claimed ? 'دریافت شد' : toPersianDigits(q.rewardCoins)}
                            </button>
                          </div>
                          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                            <div className="h-full rounded-full bg-[#FF9F0A]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </ErrorBoundary>

        {/* History Sheet */}
        <ErrorBoundary fallbackTitle="تاریخچه متوقف شد" onRetry={handleCloseSheet}>
          <AnimatePresence>
            {activeSheet === 'history' && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={handleCloseSheet}
                  className="absolute inset-0 z-40 bg-black/52"
                />
                <motion.div
                  role="dialog"
                  aria-label="تاریخچه بازی‌ها"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={getSpring(SPRING_IOS_SHEET, springEnabled)}
                  className="liquid-glass-sheet absolute inset-x-0 bottom-0 z-50 flex max-h-[70%] flex-col rounded-t-[32px] px-4 pb-7 pt-2.5"
                >
                  <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/25" />
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[16px] font-extrabold text-white">تاریخچه بازی‌ها</h2>
                    <button
                      type="button"
                      onClick={handleCloseSheet}
                      aria-label="بستن"
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                    >
                      <CloseIcon size={17} />
                    </button>
                  </div>
                  <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto">
                    {history.length === 0 ? (
                      <p className="py-8 text-center text-[13px] text-white/55">هنوز دوری ثبت نشده.</p>
                    ) : (
                      history.map((h) => (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => {
                            setActiveSheet(null);
                            handlePlayGameById(h.gameId);
                          }}
                          className="glass-static contain-card flex w-full items-center justify-between rounded-[18px] p-2.5 text-right cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="h-12 w-9 overflow-hidden rounded-lg">
                              <GamePosterArtwork variant={h.posterVariant} />
                            </div>
                            <div>
                              <div className="text-[13px] font-bold text-white">{h.title}</div>
                              <div className="text-[11px] text-white/55 tabular-nums">
                                امتیاز {toPersianDigits(h.score)}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11.5px] font-semibold text-[#FF9F0A] tabular-nums">
                            رکورد {toPersianDigits(h.best)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </ErrorBoundary>

        {/* Full Grouped Liquid Glass Settings View */}
        <ErrorBoundary fallbackTitle="تنظیمات متوقف شد" onRetry={handleCloseSheet}>
          <SettingsView
            open={activeSheet === 'settings'}
            user={user}
            settings={settings}
            drafts={drafts}
            games={games}
            history={history}
            blocked={blocked}
            onClose={handleCloseSheet}
            onUpdateSettings={handleUpdateSettings}
            onSaveEmail={handleSaveEmail}
            onClearHistory={handleClearHistory}
            onUnblock={handleUnblock}
            onResetScores={handleResetScores}
            onToast={showToast}
          />
        </ErrorBoundary>

        {/* Finalize Title & Cover Publish Sheet */}
        <ErrorBoundary fallbackTitle="انتشار متوقف شد" onRetry={() => setPublishTarget(null)}>
          <PublishSheet
            open={Boolean(publishTarget)}
            target={publishTarget}
            springEnabled={springEnabled}
            userHandle={user.handle}
            onClose={() => setPublishTarget(null)}
            onConfirmPublish={handleConfirmPublish}
            onToast={showToast}
          />
        </ErrorBoundary>

        {/* Isolated Event-Bus Toast Host */}
        <ToastHost />

        {/* Live Floating FPS & Telemetry HUD (Zero React Re-renders, never overlaps bottom chat controls) */}
        <FpsHudOverlay
          visible={settings.showFpsHud}
          topMode={activeSheet === 'editor' || activeSheet === 'create' || Boolean(publishTarget)}
        />
        </div>
      </div>
    </MotionConfig>
  );
}
