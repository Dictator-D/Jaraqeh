/**
 * Single source of truth for normalizing game/draft titles and preventing
 * duplicate "(ریمیکس) (ریمیکس)" suffixes anywhere in storage, feed, or editor.
 */
export function stripAllRemixTags(rawTitle: string): string {
  return rawTitle
    .replace(/\(\s*ریمیکس\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeRemixTitle(rawTitle: string, isRemix = false): string {
  const hadTag = /\(\s*ریمیکس\s*\)/.test(rawTitle);
  const base = stripAllRemixTags(rawTitle) || 'بازی جدید';
  return isRemix || hadTag ? `${base} (ریمیکس)` : base;
}
