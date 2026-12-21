interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const installBtn = document.getElementById('install-btn') as HTMLButtonElement | null;
const installBtnLabel = document.getElementById('install-btn-label') as HTMLSpanElement | null;
const installStatus = document.getElementById('install-status') as HTMLParagraphElement | null;
const guideCard = document.getElementById('guide-card') as HTMLDivElement | null;
const guideTitle = document.getElementById('guide-title') as HTMLElement | null;
const guideSteps = document.getElementById('guide-steps') as HTMLOListElement | null;
const guideClose = document.getElementById('guide-close') as HTMLButtonElement | null;
const copyLinkBtn = document.getElementById('copy-link-btn') as HTMLButtonElement | null;
const copyLinkLabel = document.getElementById('copy-link-label') as HTMLSpanElement | null;

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isInstalled = false;

const APP_HOME_URL = '../';

function detectStandalone(): boolean {
  const mq =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  return mq || iosStandalone;
}

function detectEnvironment(): 'ios' | 'inapp' | 'other' {
  const ua = navigator.userAgent || '';
  const isInApp = /Telegram|Instagram|Rubika|Eitaa|Bale|FBAN|FBAV|Line|MicroMessenger/i.test(ua);
  if (isInApp) return 'inapp';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  return 'other';
}

function setInstalledState(message = 'جرقه با موفقیت نصب شد و آماده اجراست.'): void {
  isInstalled = true;
  if (installBtn) {
    installBtn.dataset.state = 'installed';
    installBtn.disabled = false;
  }
  if (installBtnLabel) installBtnLabel.textContent = 'اجرای جرقه';
  if (installStatus) installStatus.textContent = message;
  if (guideCard) guideCard.hidden = true;
}

function renderContextualGuide(): void {
  if (!guideCard || !guideTitle || !guideSteps) return;
  const env = detectEnvironment();

  guideSteps.innerHTML = '';
  let steps: string[] = [];

  if (env === 'inapp') {
    guideTitle.textContent = 'باز کردن در مرورگر اصلی برای نصب';
    steps = [
      'روی دکمه منو (⋮ یا ⋯) در گوشه بالای صفحه بزن.',
      'گزینه «Open in Chrome» یا «باز کردن در مرورگر / Safari» را انتخاب کن.',
      'در مرورگر اصلی، روی دکمه «دانلود و نصب جرقه» بزن.',
    ];
  } else if (env === 'ios') {
    guideTitle.textContent = 'نصب روی آیفون و آیپد (Safari)';
    steps = [
      'روی دکمه اشتراک‌گذاری (Share ⎙) در نوار پایین سافاری بزن.',
      'گزینه «Add to Home Screen» را انتخاب کن.',
      'روی «Add» بزن تا آیکون جرقه روی صفحه اصلی اضافه شود.',
    ];
  } else {
    guideTitle.textContent = 'نصب سریع از منوی مرورگر';
    steps = [
      'منوی مرورگر (⋮ در کروم یا اج) را باز کن.',
      'گزینه «Install app» یا «Add to Home screen» را بزن.',
      'نصب را تایید کن تا جرقه تمام‌صفحه اجرا شود.',
    ];
  }

  for (const text of steps) {
    const li = document.createElement('li');
    li.textContent = text;
    guideSteps.appendChild(li);
  }
  guideCard.hidden = false;
}

async function copyPageLink(): Promise<void> {
  const url = window.location.href;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
    } else {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    if (copyLinkLabel) copyLinkLabel.textContent = 'لینک کپی شد!';
    window.setTimeout(() => {
      if (copyLinkLabel) copyLinkLabel.textContent = 'کپی سریع لینک صفحه';
    }, 1800);
  } catch {
    if (copyLinkLabel) copyLinkLabel.textContent = 'کپی انجام نشد';
  }
}

// Register the MAIN app Service Worker so installation shares scope /Jaraqeh/
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('../sw.js', { scope: '../', updateViaCache: 'none' })
      .catch(() => {
        // ignore if unsupported in restricted webviews
      });
  });
}

// Check if already running as installed standalone app
if (detectStandalone()) {
  setInstalledState('جرقه هم‌اکنون در حالت نصب‌شده باز است.');
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredPrompt = event as BeforeInstallPromptEvent;
  if (!isInstalled && installStatus) {
    installStatus.textContent = 'مرورگر شما آماده نصب مستقیم و تمام‌صفحه است.';
  }
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  setInstalledState();
});

installBtn?.addEventListener('click', async () => {
  if (isInstalled) {
    window.location.href = APP_HOME_URL;
    return;
  }

  if (deferredPrompt) {
    installBtn.dataset.state = 'installing';
    installBtn.disabled = true;
    if (installBtnLabel) installBtnLabel.textContent = 'در حال نصب...';
    if (installStatus) installStatus.textContent = 'پنجره نصب سیستم باز شد، لطفاً تایید کن.';
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstalledState();
      } else {
        installBtn.dataset.state = 'ready';
        installBtn.disabled = false;
        if (installBtnLabel) installBtnLabel.textContent = 'دانلود و نصب جرقه';
        if (installStatus) installStatus.textContent = 'نصب لغو شد؛ هر زمان خواستی دوباره بزن.';
      }
    } catch {
      installBtn.dataset.state = 'ready';
      installBtn.disabled = false;
      if (installBtnLabel) installBtnLabel.textContent = 'دانلود و نصب جرقه';
      renderContextualGuide();
    } finally {
      deferredPrompt = null;
    }
    return;
  }

  // Fallback for iOS Safari / in-app browsers (Telegram, Instagram, Rubika)
  renderContextualGuide();
  if (installStatus) {
    installStatus.textContent = 'از راهنمای زیر برای نصب سریع روی گوشی استفاده کن.';
  }
});

guideClose?.addEventListener('click', () => {
  if (guideCard) guideCard.hidden = true;
});

copyLinkBtn?.addEventListener('click', () => {
  void copyPageLink();
});
