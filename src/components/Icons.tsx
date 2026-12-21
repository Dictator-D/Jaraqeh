import { memo, type ReactNode, type SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

const base = (size = 22) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

/**
 * Bespoke chunky interlocking lowercase SVG wordmark ("jaraqeh")
 * drawn with pure geometric rounded vector paths and crisp black knockout cuts.
 */
export const JaraqehWordmark = memo(function JaraqehWordmark({
  className = '',
  height = 28,
}: {
  className?: string;
  height?: number;
}) {
  const letters: Array<{ transform: string; content: ReactNode }> = [
    {
      // j (dotless stem + hook; coral spark-dot sits cleanly above)
      transform: 'rotate(-5 21 30)',
      content: (
        <>
          <path
            d="M 22 20 L 22 39 C 22 45.8 15.8 48.2 10.6 45.2"
            stroke="#000000"
            strokeWidth="12.6"
          />
          <path
            d="M 22 20 L 22 39 C 22 45.8 15.8 48.2 10.6 45.2"
            stroke="#F5F5F7"
            strokeWidth="7.4"
          />
          <circle
            cx="22"
            cy="9.2"
            r="4.6"
            fill="#FF375F"
            stroke="#000000"
            strokeWidth="2.8"
          />
        </>
      ),
    },
    {
      // a (first)
      transform: 'rotate(3.5 41 30)',
      content: (
        <>
          <circle cx="40.5" cy="30" r="8.6" stroke="#000000" strokeWidth="12.6" />
          <path d="M 49.1 21.4 L 49.1 38.6" stroke="#000000" strokeWidth="12.6" />
          <circle cx="40.5" cy="30" r="8.6" stroke="#F5F5F7" strokeWidth="7.4" />
          <path d="M 49.1 21.4 L 49.1 38.6" stroke="#F5F5F7" strokeWidth="7.4" />
        </>
      ),
    },
    {
      // r
      transform: 'rotate(-3.5 66 29)',
      content: (
        <>
          <path
            d="M 61.5 21.4 L 61.5 38.6 M 61.5 28.5 C 61.5 22.8 66 20.8 71.8 21.8"
            stroke="#000000"
            strokeWidth="12.6"
          />
          <path
            d="M 61.5 21.4 L 61.5 38.6 M 61.5 28.5 C 61.5 22.8 66 20.8 71.8 21.8"
            stroke="#F5F5F7"
            strokeWidth="7.4"
          />
        </>
      ),
    },
    {
      // a (second)
      transform: 'rotate(3 88 30)',
      content: (
        <>
          <circle cx="87.5" cy="30" r="8.6" stroke="#000000" strokeWidth="12.6" />
          <path d="M 96.1 21.4 L 96.1 38.6" stroke="#000000" strokeWidth="12.6" />
          <circle cx="87.5" cy="30" r="8.6" stroke="#F5F5F7" strokeWidth="7.4" />
          <path d="M 96.1 21.4 L 96.1 38.6" stroke="#F5F5F7" strokeWidth="7.4" />
        </>
      ),
    },
    {
      // q
      transform: 'rotate(-2.5 117 31)',
      content: (
        <>
          <circle cx="116.5" cy="30" r="8.6" stroke="#000000" strokeWidth="12.6" />
          <path d="M 125.1 21.4 L 125.1 46.2" stroke="#000000" strokeWidth="12.6" />
          <circle cx="116.5" cy="30" r="8.6" stroke="#F5F5F7" strokeWidth="7.4" />
          <path d="M 125.1 21.4 L 125.1 46.2" stroke="#F5F5F7" strokeWidth="7.4" />
        </>
      ),
    },
    {
      // e
      transform: 'rotate(3 145.5 30)',
      content: (
        <>
          <path
            d="M 137.4 29.6 L 154.2 29.6 C 154.2 23.8 150.4 21 145.6 21 C 140.4 21 136.8 24.8 136.8 30 C 136.8 35.4 140.6 38.8 146 38.8 C 149.4 38.8 152 37.6 153.6 35.7"
            stroke="#000000"
            strokeWidth="12.4"
          />
          <path
            d="M 137.4 29.6 L 154.2 29.6 C 154.2 23.8 150.4 21 145.6 21 C 140.4 21 136.8 24.8 136.8 30 C 136.8 35.4 140.6 38.8 146 38.8 C 149.4 38.8 152 37.6 153.6 35.7"
            stroke="#F5F5F7"
            strokeWidth="7.2"
          />
        </>
      ),
    },
    {
      // h
      transform: 'rotate(-2.5 175 27)',
      content: (
        <>
          <path
            d="M 166.8 11.8 L 166.8 38.6 M 166.8 28.6 C 166.8 22.8 171.2 20.8 176.2 20.8 C 181 20.8 184 23.8 184 29.2 L 184 38.6"
            stroke="#000000"
            strokeWidth="12.6"
          />
          <path
            d="M 166.8 11.8 L 166.8 38.6 M 166.8 28.6 C 166.8 22.8 171.2 20.8 176.2 20.8 C 181 20.8 184 23.8 184 29.2 L 184 38.6"
            stroke="#F5F5F7"
            strokeWidth="7.4"
          />
        </>
      ),
    },
  ];

  return (
    <svg
      role="img"
      aria-label="jaraqeh"
      viewBox="2 0 192 54"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ height, width: 'auto', direction: 'ltr' }}
      className={`inline-block shrink-0 select-none ${className}`}
    >
      {letters.map((l, idx) => (
        <g key={idx} transform={l.transform}>
          {l.content}
        </g>
      ))}
    </svg>
  );
});

