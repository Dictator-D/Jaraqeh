import { memo, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { AppSettings, BlockedAccount, DraftItem, GameItem, HistoryEntry, UserProfile } from '../types/app';
import { copyTextSafe, toPersianDigits } from '../data/initialData';
import { SPRING_IOS_SHEET, SPRING_TACTILE_TAP, getSpring } from '../constants/motion';
import { soundService } from '../services/soundService';
import { perfMonitor, type PerfSnapshot } from '../services/perfMonitor';
import {
  evaluateVerification,
  submitAccountEmail,
  validateEmail,
} from '../services/verificationService';
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  JaraqehWordmark,
  QrIcon,
  ShieldIcon,
  VerifiedBadge,
} from './Icons';

interface SettingsViewProps {
  open: boolean;
  user: UserProfile;
  settings: AppSettings;
  drafts?: DraftItem[];
  games?: GameItem[];
  history: HistoryEntry[];
  blocked: BlockedAccount[];
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSaveEmail?: (email: string, emailVerified: boolean) => void;
  onClearHistory: () => void;
  onUnblock: (handle: string) => void;
  onResetScores: () => void;
  onToast: (msg: string) => void;
}

function IosToggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <motion.button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      whileTap="tap"
      onClick={() => {
        soundService.playToggle(!checked);
        onChange(!checked);
      }}
      className={`relative flex h-[30px] w-[50px] shrink-0 items-center rounded-full p-[2.5px] transition-colors cursor-pointer ${
        checked ? 'bg-[#30D158]' : 'bg-white/20'
      }`}
    >
      <motion.span
        layout
        variants={{ tap: { width: 29 } }}
        transition={{ type: 'spring', stiffness: 520, damping: 30 }}
        className={`block h-[25px] w-[25px] rounded-full bg-white shadow-md ${
          checked ? 'mr-auto' : 'ml-auto'
        }`}
      />
    </motion.button>
  );
}

// Deterministic custom SVG QR matrix (non-external, crisp)
function ProfileQrSvg({ seed }: { seed: string }) {
  const cells = 17;
  const rects: Array<{ x: number; y: number }> = [];
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const isFinder = (r: number, c: number) =>
    (r < 5 && c < 5) || (r < 5 && c >= cells - 5) || (r >= cells - 5 && c < 5);

  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      if (isFinder(r, c)) {
        const lr = r < 5 ? r : r - (cells - 5);
        const lc = c < 5 ? c : c - (cells - 5);
        const border = lr === 0 || lr === 4 || lc === 0 || lc === 4;
        const center = lr === 2 && lc === 2;
        if (border || center) rects.push({ x: c, y: r });
      } else {
        const bit = Math.abs(Math.imul(h ^ (r * 31 + c * 17), 2654435761)) % 3;
        if (bit === 0) rects.push({ x: c, y: r });
      }
    }
  }
  return (
    <svg viewBox={`0 0 ${cells + 2} ${cells + 2}`} className="h-44 w-44 rounded-2xl bg-white p-2">
      {rects.map((pt) => (
        <rect key={`${pt.x}-${pt.y}`} x={pt.x + 1} y={pt.y + 1} width="0.92" height="0.92" rx="0.2" fill="#09090B" />
      ))}
    </svg>
  );
}

