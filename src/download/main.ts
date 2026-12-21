interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __jaraqehInstallPrompt: BeforeInstallPromptEvent | null;
  }
}

const installBtn = document.getElementById('install-btn') as HTMLButtonElement | null;
const installBtnLabel = document.getElementById('install-btn-label') as HTMLSpanElement | null;
const browserLink = document.getElementById('browser-link') as HTMLAnchorElement | null;
const statusNote = document.getElementById('status-note') as HTMLParagraphElement | null;
const guidePanel = document.getElementById('guide-panel') as HTMLDivElement | null;
const guideTitle = document.getElementById('guide-title') as HTMLElement | null;
const guideList = document.getElementById('guide-list') as HTMLOListElement | null;
const guideClose = document.getElementById('guide-close') as HTMLButtonElement | null;
const copyBtn = document.getElementById('copy-btn') as HTMLButtonElement | null;
const copyBtnLabel = document.getElementById('copy-btn-label') as HTMLSpanElement | null;

const APP_HOME_URL = '../';

let deferredPrompt: BeforeInstallPromptEvent | null = window.__jaraqehInstallPrompt ?? null;
let isInstalledSession = false;

function isTrulyStandalone(): boolean {
  const standaloneMq =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  return standaloneMq || iosStandalone;
}

function detectEnvironment(): 'ios' | 'inapp' | 'other' {
  const ua = navigator.userAgent || '';
  if (/Telegram|Instagram|Rubika|Eitaa|Bale|FBAN|FBAV|Line|MicroMessenger/i.test(ua)) {
    return 'inapp';
  }
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) return 'ios';
  return 'other';
}

function applyInstalledUI(note = 'جرقه روی گوشی‌ات نصب شد.'): void {
  isInstalledSession = true;
  if (installBtn) installBtn.disabled = false;
  if (installBtnLabel) installBtnLabel.textContent = 'اجرای جرقه';
  // Hide secondary duplicate link when installed so only ONE crisp CTA is shown
  if (browserLink) browserLink.hidden = true;
  if (statusNote) statusNote.textContent = note;
  if (guidePanel) guidePanel.hidden = true;
}

function showFallbackGuide(): void {
  if (!guidePanel || !guideTitle || !guideList) return;
  const env = detectEnvironment();
  guideList.innerHTML = '';

  let steps: string[] = [];
  if (env === 'inapp') {
    guideTitle.textContent = 'باز کردن در مرورگر اصلی';
    steps = [
      'دکمه منو در گوشه بالای صفحه را بزن.',
      'گزینه باز کردن در کروم یا سافاری را انتخاب کن.',
      'آنجا روی «دانلود وب‌اپ» بزن تا مستقیم نصب شود.',
    ];
  } else if (env === 'ios') {
    guideTitle.textContent = 'اضافه کردن روی آیفون';
    steps = [
      'در پایین سافاری روی دکمه اشتراک‌گذاری (Share) بزن.',
      'گزینه «Add to Home Screen» را انتخاب کن.',
      'دکمه «Add» را بزن تا جرقه کنار برنامه‌هایت قرار بگیرد.',
    ];
  } else {
    guideTitle.textContent = 'نصب از مرورگر';
    steps = [
      'منوی مرورگر را باز کن.',
      'گزینه «Install app» یا «Add to Home screen» را بزن.',
      'تایید کن تا آیکون جرقه روی صفحه اصلی اضافه شود.',
    ];
  }

  for (const s of steps) {
    const li = document.createElement('li');
    li.textContent = s;
    guideList.appendChild(li);
  }
  guidePanel.hidden = false;
}

async function copyCurrentUrl(): Promise<void> {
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
    if (copyBtnLabel) copyBtnLabel.textContent = 'کپی شد';
    window.setTimeout(() => {
      if (copyBtnLabel) copyBtnLabel.textContent = 'کپی لینک صفحه';
    }, 1800);
  } catch {
    if (copyBtnLabel) copyBtnLabel.textContent = 'کپی انجام نشد';
  }
}

// Register the MAIN Service Worker on scope ../ (/Jaraqeh/)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('../sw.js', { scope: '../', updateViaCache: 'none' })
      .catch(() => {
        // ignore in restricted environments
      });
  });
}

// Only mark installed when truly running standalone / fullscreen (never false-positive in normal Chrome)
if (isTrulyStandalone()) {
  applyInstalledUI('در حال اجرا از نسخه نصب‌شده.');
}

window.addEventListener('jaraqeh:prompt-ready', () => {
  deferredPrompt = window.__jaraqehInstallPrompt;
});

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e as BeforeInstallPromptEvent;
  window.__jaraqehInstallPrompt = deferredPrompt;
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  window.__jaraqehInstallPrompt = null;
  applyInstalledUI();
});

installBtn?.addEventListener('click', async () => {
  if (isInstalledSession) {
    window.location.href = APP_HOME_URL;
    return;
  }

  const promptEvent = deferredPrompt ?? window.__jaraqehInstallPrompt;
  if (promptEvent) {
    installBtn.disabled = true;
    if (installBtnLabel) installBtnLabel.textContent = 'در حال باز کردن...';
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        applyInstalledUI();
      } else {
        installBtn.disabled = false;
        if (installBtnLabel) installBtnLabel.textContent = 'دانلود وب‌اپ';
        if (statusNote) statusNote.textContent = 'نصب لغو شد؛ هر وقت خواستی دوباره بزن.';
      }
    } catch {
      installBtn.disabled = false;
      if (installBtnLabel) installBtnLabel.textContent = 'دانلود وب‌اپ';
      showFallbackGuide();
    } finally {
      deferredPrompt = null;
      window.__jaraqehInstallPrompt = null;
    }
    return;
  }

  // Fallback only when browser does not expose native beforeinstallprompt
  showFallbackGuide();
  if (statusNote) {
    statusNote.textContent = 'این مرورگر پنجره نصب مستقیم ندارد؛ طبق راهنمای کوتاه زیر جلو برو.';
  }
});

guideClose?.addEventListener('click', () => {
  if (guidePanel) guidePanel.hidden = true;
});

copyBtn?.addEventListener('click', () => {
  void copyCurrentUrl();
});