// Keep BrandWordmark alias so any existing import continues working cleanly
export const BrandWordmark = JaraqehWordmark;

export const VerifiedBadge = memo(function VerifiedBadge({
  size = 15,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`inline-block shrink-0 ${className}`}
      aria-label="تأیید شده"
    >
      <path
        d="M12 1.5l2.2 1.75 2.8-.18 1.25 2.5 2.55 1.2-.15 2.82L22.5 12l-1.85 2.4.15 2.82-2.55 1.2-1.25 2.5-2.8-.18L12 22.5l-2.2-1.75-2.8.18-1.25-2.5-2.55-1.2.15-2.82L1.5 12l1.85-2.4-.15-2.82 2.55-1.2 1.25-2.5 2.8.18L12 1.5z"
        fill="#0A84FF"
      />
      <path
        d="M8.5 12.3l2.25 2.25 4.85-5"
        stroke="#FFFFFF"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
});

/**
 * 8 genuinely distinct editorial character avatars
 * (varied hairstyles, accessories, skin tones, collars, expressions).
 */
export const EditorialAvatar = memo(function EditorialAvatar({
  avatarId = 0,
  size = 38,
  className = '',
}: {
  avatarId?: number;
  size?: number;
  className?: string;
}) {
  const id = Math.abs(avatarId) % 8;

  switch (id) {
    case 0: // Amir: Buzz cut, racing jacket collar, confident smirk, warm olive skin
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#F2E7DC" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#1E293B" />
          <path d="M24 44l8 10 8-10" fill="#E11D48" />
          <rect x="27.5" y="36" width="9" height="10" rx="3" fill="#D9A382" />
          <circle cx="32" cy="28" r="12.5" fill="#E2AE8C" />
          <path d="M20 26c0-8 5.2-13.5 12-13.5S44 18 44 26c-3-4-7.5-5.5-12-5.5S23 22 20 26z" fill="#18181B" />
          <rect x="22" y="25" width="8.5" height="5" rx="2" fill="#0F172A" />
          <rect x="33.5" y="25" width="8.5" height="5" rx="2" fill="#0F172A" />
          <path d="M30.5 27h3" stroke="#0F172A" strokeWidth="1.8" />
          <path d="M28.5 34.5c2.2 1.4 5.2 1 6.8-.6" fill="none" stroke="#8C4A32" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 1: // Sara: Sleek bob hair, coral turtleneck, subtle round glasses
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#E6EEFF" />
          <path d="M14 38c0-15 6.5-26 18-26s18 11 18 26c0 6-2.5 10-5 11V34H19v15c-2.5-1-5-5-5-11z" fill="#2A1D29" />
          <path d="M11 63c3-13 10-18 21-18s18 5 21 18z" fill="#2563EB" />
          <rect x="27" y="40" width="10" height="7" rx="3" fill="#1D4ED8" />
          <circle cx="32" cy="29" r="12" fill="#F2C8AE" />
          <path d="M19.5 27c2-9 7.2-13.5 13-13.5 6 0 11 4 12 12-5-2-9-4.5-13-4.5-4.5 0-8 2-12 6z" fill="#2A1D29" />
          <circle cx="27" cy="29.5" r="3.6" fill="none" stroke="#334155" strokeWidth="1.5" />
          <circle cx="37" cy="29.5" r="3.6" fill="none" stroke="#334155" strokeWidth="1.5" />
          <path d="M30.6 29.5h2.8" stroke="#334155" strokeWidth="1.5" />
          <circle cx="27" cy="29.5" r="1.4" fill="#18181B" />
          <circle cx="37" cy="29.5" r="1.4" fill="#18181B" />
          <path d="M29 35.5c1.8 1.5 4.2 1.5 6 0" fill="none" stroke="#B45353" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 2: // Kian: Curly dark hair, sage cardigan, warm grin, medium tan skin
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#E9F3EC" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#065F46" />
          <path d="M27 44l5 12 5-12z" fill="#F8FAFC" />
          <circle cx="21" cy="21" r="6" fill="#1C1917" />
          <circle cx="27" cy="15.5" r="6.5" fill="#1C1917" />
          <circle cx="36" cy="15.5" r="6.5" fill="#1C1917" />
          <circle cx="43" cy="21" r="6" fill="#1C1917" />
          <circle cx="32" cy="29.5" r="12" fill="#C98E6B" />
          <circle cx="27.5" cy="29" r="1.7" fill="#18181B" />
          <circle cx="36.5" cy="29" r="1.7" fill="#18181B" />
          <path d="M27.5 34.5c2 2.4 7 2.4 9 0" fill="none" stroke="#5C2D18" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 3: // Reza: Knit amber beanie, studio hoodie, cool stubble
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#FFF0E5" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#334155" />
          <circle cx="32" cy="31" r="12" fill="#D59A77" />
          <path d="M20 34c1.5 6 6.5 9 12 9s10.5-3 12-9c-2 2.5-6.5 4.2-12 4.2S22 36.5 20 34z" fill="#3B2314" opacity="0.28" />
          <path d="M18.5 24c1-9 6.5-13 13.5-13s12.5 4 13.5 13z" fill="#EA580C" />
          <rect x="17.5" y="21.5" width="29" height="6" rx="3" fill="#C2410C" />
          <circle cx="27.5" cy="31" r="1.7" fill="#18181B" />
          <circle cx="36.5" cy="31" r="1.7" fill="#18181B" />
          <path d="M28.5 36.2h7" stroke="#6E3B23" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );

    case 4: // Arash (player_jaraqeh): Over-ear headphones, dark textured hair, crisp charcoal hoodie
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#EAEAF2" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#18181B" />
          <path d="M27 44c2.5 4 7.5 4 10 0" fill="none" stroke="#FF375F" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M18 29a14 14 0 0 1 28 0" fill="none" stroke="#3F3F46" strokeWidth="4" />
          <rect x="15" y="25" width="6" height="12" rx="3" fill="#FF375F" />
          <rect x="43" y="25" width="6" height="12" rx="3" fill="#FF375F" />
          <circle cx="32" cy="29" r="11.5" fill="#E8B899" />
          <path d="M20.5 26c1-8 6-12 11.5-12 6.5 0 10.5 3.5 11.5 11-3.5-2.8-8-4-12-4-4.5 0-8 2-11 5z" fill="#1F2937" />
          <circle cx="27.5" cy="29.5" r="1.7" fill="#18181B" />
          <circle cx="36.5" cy="29.5" r="1.7" fill="#18181B" />
          <path d="M28.5 34.8c2 1.8 5 1.8 7 0" fill="none" stroke="#8C4A32" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );

    case 5: // Mina: High ponytail bun, teal jacket, playful wink, fair peach skin
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#E3F4F2" />
          <circle cx="32" cy="11" r="7" fill="#3F271B" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#0F766E" />
          <circle cx="32" cy="29" r="12" fill="#F5D0B8" />
          <path d="M20 27c1-8 6-12 12-12s11 4 12 12c-4-4.5-8.5-5.5-12-5.5S24 22.5 20 27z" fill="#3F271B" />
          <circle cx="27" cy="29.5" r="1.7" fill="#18181B" />
          <path d="M34.5 29.5c1-1.5 3-1.5 4 0" fill="none" stroke="#18181B" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="23.5" cy="33" r="2.2" fill="#FF375F" opacity="0.22" />
          <circle cx="40.5" cy="33" r="2.2" fill="#FF375F" opacity="0.22" />
          <path d="M28.5 35c2 1.8 5 1.8 7 0" fill="none" stroke="#B45353" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 6: // Nima: Bucket hat / cap vibe, deep espresso skin, warm cream sweater
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#F4F1E8" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#FDE68A" />
          <circle cx="32" cy="30" r="12" fill="#8D5A3C" />
          <path d="M18 24c1.5-8 6.8-12 14-12s12.5 4 14 12z" fill="#1E3A2F" />
          <path d="M14 25c6-3 30-3 36 0-3 2.5-10 3.5-18 3.5S17 27.5 14 25z" fill="#14532D" />
          <circle cx="27.5" cy="31.5" r="1.7" fill="#18181B" />
          <circle cx="36.5" cy="31.5" r="1.7" fill="#18181B" />
          <path d="M28.5 36.5c2 1.6 5 1.6 7 0" fill="none" stroke="#3B1E10" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 7: // Pouya: Side-swept auburn hair, crisp white tee & indigo overshirt, freckles
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" className={`rounded-full shrink-0 ${className}`} aria-hidden="true">
          <circle cx="32" cy="32" r="32" fill="#EEF0FA" />
          <path d="M10 63c3-14 11-19 22-19s19 5 22 19z" fill="#3730A3" />
          <path d="M26 44l6 15 6-15z" fill="#F8FAFC" />
          <circle cx="32" cy="29" r="12" fill="#F3CBB0" />
          <path d="M19 26c1.5-9 7.5-13 15-13 6 0 10.5 3.5 11.5 10-6-1-10.5-3.5-15-2-4.5 1.5-8.5 2-11.5 5z" fill="#9A3412" />
          <circle cx="27.5" cy="29.5" r="1.7" fill="#18181B" />
          <circle cx="36.5" cy="29.5" r="1.7" fill="#18181B" />
          <circle cx="24" cy="33" r="0.9" fill="#B45309" opacity="0.55" />
          <circle cx="40" cy="33" r="0.9" fill="#B45309" opacity="0.55" />
          <path d="M28.5 35c1.8 1.5 5.2 1.5 7 0" fill="none" stroke="#8C4A32" strokeWidth="1.7" strokeLinecap="round" />
        </svg>
      );
  }
});

