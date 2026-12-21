interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
  interface Window {
    __jaraqehInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

const installBtn = document.getElementById('install-btn') as HTMLButtonElement | null;
const installBtnLabel = document.getElementById('install-btn-label');
const browserLink = document.getElementById('browser-link') as HTMLAnchorElement | null;
const statusLine = document.getElementById('install-status');
const guideCard = document.getElementById('guide-card');
const guideTitle = document.getElementById('guide-title');
const guideSteps = document.getElementById('guide-steps');
const guideClose = document.getElementById('guide-close');
const copyBtn = document.getElementById('copy-link-btn');
const copyLabel = document.getElementById('copy-link-label');

// Strict check: NEVER use localStorage or serviceWorker.controller to guess installed state!
function isRunningStandalone(): boolean {
  const dmStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const dmFullscreen = window.matchMedia('(display-mode: fullscreen)').matches;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return dmStandalone || dmFullscreen || iosStandalone;
}

function getPlatformGuide(): { title: string; steps: string[] } {
  const ua = navigator.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isInApp = /Telegram|Instagram|FBAN|FBAV|Rubika|Bale|Eitaa|WhatsApp/i.test(ua);

  if (isIOS) {
    return {
      title: 'نصب در آیفون',
      steps: [
        'اگر در برنامه دیگری هستی، لینک را با Safari باز کن.',
        'دکمه Share (اشتراک‌گذاری) پایین مرورگر را بزن.',
        'گزینه Add to Home Screen را انتخاب کن و Add را بزن.',
      ],
    };
  }

  if (isInApp) {
    return {
      title: 'باز کردن در Chrome برای نصب مستقیم',
      steps: [
        'منوی سه‌نقطه بالای همین صفحه را بزن.',
        'گزینه Open in Chrome / باز کردن در مرورگر را انتخاب کن.',
        'در صفحه Chrome دکمه «دانلود وب‌اپ» مستقیم پنجره نصب را باز می‌کند.',
      ],
    };
  }

  return {
    title: 'افزودن به صفحه اصلی',
    steps: [
      'اگر پنجره نصب خودکار باز نشد، این لینک را در Chrome باز کن.',
      'منوی مرورگر را بزن و گزینه Install app یا Add to Home screen را انتخاب کن.',
      'پس از افزودن، آیکون جرقه مستقیم روی صفحه اصلی گوشی قرار می‌گیرد.',
    ],
  };
}

function showGuide(): void {
  if (!guideCard || !guideTitle || !guideSteps) return;
  const guide = getPlatformGuide();
  guideTitle.textContent = guide.title;
  guideSteps.innerHTML = '';
  for (const step of guide.steps) {
    const li = document.createElement('li');
    li.textContent = step;
    guideSteps.appendChild(li);
  }
  guideCard.hidden = false;
  guideCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function applyStandaloneUi(): void {
  if (installBtnLabel) installBtnLabel.textContent = 'اجرای جرقه';
  if (installBtn) installBtn.dataset.state = 'standalone';
  if (browserLink) browserLink.hidden = true;
  if (statusLine) statusLine.textContent = 'جرقه هم‌اکنون به‌صورت برنامه باز شده است.';
}

function applyDefaultBrowserUi(): void {
  if (installBtnLabel) installBtnLabel.textContent = 'دانلود وب‌اپ';
  if (installBtn) installBtn.dataset.state = 'ready';
  if (browserLink) browserLink.hidden = false;
  if (statusLine) {
    statusLine.textContent = window.__jaraqehInstallPrompt
      ? 'آماده نصب مستقیم روی گوشی و دسکتاپ.'
      : 'روی صفحه اصلی گوشی اضافه میشه تا با یه تپ بازش کنی.';
  }
}

// Register root Service Worker so Chrome recognizes installability on /Jaraqeh/ scope
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {
      // ignore if blocked in restricted context
    });
  });
}

if (isRunningStandalone()) {
  applyStandaloneUi();
} else {
  applyDefaultBrowserUi();
}

window.addEventListener('jaraqeh:install-ready', () => {
  if (!isRunningStandalone()) applyDefaultBrowserUi();
});

window.addEventListener('appinstalled', () => {
  window.__jaraqehInstallPrompt = null;
  if (statusLine) statusLine.textContent = 'جرقه با موفقیت به صفحه اصلی اضافه شد.';
  if (installBtnLabel) installBtnLabel.textContent = 'اجرای جرقه';
  if (installBtn) installBtn.dataset.state = 'installed';
  if (browserLink) browserLink.hidden = true;
  if (guideCard) guideCard.hidden = true;
});

installBtn?.addEventListener('click', async () => {
  if (isRunningStandalone() || installBtn.dataset.state === 'installed') {
    window.location.href = '../';
    return;
  }

  const deferred = window.__jaraqehInstallPrompt;
  if (deferred) {
    try {
      installBtn.dataset.state = 'installing';
      if (installBtnLabel) installBtnLabel.textContent = 'در حال باز کردن نصب...';
      await deferred.prompt();
      const choice = await deferred.userChoice;
      window.__jaraqehInstallPrompt = null;
      if (choice.outcome === 'accepted') {
        if (statusLine) statusLine.textContent = 'در حال نصب روی صفحه اصلی...';
      } else {
        applyDefaultBrowserUi();
      }
    } catch {
      applyDefaultBrowserUi();
      showGuide();
    }
    return;
  }

  // Fallback for iOS Safari, Telegram/Instagram in-app browsers, or Chrome Custom Tabs
  showGuide();
});

guideClose?.addEventListener('click', () => {
  if (guideCard) guideCard.hidden = true;
});

copyBtn?.addEventListener('click', async () => {
  const url = window.location.href;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    const temp = document.createElement('textarea');
    temp.value = url;
    document.body.appendChild(temp);
    temp.select();
    document.execCommand('copy');
    document.body.removeChild(temp);
  }
  if (copyLabel) copyLabel.textContent = 'لینک کپی شد';
  window.setTimeout(() => {
    if (copyLabel) copyLabel.textContent = 'کپی لینک صفحه';
  }, 1800);
});
