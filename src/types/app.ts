export type EngineId = 'spark-bounce' | 'flux-pop' | 'pocket-grid' | 'studio-stack' | 'rooftop-hop' | 'custom-html';

export type AppTab = 'feed' | 'explore' | 'drafts' | 'profile';

export type FeedSort = 'for-you' | 'trending';

export type GameCategory = 'همه' | 'مسابقه‌ای' | 'پازل' | 'رفلکس' | 'آرکید';

export type GlassQuality = 'full' | 'eco';

export type ActiveSheet =
  | null
  | 'share'
  | 'comments'
  | 'tweak'
  | 'editor'
  | 'notifications'
  | 'create'
  | 'creator'
  | 'settings'
  | 'quests'
  | 'history';

export interface GamePalette {
  id: string;
  label: string;
  bg: string;
  surface: string;
  primary: string;
  secondary: string;
  accent: string;
  ink: string;
}

export interface GameConfig {
  speed: number; // 0.6 to 1.6
  difficulty: number; // 0.6 to 1.6
  sensitivity: number; // 0.6 to 1.6
  hueShift: number; // -45 to 45
  paletteId: string;
  palette: GamePalette;
  gridSize?: 4 | 5;
  doublePoints?: boolean;
  extraGrace?: boolean;
  fastCombo?: boolean;
  lowGravity?: boolean;
  objectScale?: number; // 0.75 to 1.4
  soundMood?: 'crisp' | 'chill' | 'arcade';
  interactionMode?: 'tap' | 'swipe' | 'reflex';
}

export interface CreatorProfile {
  handle: string;
  displayName: string;
  verified: boolean;
  avatarId: number;
  bio: string;
  followers: number;
  following: number;
  plays: number;
  gamesCount: number;
}

export interface GameItem {
  id: string;
  engineId: EngineId;
  posterVariant: string;
  coverImage?: string;
  title: string;
  caption: string;
  hint: string;
  category: Exclude<GameCategory, 'همه'>;
  creatorHandle: string;
  creatorName: string;
  creatorVerified: boolean;
  creatorAvatarId: number;
  likes: number;
  commentsCount: number;
  remixes: number;
  livePlayers: number;
  challengeCode: string;
  config: GameConfig;
  isUserCreated?: boolean;
  isRemix?: boolean;
  isPublishing?: boolean;
  customHtml?: string;
  createdAt: number;
}

export type DraftBuildStatus = 'building' | 'ready' | 'error';

export interface DraftItem {
  id: string;
  title: string;
  engineId: EngineId;
  posterVariant: string;
  coverImage?: string;
  category: Exclude<GameCategory, 'همه'>;
  caption: string;
  hint: string;
  config: GameConfig;
  updatedAt: number;
  isPublished?: boolean;
  customHtml?: string;
  buildStatus?: DraftBuildStatus;
  buildProgress?: number; // 0 to 100
  buildStageLabel?: string;
  buildStartedAt?: number;
  buildPrompt?: string;
  creatorHandle?: string;
  isRemix?: boolean;
  sourceGameId?: string;
  lastError?: string | null;
  firstPromptAsked?: boolean;
}

export interface CommentItem {
  id: string;
  gameId: string;
  handle: string;
  displayName: string;
  verified: boolean;
  avatarId: number;
  text: string;
  timeAgo: string;
  likes: number;
  likedByMe?: boolean;
}

export interface NotificationItem {
  id: string;
  type: 'like' | 'remix' | 'follow' | 'challenge' | 'comment';
  actorHandle: string;
  actorName: string;
  verified: boolean;
  avatarId: number;
  message: string;
  timeAgo: string;
  unread: boolean;
  gameId?: string;
}

export interface HistoryEntry {
  id: string;
  gameId: string;
  title: string;
  posterVariant: string;
  score: number;
  best: number;
  playedAt: number;
}

export interface QuestItem {
  id: string;
  title: string;
  subtitle: string;
  progress: number;
  target: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface BlockedAccount {
  handle: string;
  displayName: string;
  avatarId: number;
  blockedAt: string;
}

export interface AppSettings {
  glassQuality: GlassQuality;
  springMotion: boolean;
  soundEnabled: boolean;
  soundVolume: number; // 0 to 1
  hapticsEnabled: boolean;
  showFeedHint: boolean;
  autoNextOnGameOver: boolean;
  showFpsHud: boolean;
  email: string;
  emailVerified?: boolean;
}

export interface UserProfile {
  handle: string;
  displayName: string;
  verified: boolean;
  isVerified?: boolean;
  isOfficialCreator?: boolean;
  email?: string;
  emailVerified?: boolean;
  avatarId: number;
  bio: string;
  coins: number;
  streakDays: number;
  followers: number;
  following: number;
}

export interface QuickFriend {
  id: string;
  handle: string;
  displayName: string;
  verified: boolean;
  avatarId: number;
}

export interface GameHudSnapshot {
  score: number;
  best: number;
  combo: number;
  level: number;
  status: 'playing' | 'gameover';
  callout?: string;
}

export interface TweakableMiniGameEngine {
  start(): void;
  restart(): void;
  destroy(): void;
  pause(): void;
  resume(): void;
  updateConfig(config: GameConfig): void;
  resize(width: number, height: number): void;
  triggerPrimaryDown(x: number, y: number): void;
  triggerPrimaryMove?(x: number, y: number): void;
  triggerPrimaryUp(): void;
}