// Custom Social Network Brand Icons for Share Sheet
export const TelegramIcon = memo(function TelegramIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.665 3.717l-17.73 6.837c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l.002.001-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" />
    </svg>
  );
});

export const WhatsAppIcon = memo(function WhatsAppIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.8 20.2l1.2-4.1A8.3 8.3 0 1 1 8.5 19.3l-4.7.9z" />
      <path d="M9.4 9.1c.2-.4.5-.5.8-.5h.5c.2 0 .4.1.5.4l.7 1.6c.1.2.1.5-.1.7l-.5.6c.6 1 1.4 1.8 2.4 2.4l.6-.5c.2-.2.5-.2.7-.1l1.6.7c.3.1.4.3.4.5v.5c0 .3-.2.6-.5.8-.5.3-1.3.4-2.1.1-1.9-.6-4.4-2.9-5.2-4.9-.3-.8-.2-1.7.2-2.3z" fill="currentColor" stroke="none" />
    </svg>
  );
});

export const InstagramIcon = memo(function InstagramIcon({ size = 21 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.8" />
      <circle cx="17.2" cy="6.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
});

export const SmsBubbleIcon = memo(function SmsBubbleIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 3.5c-5 0-9 3.4-9 7.6 0 2.3 1.2 4.3 3.1 5.7-.2 1.2-.8 2.5-1.6 3.5-.2.2 0 .5.3.5 1.8-.2 3.4-.9 4.6-1.8.8.2 1.7.3 2.6.3 5 0 9-3.4 9-7.6s-4-8.2-9-8.2z" />
    </svg>
  );
});

