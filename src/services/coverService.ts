import type { EngineId, GameConfig } from '../types/app';

const COVER_W = 360;
const COVER_H = 480;

/**
 * Compresses and center-crops a user-uploaded cover image onto a 360x480 Canvas
 * as a lightweight JPEG data URL so localStorage stays compact and scrolling stays fast.
 */
export function compressCoverFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('فایل انتخاب‌شده باید تصویر باشد'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خطا در خواندن تصویر'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('تصویر خالی است'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('فرمت تصویر قابل پردازش نیست'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = COVER_W;
          canvas.height = COVER_H;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('مرورگر از پردازش تصویر پشتیبانی نکرد'));
            return;
          }

          // Center-crop to 3:4 portrait aspect ratio
          const targetRatio = COVER_W / COVER_H;
          const srcRatio = img.width / Math.max(1, img.height);
          let sx = 0;
          let sy = 0;
          let sw = img.width;
          let sh = img.height;

          if (srcRatio > targetRatio) {
            sw = img.height * targetRatio;
            sx = (img.width - sw) / 2;
          } else {
            sh = img.width / targetRatio;
            sy = (img.height - sh) / 2;
          }

          ctx.fillStyle = '#09090B';
          ctx.fillRect(0, 0, COVER_W, COVER_H);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, COVER_W, COVER_H);

          // Try balanced quality first; lower slightly if larger than ~95KB base64
          let dataUrl = canvas.toDataURL('image/jpeg', 0.78);
          if (dataUrl.length > 95_000) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.62);
          }
          resolve(dataUrl);
        } catch {
          reject(new Error('خطا در فشرده‌سازی تصویر کاور'));
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['جرقه'];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/**
 * Generates a sleek, editorial 3:4 cover image matching the game's actual palette,
 * engine motif, and title — zero network calls, compact JPEG data URL.
 */
export function generateAutoCover(
  title: string,
  category: string,
  config: GameConfig,
  engineId: EngineId
): string {
  const canvas = document.createElement('canvas');
  canvas.width = COVER_W;
  canvas.height = COVER_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const p = config.palette;
  const bg = p?.bg || '#111115';
  const surface = p?.surface || '#1E1E24';
  const primary = p?.primary || '#FF375F';
  const secondary = p?.secondary || '#0A84FF';
  const accent = p?.accent || '#FF9F0A';

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, COVER_W, COVER_H);
  grad.addColorStop(0, bg);
  grad.addColorStop(0.58, surface);
  grad.addColorStop(1, '#08080A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, COVER_W, COVER_H);

  // Subtle architectural grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  for (let x = 45; x < COVER_W; x += 45) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, COVER_H);
    ctx.stroke();
  }
  for (let y = 60; y < COVER_H; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(COVER_W, y);
    ctx.stroke();
  }

  // Engine-tailored abstract editorial artwork in upper 62%
  ctx.save();
  if (engineId === 'flux-pop') {
    const orbs = [
      { x: 108, y: 150, r: 58, c: primary, a: 0.9 },
      { x: 248, y: 128, r: 44, c: secondary, a: 0.85 },
      { x: 196, y: 234, r: 66, c: accent, a: 0.82 },
    ];
    for (const o of orbs) {
      ctx.globalAlpha = o.a;
      ctx.fillStyle = o.c;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(o.x - o.r * 0.28, o.y - o.r * 0.28, o.r * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(108, 150, 74, 0, Math.PI * 2);
    ctx.stroke();
  } else if (engineId === 'studio-stack') {
    const bars = [
      { w: 224, y: 248, c: primary },
      { w: 192, y: 204, c: secondary },
      { w: 162, y: 160, c: accent },
      { w: 128, y: 116, c: '#F5F5F7' },
    ];
    for (const b of bars) {
      ctx.fillStyle = b.c;
      const x = (COVER_W - b.w) / 2 + (b.y === 116 ? 26 : 0);
      ctx.beginPath();
      ctx.roundRect(x, b.y, b.w, 34, 8);
      ctx.fill();
    }
  } else if (engineId === 'pocket-grid') {
    const size = 48;
    const gap = 12;
    const startX = (COVER_W - (size * 4 + gap * 3)) / 2;
    const startY = 82;
    const activeColors: Record<string, string> = {
      '0-2': primary,
      '1-1': secondary,
      '2-3': accent,
      '3-0': primary,
    };
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const key = `${r}-${c}`;
        ctx.fillStyle = activeColors[key] || 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.roundRect(startX + c * (size + gap), startY + r * (size + gap), size, size, 12);
        ctx.fill();
      }
    }
  } else if (engineId === 'rooftop-hop') {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(250, 120, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0D0D12';
    ctx.fillRect(0, 236, 170, 96);
    ctx.fillRect(216, 206, 144, 126);
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.moveTo(116, 236);
    ctx.lineTo(170, 198);
    ctx.lineTo(170, 236);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(198, 152, 16, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // spark-bounce editorial motif
    const brickColors = [primary, accent, secondary, '#F5F5F7'];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = brickColors[i % brickColors.length];
      ctx.beginPath();
      ctx.roundRect(38 + i * 74, 86, 62, 24, 8);
      ctx.fill();
    }
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = brickColors[(i + 1) % brickColors.length];
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.roundRect(75 + i * 74, 120, 62, 24, 8);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(180, 250);
    ctx.quadraticCurveTo(120, 185, 196, 144);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(196, 198, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.roundRect(104, 258, 152, 20, 10);
    ctx.fill();
  }
  ctx.restore();

  // Bottom dark editorial scrim for crisp title legibility
  const scrim = ctx.createLinearGradient(0, 260, 0, COVER_H);
  scrim.addColorStop(0, 'rgba(6,6,8,0)');
  scrim.addColorStop(0.55, 'rgba(6,6,8,0.84)');
  scrim.addColorStop(1, 'rgba(6,6,8,0.97)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 260, COVER_W, COVER_H - 260);

  // Category pill
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(24, 34, 96, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#F5F5F7';
  ctx.font = '700 13px "Readex Pro", "Vazirmatn", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(category || 'جرقه', 72, 49);

  // Title typography
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px "Readex Pro", "Vazirmatn", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  const safeTitle = title.replace(/(\s*\(ریمیکس\)\s*)+$/g, '').trim() || 'بازی جدید';
  const lines = wrapTextLines(ctx, safeTitle, COVER_W - 52, 2);
  const startY = lines.length === 1 ? 426 : 396;
  lines.forEach((line, idx) => {
    ctx.fillText(line, COVER_W - 26, startY + idx * 38);
  });

  // Minimal jaraqeh stamp
  ctx.fillStyle = 'rgba(255,255,255,0.48)';
  ctx.font = '700 12px "Syne", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('jaraqeh', 26, 456);

  // Subtle rounded inner sheen border
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, COVER_W - 2, COVER_H - 2);

  return canvas.toDataURL('image/jpeg', 0.8);
}