export const SettingsView = memo(function SettingsView({
  open,
  user,
  settings,
  drafts = [],
  games = [],
  history,
  blocked,
  onClose,
  onUpdateSettings,
  onSaveEmail,
  onClearHistory,
  onUnblock,
  onResetScores,
  onToast,
}: SettingsViewProps) {
  const [subModal, setSubModal] = useState<
    null | 'email' | 'qr' | 'history' | 'blocked' | 'reset' | 'feedback' | 'terms' | 'logout'
  >(null);
  const [emailInput, setEmailInput] = useState(settings.email);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [diag, setDiag] = useState<PerfSnapshot>(() => perfMonitor.getSnapshot());
  const [reportCopied, setReportCopied] = useState(false);

  const verification = useMemo(
    () => evaluateVerification(user, settings.email || user.email, drafts, games),
    [user, settings.email, drafts, games]
  );

  useEffect(() => {
    if (subModal === 'email') {
      setEmailInput(settings.email || user.email || '');
      setEmailError(null);
    }
  }, [subModal, settings.email, user.email]);

  useEffect(() => {
    if (!open) return;
    setDiag(perfMonitor.getSnapshot());
    const id = window.setInterval(() => {
      setDiag(perfMonitor.getSnapshot());
    }, 350);
    return () => window.clearInterval(id);
  }, [open]);

  const spring = settings.springMotion;

  const handleCopyDiag = async () => {
    const ok = await copyTextSafe(perfMonitor.formatDiagnosticReport());
    if (ok) {
      soundService.playCopy();
      setReportCopied(true);
      onToast('گزارش عملکرد کپی شد!');
      window.setTimeout(() => setReportCopied(false), 1800);
    }
  };

  const handleResetDiag = () => {
    perfMonitor.reset();
    setDiag(perfMonitor.getSnapshot());
    soundService.playTick();
    onToast('آمار عملکرد ریست شد');
  };

  const saveEmail = async () => {
    setEmailError(null);
    const check = validateEmail(emailInput);
    if (!check.valid) {
      setEmailError(check.error ?? 'فرمت ایمیل معتبر نیست.');
      return;
    }
    setSavingEmail(true);
    try {
      const res = await submitAccountEmail(check.normalized, user.handle);
      if (!res.ok) {
        setEmailError(res.message);
        return;
      }
      if (onSaveEmail) {
        onSaveEmail(res.email, false);
      } else {
        onUpdateSettings({ email: res.email, emailVerified: false });
      }
      setSubModal(null);
      onToast(res.message);
    } finally {
      setSavingEmail(false);
    }
  };

  const sendFeedback = () => {
    if (!feedbackText.trim()) return;
    setFeedbackSent(true);
    soundService.playBonus();
    setTimeout(() => {
      setFeedbackSent(false);
      setFeedbackText('');
      setSubModal(null);
      onToast('بازخوردت ارسال شد، مرسی!');
    }, 1000);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-label="تنظیمات"
          initial={{ x: '-100%' }}
          animate={{ x: 0 }}
          exit={{ x: '-100%' }}
          transition={getSpring(SPRING_IOS_SHEET, spring)}
          className="absolute inset-0 z-50 flex flex-col bg-black"
        >
          {/* Header */}
          <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
            <motion.button
              type="button"
              whileTap={{ scale: 0.9 }}
              onClick={onClose}
              aria-label="بازگشت"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.08] text-white cursor-pointer"
            >
              <ChevronRightIcon size={20} />
            </motion.button>
            <h1 className="text-[16px] font-extrabold text-white">تنظیمات</h1>
            <div className="w-9" />
          </div>

          {/* Scrollable grouped sections with 56px bottom clearance */}
          <div className="no-scrollbar flex-1 overflow-y-auto px-4 pb-14 pt-4">
            {/* Section 1: حساب کاربری */}
            <div className="mb-1.5 px-2 text-[12px] font-semibold text-white/50">حساب کاربری</div>
            <div className="glass-static mb-3 overflow-hidden rounded-[22px]">
              <button
                type="button"
                onClick={() => {
                  setEmailInput(settings.email || user.email || '');
                  setEmailError(null);
                  setSubModal('email');
                }}
                className="flex w-full items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3.5 text-right cursor-pointer"
              >
                <div className="flex flex-col items-start gap-0.5">
                  <span className="text-[13.5px] font-medium text-white">ایمیل</span>
                  <span
                    className={`text-[10.5px] font-bold ${
                      verification.emailStatus === 'verified'
                        ? 'text-[#30D158]'
                        : verification.emailStatus === 'unverified'
                          ? 'text-[#FF9F0A]'
                          : 'text-white/45'
                    }`}
                  >
                    {verification.emailStatusLabel}
                  </span>
                </div>
                <span className="flex min-w-0 items-center gap-1.5 text-[12px] text-white/60">
                  <span dir="ltr" className="max-w-[160px] truncate">
                    {settings.email || user.email || 'ثبت ایمیل'}
                  </span>
                  <ChevronLeftIcon size={15} />
                </span>
              </button>

              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
                <span className="text-[13.5px] font-medium text-white">وضعیت تیک آبی</span>
                {verification.isVerified ? (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0A84FF]">
                    <VerifiedBadge size={15} />
                    تأیید شده
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-white/50">
                    <VerifiedBadge size={15} className="opacity-35 grayscale" />
                    تأییدنشده
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSubModal('qr')}
                className="flex w-full items-center justify-between px-4 py-3.5 text-right cursor-pointer"
              >
                <span className="flex items-center gap-2 text-[13.5px] font-medium text-white">
                  <QrIcon size={17} className="text-white/70" />
                  نمایش QR کد پروفایل
                </span>
                <ChevronLeftIcon size={15} className="text-white/50" />
              </button>
            </div>

            {/* Real Verification Checklist Card in Settings */}
            <div className="glass-static mb-5 rounded-[22px] p-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12.5px] font-extrabold text-white">
                  {verification.isVerified ? 'حساب رسمی و تأیید شده' : 'دریافت تیک آبی'}
                </span>
                <span className="text-[10.5px] text-white/50">شرایط واقعی</span>
              </div>
              <div className="flex flex-col gap-1.5 text-[11.5px]">
                <div className="flex items-center justify-between">
                  <span className="text-white/70">۱. ایمیل ثبت و تأیید شده</span>
                  <span
                    className={`font-bold ${
                      verification.emailVerified
                        ? 'text-[#30D158]'
                        : verification.hasValidEmail
                          ? 'text-[#FF9F0A]'
                          : 'text-white/45'
                    }`}
                  >
                    {verification.emailStatusLabel}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/70">۲. بازی منتشرشده یا پروفایل تکمیل</span>
                  <span
                    className={`font-bold ${
                      verification.hasPublishedGame || verification.profileCompleted
                        ? 'text-[#30D158]'
                        : 'text-white/45'
                    }`}
                  >
                    {verification.hasPublishedGame
                      ? `${toPersianDigits(verification.publishedCount)} بازی`
                      : verification.profileCompleted
                        ? 'پروفایل کامل'
                        : 'انجام‌نشده'}
                  </span>
                </div>
              </div>
              {!verification.isVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setEmailInput(settings.email || user.email || '');
                    setEmailError(null);
                    setSubModal('email');
                  }}
                  className="mt-3 h-8 w-full rounded-full bg-white text-[11.5px] font-extrabold text-[#09090B] cursor-pointer active:scale-95 transition-transform"
                >
                  {verification.hasValidEmail ? 'بررسی و ویرایش ایمیل' : 'افزودن ایمیل حساب'}
                </button>
              )}
            </div>

            {/* Section 2: ظاهر و انیمیشن (REAL LIVE EFFECT) */}
            <div className="mb-1.5 px-2 text-[12px] font-semibold text-white/50">ظاهر و انیمیشن</div>
            <div className="glass-static mb-5 overflow-hidden rounded-[22px]">
              <div className="flex flex-col gap-2.5 border-b border-white/[0.08] px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-medium text-white">کیفیت شیشه</span>
                  <span className="text-[11px] text-white/55">
                    {settings.glassQuality === 'full' ? 'افکت نوری کامل' : 'سبک و کم‌مصرف'}
                  </span>
                </div>
                <div className="flex rounded-full bg-white/[0.08] p-1">
                  {(
                    [
                      { id: 'full', label: 'شیشه واقعی' },
                      { id: 'eco', label: 'ذخیره باتری' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        soundService.playToggle(opt.id === 'full');
                        onUpdateSettings({ glassQuality: opt.id });
                      }}
                      className={`h-8 flex-1 rounded-full text-[12px] font-bold transition-colors cursor-pointer ${
                        settings.glassQuality === opt.id ? 'bg-white text-black' : 'text-white/65'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between px-4 py-3.5">
                <div>
                  <div className="text-[13.5px] font-medium text-white">انیمیشن‌های فنری پیشرفته</div>
                  <div className="text-[11px] text-white/50">فیزیک لمسی و حرکت کشسان صفحات</div>
                </div>
                <IosToggle
                  label="انیمیشن‌های فنری پیشرفته"
                  checked={settings.springMotion}
                  onChange={(v) => onUpdateSettings({ springMotion: v })}
                />
              </div>
            </div>

            {/* Section 3: صدا و گیم‌پلی */}
            <div className="mb-1.5 px-2 text-[12px] font-semibold text-white/50">صدا و گیم‌پلی</div>
            <div className="glass-static mb-5 overflow-hidden rounded-[22px]">
              <div className="flex flex-col gap-2.5 border-b border-white/[0.08] px-4 py-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-medium text-white">افکت‌های صوتی</span>
                  <IosToggle
                    label="افکت‌های صوتی"
                    checked={settings.soundEnabled}
                    onChange={(v) => onUpdateSettings({ soundEnabled: v })}
                  />
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-white/50">بلندی</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    aria-label="بلندی صدا"
                    value={settings.soundVolume}
                    onChange={(e) => onUpdateSettings({ soundVolume: Number(e.target.value) })}
                    className="ios-slider flex-1"
                  />
                  <span className="w-8 text-left text-[11px] text-white/70 tabular-nums">
                    {toPersianDigits(Math.round(settings.soundVolume * 100))}٪
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
                <span className="text-[13.5px] font-medium text-white">لرزش لمسی (Haptics)</span>
                <IosToggle
                  label="لرزش لمسی"
                  checked={settings.hapticsEnabled}
                  onChange={(v) => onUpdateSettings({ hapticsEnabled: v })}
                />
              </div>

              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3.5">
                <span className="text-[13.5px] font-medium text-white">نمایش راهنمای بازی در فید</span>
                <IosToggle
                  label="نمایش راهنمای بازی در فید"
                  checked={settings.showFeedHint}
                  onChange={(v) => onUpdateSettings({ showFeedHint: v })}
                />
              </div>

              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-[13.5px] font-medium text-white">رفتن خودکار به بازی بعدی بعد از باخت</span>
                <IosToggle
                  label="رفتن خودکار به بازی بعدی"
                  checked={settings.autoNextOnGameOver}
                  onChange={(v) => onUpdateSettings({ autoNextOnGameOver: v })}
                />
              </div>
            </div>

            {/* Section 4: حریم خصوصی و داده‌ها */}
            <div className="mb-1.5 px-2 text-[12px] font-semibold text-white/50">حریم خصوصی و داده‌ها</div>
            <div className="glass-static mb-5 overflow-hidden rounded-[22px]">
              <button
                type="button"
                onClick={() => setSubModal('history')}
                className="flex w-full items-center justify-between border-b border-white/[0.08] px-4 py-3.5 text-right cursor-pointer"
              >
                <span className="text-[13.5px] font-medium text-white">تاریخچه بازی‌ها</span>
                <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
                  {toPersianDigits(history.length)}
                  <ChevronLeftIcon size={15} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSubModal('blocked')}
                className="flex w-full items-center justify-between border-b border-white/[0.08] px-4 py-3.5 text-right cursor-pointer"
              >
                <span className="text-[13.5px] font-medium text-white">اکانت‌های بلاک‌شده</span>
                <span className="flex items-center gap-1 text-[12px] text-white/55 tabular-nums">
                  {toPersianDigits(blocked.length)}
                  <ChevronLeftIcon size={15} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSubModal('reset')}
                className="flex w-full items-center justify-between px-4 py-3.5 text-right cursor-pointer"
              >
                <span className="text-[13.5px] font-medium text-[#FF9F0A]">ریست رکوردها و کش</span>
                <ChevronLeftIcon size={15} className="text-white/50" />
              </button>
            </div>

            {/* Section: ابزار تست عملکرد و فریم‌ریت (موقت) */}
            <div className="mb-1.5 px-2 text-[12px] font-semibold text-white/50">
              ابزار تست عملکرد و فریم‌ریت (موقت)
            </div>
            <div className="glass-static mb-5 flex flex-col gap-3 rounded-[22px] p-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
                <div>
                  <div className="text-[13.5px] font-medium text-white">نمایش زنده فریم‌ریت (FPS)</div>
                  <div className="text-[11px] text-white/50">نمایشگر سبک و بدون رندر مجدد روی اپ</div>
                </div>
                <IosToggle
                  label="نمایش زنده فریم‌ریت"
                  checked={settings.showFpsHud}
                  onChange={(v) => onUpdateSettings({ showFpsHud: v })}
                />
              </div>

              {/* Live Compact Metric Tiles */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-white/[0.05] p-2.5 text-center">
                  <div className="text-[10px] text-white/50">فریم لحظه‌ای ({diag.detectedRefreshHz}Hz)</div>
                  <div
                    dir="ltr"
                    className={`mt-0.5 text-[15px] font-extrabold tabular-nums ${
                      diag.fps >= diag.detectedRefreshHz * 0.88
                        ? 'text-[#30D158]'
                        : diag.fps >= diag.detectedRefreshHz * 0.58
                          ? 'text-[#FF9F0A]'
                          : 'text-[#FF375F]'
                    }`}
                  >
                    {diag.fps}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/[0.05] p-2.5 text-center">
                  <div className="text-[10px] text-white/50">میانگین FPS</div>
                  <div dir="ltr" className="mt-0.5 text-[15px] font-extrabold text-white tabular-nums">
                    {diag.avgFps}
                  </div>
                </div>
                <div className="rounded-2xl bg-white/[0.05] p-2.5 text-center">
                  <div className="text-[10px] text-white/50">پایداری 1% Low</div>
                  <div dir="ltr" className="mt-0.5 text-[15px] font-extrabold text-white/90 tabular-nums">
                    {diag.onePercentLowFps}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-3 py-2 text-[11px]">
                  <span className="text-white/55">زمان سوییچ تب</span>
                  <span dir="ltr" className="font-bold text-white tabular-nums">
                    {diag.lastTabSwitchMs.toFixed(1)}ms
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/[0.05] px-3 py-2 text-[11px]">
                  <span className="text-white/55">رندر بوم بازی</span>
                  <span dir="ltr" className="font-bold text-white tabular-nums">
                    {diag.lastCanvasDrawMs.toFixed(2)}ms
                  </span>
                </div>
              </div>

              {/* Adaptive Thermal Quality Governor Status */}
              <div className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-[11.5px]">
                <span className="text-white/65">کیفیت تطبیقی (Thermal Governor)</span>
                <span
                  className={`font-bold ${
                    diag.thermalState === 'adaptive' ? 'text-[#FF9F0A]' : 'text-[#30D158]'
                  }`}
                >
                  {diag.thermalState === 'adaptive' ? 'تنظیم خودکار هوشمند' : 'کامل'}
                </span>
              </div>

              {/* Automatic Summary Verdict Banner */}
              <div
                className={`rounded-xl border px-3 py-2.5 text-[11.5px] font-semibold leading-relaxed ${
                  diag.spikes.filter((s) => s.kind !== 'thermal').length === 0
                    ? 'border-[#30D158]/25 bg-[#30D158]/10 text-[#30D158]'
                    : 'border-[#FF9F0A]/30 bg-[#FF9F0A]/12 text-[#FF9F0A]'
                }`}
              >
                <div className="mb-0.5 text-[10.5px] opacity-80">نتیجه تشخیص خودکار</div>
                {diag.topCulprit
                  ? `بیشترین فشار ثبت‌شده در: ${diag.topCulprit}`
                  : 'عالی! هیچ گلوگاه لگی ثبت نشده و پایداری بالاست'}
              </div>

              {/* Lag Spike Log */}
              <div>
                <div className="mb-1.5 text-[11.5px] font-semibold text-white/65">
                  گزارش نقاط لگ و پیشنهاد بهینه‌سازی
                </div>
                {diag.spikes.length === 0 ? (
                  <div className="rounded-xl bg-white/[0.04] px-3 py-2.5 text-center text-[11px] text-white/45">
                    موردی ثبت نشده است.
                  </div>
                ) : (
                  <div className="no-scrollbar max-h-36 space-y-1.5 overflow-y-auto">
                    {diag.spikes.map((sp) => (
                      <div
                        key={sp.id}
                        className="rounded-xl bg-white/[0.05] px-2.5 py-2 text-[11px] leading-snug"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white truncate">{sp.context}</span>
                          <span dir="ltr" className="shrink-0 font-bold text-[#FF9F0A] tabular-nums">
                            {sp.ms}ms
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10.5px] text-white/55">{sp.hint}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Action Pills */}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleResetDiag}
                  className="h-9 flex-1 rounded-full bg-white/10 text-[12px] font-bold text-white cursor-pointer"
                >
                  ریست آمار
                </button>
                <button
                  type="button"
                  onClick={handleCopyDiag}
                  className={`h-9 flex-1 rounded-full text-[12px] font-bold transition-colors cursor-pointer ${
                    reportCopied
                      ? 'bg-[#30D158] text-black'
                      : 'liquid-glass-bright text-[#09090B]'
                  }`}
                >
                  {reportCopied ? 'کپی شد!' : 'کپی گزارش کامل'}
                </button>
              </div>
            </div>

            {/* Section 5: پشتیبانی و درباره */}
            <div className="mb-1.5 px-2 text-[12px] font-semibold text-white/50">پشتیبانی و درباره</div>
            <div className="glass-static mb-5 overflow-hidden rounded-[22px]">
              <button
                type="button"
                onClick={() => setSubModal('feedback')}
                className="flex w-full items-center justify-between border-b border-white/[0.08] px-4 py-3.5 text-right cursor-pointer"
              >
                <span className="text-[13.5px] font-medium text-white">ارسال بازخورد</span>
                <ChevronLeftIcon size={15} className="text-white/50" />
              </button>

              <button
                type="button"
                onClick={() => setSubModal('terms')}
                className="flex w-full items-center justify-between px-4 py-3.5 text-right cursor-pointer"
              >
                <span className="flex items-center gap-2 text-[13.5px] font-medium text-white">
                  <ShieldIcon size={17} className="text-white/70" />
                  قوانین و حریم خصوصی
                </span>
                <ChevronLeftIcon size={15} className="text-white/50" />
              </button>
            </div>

            {/* Logout button */}
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={getSpring(SPRING_TACTILE_TAP, spring)}
              onClick={() => setSubModal('logout')}
              className="mb-8 h-[46px] w-full rounded-[20px] border border-[#FF375F]/28 bg-[#FF375F]/14 text-[13.5px] font-bold text-[#FF375F] cursor-pointer"
            >
              خروج از حساب
            </motion.button>

            {/* Footer */}
            <div className="flex flex-col items-center gap-1.5 pb-4 opacity-50">
              <JaraqehWordmark height={26} />
              <span dir="ltr" className="text-[11px] font-medium tabular-nums text-white/75">
                v 4.5.0
              </span>
            </div>
          </div>

          {/* Sub-modals */}
          <AnimatePresence>
            {subModal && (
              <>
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setSubModal(null)}
                  className="absolute inset-0 z-50 bg-black/62"
                />
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 18 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.92, y: 18 }}
                  transition={getSpring(SPRING_TACTILE_TAP, spring)}
                  className="liquid-glass-sheet absolute inset-x-5 top-1/2 z-[60] -translate-y-1/2 rounded-[28px] p-5"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[15px] font-extrabold text-white">
                      {subModal === 'email' && 'ویرایش ایمیل'}
                      {subModal === 'qr' && 'QR کد پروفایل'}
                      {subModal === 'history' && 'تاریخچه بازی‌ها'}
                      {subModal === 'blocked' && 'اکانت‌های بلاک‌شده'}
                      {subModal === 'reset' && 'ریست رکوردها و کش'}
                      {subModal === 'feedback' && 'ارسال بازخورد'}
                      {subModal === 'terms' && 'قوانین و حریم خصوصی'}
                      {subModal === 'logout' && 'خروج از حساب'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSubModal(null)}
                      aria-label="بستن"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                    >
                      <CloseIcon size={15} />
                    </button>
                  </div>

                  {subModal === 'email' && (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-white/60">وضعیت فعلی:</span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            verification.emailStatus === 'verified'
                              ? 'border-[#30D158]/35 bg-[#30D158]/15 text-[#30D158]'
                              : verification.emailStatus === 'unverified'
                                ? 'border-[#FF9F0A]/35 bg-[#FF9F0A]/15 text-[#FF9F0A]'
                                : 'border-white/15 bg-white/10 text-white/65'
                          }`}
                        >
                          {verification.emailStatusLabel}
                        </span>
                      </div>
                      <input
                        dir="ltr"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={emailInput}
                        onChange={(e) => {
                          setEmailInput(e.target.value);
                          if (emailError) setEmailError(null);
                        }}
                        className="h-11 rounded-2xl border border-white/15 bg-white/10 px-3.5 text-[13px] text-white placeholder:text-white/35 focus:border-white/35 focus:outline-none"
                      />
                      {emailError && (
                        <p className="text-[11.5px] font-medium text-[#FF453A]">{emailError}</p>
                      )}
                      <p className="text-[11px] leading-relaxed text-white/55">
                        پس از ذخیره، ایمیل شما در وضعیت «ثبت‌شده (تأییدنشده)» قرار می‌گیرد و تا تأیید واقعی، تیک آبی فعال نمی‌شود.
                      </p>
                      <button
                        type="button"
                        disabled={savingEmail}
                        onClick={saveEmail}
                        className="liquid-glass-bright h-10 rounded-full text-[13px] font-bold text-[#09090B] cursor-pointer disabled:opacity-60"
                      >
                        {savingEmail ? 'در حال ثبت...' : 'ذخیره ایمیل'}
                      </button>
                    </div>
                  )}

                  {subModal === 'qr' && (
                    <div className="flex flex-col items-center gap-3">
                      <ProfileQrSvg seed={user.handle} />
                      <div dir="ltr" className="text-[13px] font-bold text-white flex items-center gap-1">
                        @{user.handle}
                        {verification.isVerified && <VerifiedBadge size={14} />}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await copyTextSafe(`https://jaraqeh.app/@${user.handle}`);
                          soundService.playCopy();
                          onToast('لینک پروفایل کپی شد');
                        }}
                        className="liquid-glass-bright h-10 w-full rounded-full text-[13px] font-bold text-[#09090B] cursor-pointer"
                      >
                        کپی لینک پروفایل
                      </button>
                    </div>
                  )}

                  {subModal === 'history' && (
                    <div className="flex flex-col gap-2.5">
                      <div className="no-scrollbar max-h-52 overflow-y-auto space-y-2">
                        {history.length === 0 ? (
                          <p className="py-4 text-center text-[12.5px] text-white/55">تاریخچه خالی است.</p>
                        ) : (
                          history.map((h) => (
                            <div key={h.id} className="flex items-center justify-between rounded-xl bg-white/[0.06] px-3 py-2 text-[12.5px]">
                              <span className="font-semibold text-white">{h.title}</span>
                              <span className="text-[#FF9F0A] tabular-nums">{toPersianDigits(h.score)} امتیاز</span>
                            </div>
                          ))
                        )}
                      </div>
                      {history.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onClearHistory();
                            setSubModal(null);
                            onToast('تاریخچه پاک شد');
                          }}
                          className="h-10 rounded-full bg-[#FF375F]/20 text-[12.5px] font-bold text-[#FF375F] cursor-pointer"
                        >
                          پاک کردن تاریخچه
                        </button>
                      )}
                    </div>
                  )}

                  {subModal === 'blocked' && (
                    <div className="space-y-2">
                      {blocked.length === 0 ? (
                        <p className="py-4 text-center text-[12.5px] text-white/55">هیچ اکانتی بلاک نیست.</p>
                      ) : (
                        blocked.map((acc) => (
                          <div key={acc.handle} className="flex items-center justify-between rounded-xl bg-white/[0.06] px-3 py-2.5">
                            <div>
                              <div dir="ltr" className="text-right text-[12.5px] font-bold text-white">@{acc.handle}</div>
                              <div className="text-[11px] text-white/50">{acc.blockedAt}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onUnblock(acc.handle)}
                              className="rounded-full bg-white/15 px-3 py-1 text-[11.5px] font-semibold text-white cursor-pointer"
                            >
                              رفع بلاک
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {subModal === 'reset' && (
                    <div className="flex flex-col gap-3">
                      <p className="text-[12.5px] leading-relaxed text-white/70">
                        همه رکوردهای ثبت‌شده و تاریخچه بازی‌ها پاک می‌شن. پیش‌نویس‌هات سر جاشون می‌مونن.
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onResetScores();
                            setSubModal(null);
                            onToast('رکوردها و کش ریست شدند');
                          }}
                          className="h-10 flex-1 rounded-full bg-[#FF9F0A] text-[12.5px] font-bold text-black cursor-pointer"
                        >
                          تأیید و ریست
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubModal(null)}
                          className="h-10 flex-1 rounded-full bg-white/10 text-[12.5px] font-semibold text-white cursor-pointer"
                        >
                          انصراف
                        </button>
                      </div>
                    </div>
                  )}

                  {subModal === 'feedback' && (
                    feedbackSent ? (
                      <div className="flex flex-col items-center gap-2 py-5 text-[#30D158]">
                        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#30D158]/20">
                          <CheckIcon size={24} />
                        </span>
                        <span className="text-[14px] font-bold">ارسال شد!</span>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3">
                        <textarea
                          rows={3}
                          value={feedbackText}
                          onChange={(e) => setFeedbackText(e.target.value)}
                          placeholder="ایده، باگ یا بازی جدیدی که دوست داری ببینی..."
                          className="rounded-2xl bg-white/10 p-3 text-[12.5px] text-white placeholder:text-white/40 focus:outline-none resize-none"
                        />
                        <button
                          type="button"
                          onClick={sendFeedback}
                          className="liquid-glass-bright h-10 rounded-full text-[13px] font-bold text-[#09090B] cursor-pointer"
                        >
                          ارسال
                        </button>
                      </div>
                    )
                  )}

                  {subModal === 'terms' && (
                    <p className="text-[12.5px] leading-7 text-white/75">
                      جرقه یک پلتفرم مینی‌گیم‌های فوری و اجتماعی است. تمام رکوردها، تنظیمات و پیش‌نویس‌های شما به‌صورت محلی در دستگاه ذخیره می‌شوند و بدون اجازه شما به اشتراک گذاشته نمی‌شوند.
                    </p>
                  )}

                  {subModal === 'logout' && (
                    <div className="flex flex-col gap-3">
                      <p className="text-[12.5px] text-white/70">مطمئنی می‌خوای از حساب کاربری خارج بشی؟</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSubModal(null);
                            onClose();
                            onToast('برای دمو در حساب باقی ماندی');
                          }}
                          className="h-10 flex-1 rounded-full bg-[#FF375F] text-[12.5px] font-bold text-white cursor-pointer"
                        >
                          خروج
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubModal(null)}
                          className="h-10 flex-1 rounded-full bg-white/10 text-[12.5px] font-semibold text-white cursor-pointer"
                        >
                          ماندن
                        </button>
                      </div>
                    </div>
                  )}
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