export function PencilIcon({ size = 13, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2} {...p}>
      <path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L8.2 18.1l-4 .9.9-4L16.5 3.8z" />
    </svg>
  );
}

export function MenuIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M4 7h16" />
      <path d="M4 12h11" />
      <path d="M4 17h14" />
    </svg>
  );
}

export function SearchIcon({ size = 20, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4 4" />
    </svg>
  );
}

export function BellIcon({ size = 20, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4.5 1.8 6 2 6.5H4.5c.2-.5 2-2 2-6.5z" />
      <path d="M10 19a2.1 2.1 0 0 0 4 0" />
    </svg>
  );
}

export function HeartIcon({ size = 22, filled = false, ...p }: IconProps & { filled?: boolean }) {
  return (
    <svg
      {...base(size)}
      fill={filled ? 'currentColor' : 'none'}
      strokeWidth={filled ? 1.5 : 1.9}
      {...p}
    >
      <path d="M12 20.2s-7.4-4.55-9-9.15C1.78 7.5 3.9 4.5 7.2 4.5c2 0 3.55 1.05 4.8 2.65C13.25 5.55 14.8 4.5 16.8 4.5c3.3 0 5.42 3 4.2 6.55-1.6 4.6-9 9.15-9 9.15z" />
    </svg>
  );
}

