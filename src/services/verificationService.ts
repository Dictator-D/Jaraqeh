import type { DraftItem, GameItem, UserProfile } from '../types/app';
import { getWorkerBaseUrl } from './workerConfig';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Curated official creator/admin handles that receive Verified status manually.
 * Regular accounts (including new players like @player_jaraqeh) start with isVerified: false.
 */
export const OFFICIAL_VERIFIED_HANDLES = new Set(['jaraqeh', 'jaraqeh_official']);

export type EmailStatus = 'empty' | 'unverified' | 'verified';

export interface EmailValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateEmail(raw: string): EmailValidationResult {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      normalized,
      error: 'لطفاً آدرس ایمیل را وارد کن.',
    };
  }
  if (!EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'فرمت ایمیل معتبر نیست (مثال: name@example.com).',
    };
  }
  return { valid: true, normalized };
}

export function getEmailStatus(email?: string, emailVerified?: boolean): EmailStatus {
  const clean = (email ?? '').trim();
  if (!clean || !EMAIL_REGEX.test(clean)) return 'empty';
  return emailVerified ? 'verified' : 'unverified';
}

export function getEmailStatusLabel(status: EmailStatus): string {
  switch (status) {
    case 'verified':
      return 'تأییدشده';
    case 'unverified':
      return 'ثبت‌شده (تأییدنشده)';
    case 'empty':
    default:
      return 'ثبت‌نشده';
  }
}

export interface VerificationEvaluation {
  isVerified: boolean;
  isOfficial: boolean;
  emailStatus: EmailStatus;
  emailStatusLabel: string;
  hasValidEmail: boolean;
  emailVerified: boolean;
  hasPublishedGame: boolean;
  profileCompleted: boolean;
  publishedCount: number;
  reason: 'official' | 'email_and_activity' | 'none';
}

/**
 * Single source of truth for real Verified Badge eligibility:
 * - Official/Admin handle (explicit list or isOfficialCreator flag), OR
 * - Verified email (emailVerified === true) AND (at least 1 published game OR completed profile).
 * Unverified emails NEVER grant the blue badge.
 */
export function evaluateVerification(
  user: UserProfile,
  email: string | undefined,
  drafts: DraftItem[],
  games: GameItem[]
): VerificationEvaluation {
  const effectiveEmail = (email ?? user.email ?? '').trim();
  const emailVerified = Boolean(user.emailVerified);
  const emailStatus = getEmailStatus(effectiveEmail, emailVerified);
  const hasValidEmail = emailStatus !== 'empty';

  const publishedDrafts = drafts.filter((d) => Boolean(d.isPublished)).length;
  const userPublishedGames = games.filter(
    (g) => Boolean(g.isUserCreated) || g.creatorHandle === user.handle
  ).length;
  const publishedCount = Math.max(publishedDrafts, userPublishedGames);
  const hasPublishedGame = publishedCount >= 1;

  const profileCompleted =
    user.displayName.trim().length >= 2 && user.bio.trim().length >= 8;

  const isOfficial =
    Boolean(user.isOfficialCreator) ||
    OFFICIAL_VERIFIED_HANDLES.has(user.handle.trim().toLowerCase());

  if (isOfficial) {
    return {
      isVerified: true,
      isOfficial: true,
      emailStatus,
      emailStatusLabel: getEmailStatusLabel(emailStatus),
      hasValidEmail,
      emailVerified,
      hasPublishedGame,
      profileCompleted,
      publishedCount,
      reason: 'official',
    };
  }

  if (emailVerified && hasValidEmail && (hasPublishedGame || profileCompleted)) {
    return {
      isVerified: true,
      isOfficial: false,
      emailStatus,
      emailStatusLabel: getEmailStatusLabel(emailStatus),
      hasValidEmail,
      emailVerified: true,
      hasPublishedGame,
      profileCompleted,
      publishedCount,
      reason: 'email_and_activity',
    };
  }

  return {
    isVerified: false,
    isOfficial: false,
    emailStatus,
    emailStatusLabel: getEmailStatusLabel(emailStatus),
    hasValidEmail,
    emailVerified,
    hasPublishedGame,
    profileCompleted,
    publishedCount,
    reason: 'none',
  };
}

export interface SubmitEmailResult {
  ok: boolean;
  email: string;
  emailVerified: false;
  message: string;
  syncedWithBackend: boolean;
}

/**
 * Ready backend hook for `POST /api/account/email`.
 * Validates email, notifies Worker if configured, and ALWAYS keeps
 * emailVerified: false until a real email-verification backend confirms ownership.
 */
export async function submitAccountEmail(
  rawEmail: string,
  handle: string
): Promise<SubmitEmailResult> {
  const check = validateEmail(rawEmail);
  if (!check.valid) {
    return {
      ok: false,
      email: check.normalized,
      emailVerified: false,
      message: check.error ?? 'فرمت ایمیل نامعتبر است.',
      syncedWithBackend: false,
    };
  }

  const workerBase = getWorkerBaseUrl();
  if (workerBase) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${workerBase}/api/account/email`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ email: check.normalized, handle }),
      });
      if (res.ok) {
        const json = (await res.json().catch(() => null)) as { message?: string } | null;
        return {
          ok: true,
          email: check.normalized,
          emailVerified: false,
          message:
            json?.message ||
            'ایمیل ثبت شد و در انتظار تأیید نهایی است (سرویس ارسال لینک تأیید هنوز متصل نشده).',
          syncedWithBackend: true,
        };
      }
    } catch {
      // Fallback cleanly to local storage persistence without throwing
    } finally {
      window.clearTimeout(timer);
    }
  }

  return {
    ok: true,
    email: check.normalized,
    emailVerified: false,
    message: 'ایمیل ثبت شد و در انتظار تأیید نهایی است.',
    syncedWithBackend: false,
  };
}