export function CommentIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M20.5 11.6a8.2 8.2 0 0 1-8.5 8 8.7 8.7 0 0 1-3.4-.7L4 20.5l1.35-4.15A7.9 7.9 0 0 1 3.5 11.6c0-4.4 3.8-8 8.5-8s8.5 3.6 8.5 8z" />
    </svg>
  );
}

export function SlidersIcon({ size = 20, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M4 7h4m4 0h8" />
      <circle cx="10" cy="7" r="2" />
      <path d="M4 12h10m4 0h2" />
      <circle cx="16" cy="12" r="2" />
      <path d="M4 17h2m4 0h10" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

export function SharePlaneIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M21 3.8L10.3 14.5" />
      <path d="M21 3.8l-6.6 16.4-4.1-5.7-5.7-4.1L21 3.8z" />
    </svg>
  );
}

export function BookmarkIcon({ size = 20, filled = false, ...p }: IconProps & { filled?: boolean }) {
  return (
    <svg {...base(size)} fill={filled ? 'currentColor' : 'none'} {...p}>
      <path d="M6.5 4.2h11a1 1 0 0 1 1 1v15.2l-6.5-4.1-6.5 4.1V5.2a1 1 0 0 1 1-1z" />
    </svg>
  );
}

export function VolumeIcon({ size = 20, muted = false, ...p }: IconProps & { muted?: boolean }) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {muted ? (
        <>
          <path d="M16 9.5l4.5 5" />
          <path d="M20.5 9.5l-4.5 5" />
        </>
      ) : (
        <>
          <path d="M15.8 9a4.5 4.5 0 0 1 0 6" />
          <path d="M18.6 6.5a8 8 0 0 1 0 11" />
        </>
      )}
    </svg>
  );
}

export function RestartIcon({ size = 17, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.1} {...p}>
      <path d="M4.5 12a7.5 7.5 0 1 1 2.2 5.3" />
      <path d="M4.5 7.5v4.5H9" />
    </svg>
  );
}

export function TrophyIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2} {...p}>
      <path d="M7 4h10v5a5 5 0 0 1-10 0V4z" />
      <path d="M7 6H4.5a2 2 0 0 0 0 4H7" />
      <path d="M17 6h2.5a2 2 0 0 1 0 4H17" />
      <path d="M12 14v4" />
      <path d="M8.5 20h7" />
    </svg>
  );
}

export function FlameIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...base(size)} fill="currentColor" stroke="none" {...p}>
      <path d="M12.5 2.5c.4 3.1-1.2 4.9-2.2 6.2-.5.6-.8 1.2-.8 2 0 1 .7 1.8 1.6 1.8 1.4 0 2.3-1.4 2.4-2.8 1.7 1.5 3.5 3.7 3.5 6.3 0 3.2-2.4 5.5-5.5 5.5S6 19.2 6 15.8c0-2.7 1.6-4.7 3-6.5 1.3-1.7 2.8-3.6 3.5-6.8z" />
    </svg>
  );
}

export function CoinIcon({ size = 14, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2} {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.8" strokeWidth={1.4} opacity={0.65} />
    </svg>
  );
}

export function FeedIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <rect x="4.5" y="4" width="15" height="16" rx="4" />
      <path d="M10.2 9.4l5 2.6-5 2.6V9.4z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ArrowDownIcon({ size = 20, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.2} {...p}>
      <path d="M12 5v14" />
      <path d="M6.5 13.5L12 19l5.5-5.5" />
    </svg>
  );
}

export function ArrowUpIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.2} {...p}>
      <path d="M12 19V5" />
      <path d="M6.5 10.5L12 5l5.5 5.5" />
    </svg>
  );
}

export function ExploreIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.4 8.6l-2.1 4.7-4.7 2.1 2.1-4.7 4.7-2.1z" fill="currentColor" fillOpacity={0.2} />
    </svg>
  );
}

export function DraftsIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <rect x="4" y="4" width="7" height="7" rx="2" />
      <rect x="13" y="4" width="7" height="7" rx="2" />
      <rect x="4" y="13" width="7" height="7" rx="2" />
      <rect x="13" y="13" width="7" height="7" rx="2" />
    </svg>
  );
}

export function ProfileIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="12" cy="8.2" r="3.8" />
      <path d="M5 19.5c.8-3.4 3.5-5.4 7-5.4s6.2 2 7 5.4" />
    </svg>
  );
}

export function PlusIcon({ size = 24, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.5} {...p}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function CloseIcon({ size = 19, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.2} {...p}>
      <path d="M6.5 6.5l11 11" />
      <path d="M17.5 6.5l-11 11" />
    </svg>
  );
}

export function CheckIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} strokeWidth={2.4} {...p}>
      <path d="M5 12.6l4.6 4.6L19 7.5" />
    </svg>
  );
}

export function LinkIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M10 13.5a4.2 4.2 0 0 0 6 .1l2.4-2.4a4.2 4.2 0 0 0-6-6L11 6.6" />
      <path d="M14 10.5a4.2 4.2 0 0 0-6-.1L5.6 12.8a4.2 4.2 0 0 0 6 6L13 17.4" />
    </svg>
  );
}

export function GearIcon({ size = 21, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1z" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M14.5 6l-6 6 6 6" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M9.5 6l6 6-6 6" />
    </svg>
  );
}

export function QrIcon({ size = 19, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <rect x="4" y="4" width="6" height="6" rx="1" />
      <rect x="14" y="4" width="6" height="6" rx="1" />
      <rect x="4" y="14" width="6" height="6" rx="1" />
      <path d="M14 14h2v2h-2zM18 14h2v2h-2zM14 18h6v2h-6z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function ClockIcon({ size = 19, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function TrashIcon({
  size = 18,
  lidOpen = false,
  ...p
}: IconProps & { lidOpen?: boolean }) {
  return (
    <svg
      {...base(size)}
      style={{ overflow: 'visible', ...(p.style ?? {}) }}
      {...p}
    >
      <g
        data-part="trash-lid"
        style={{
          transformOrigin: '4.5px 7px',
          transform: lidOpen ? 'translateY(-4px) rotate(-58deg)' : 'translateY(0) rotate(0deg)',
          transition: 'transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)',
        }}
      >
        <path d="M4.5 7h15" />
        <path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2" />
      </g>
      <g data-part="trash-body">
        <path d="M6.5 7l.9 12a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-12" />
      </g>
    </svg>
  );
}

export function PlayIcon({ size = 16, ...p }: IconProps) {
  return (
    <svg {...base(size)} fill="currentColor" stroke="none" {...p}>
      <path d="M7 5.2v13.6L18.5 12 7 5.2z" />
    </svg>
  );
}

export function SendIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} fill="currentColor" stroke="none" {...p}>
      <path d="M3.5 11.4l16.3-7.1c.6-.3 1.2.3.9.9l-7.1 16.3c-.3.7-1.3.6-1.5-.1l-1.9-6.6-6.6-1.9c-.7-.2-.8-1.2-.1-1.5z" />
    </svg>
  );
}

export function ShieldIcon({ size = 19, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M12 3l7.5 3v5.4c0 4.6-3.1 8.4-7.5 9.6-4.4-1.2-7.5-5-7.5-9.6V6L12 3z" />
    </svg>
  );
}

export function CopyIcon({ size = 17, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

export function CodeIcon({ size = 18, ...p }: IconProps) {
  return (
    <svg {...base(size)} {...p}>
      <path d="M8.5 8l-4 4 4 4" />
      <path d="M15.5 8l4 4-4 4" />
      <path d="M13 6l-2 12" />
    </svg>
  );
}

export function BoltIcon({ size = 17, ...p }: IconProps) {
  return (
    <svg {...base(size)} fill="currentColor" stroke="none" {...p}>
      <path d="M13.2 2L5 13h6l-1.2 9L19 10.5h-6.2L13.2 2z" />
    </svg>
  );
}
