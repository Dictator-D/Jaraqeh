import { memo } from 'react';
import { EditorialAvatar } from './Icons';

interface PosterProps {
  variant: string;
  coverImage?: string;
  className?: string;
}

export const GamePosterArtwork = memo(function GamePosterArtwork({
  variant,
  coverImage,
  className = '',
}: PosterProps) {
  if (coverImage) {
    return (
      <img
        src={coverImage}
        alt=""
        loading="lazy"
        decoding="async"
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }
  switch (variant) {
    case 'spark-neon':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="spBg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#141622" />
              <stop offset="100%" stopColor="#09090D" />
            </linearGradient>
          </defs>
          <rect width="240" height="320" fill="url(#spBg)" />
          <path d="M0 64H240M0 128H240M0 192H240M0 256H240M60 0V320M120 0V320M180 0V320" stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
          <rect x="22" y="54" width="44" height="18" rx="6" fill="#FF375F" />
          <rect x="74" y="54" width="44" height="18" rx="6" fill="#FFD60A" />
          <rect x="126" y="54" width="44" height="18" rx="6" fill="#FF9F0A" />
          <rect x="178" y="54" width="40" height="18" rx="6" fill="#30D158" />
          <rect x="22" y="80" width="44" height="18" rx="6" fill="#0A84FF" />
          <rect x="126" y="80" width="44" height="18" rx="6" fill="#FF375F" />
          <rect x="178" y="80" width="40" height="18" rx="6" fill="#FFD60A" />
          <circle cx="96" cy="140" r="8" fill="#FF375F" opacity="0.28" />
          <circle cx="110" cy="176" r="10" fill="#FF375F" opacity="0.45" />
          <circle cx="128" cy="212" r="12" fill="#FFFFFF" stroke="#FF375F" strokeWidth="3.5" />
          <rect x="64" y="258" width="112" height="16" rx="8" fill="#FFFFFF" />
          <rect x="86" y="263" width="68" height="6" rx="3" fill="#FF375F" />
        </svg>
      );

    case 'spark-crimson':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#180E14" />
          <rect x="24" y="60" width="42" height="18" rx="6" fill="#FF375F" />
          <rect x="74" y="60" width="42" height="18" rx="6" fill="#FF9F0A" />
          <rect x="124" y="60" width="42" height="18" rx="6" fill="#FF375F" />
          <rect x="174" y="60" width="42" height="18" rx="6" fill="#FFD60A" />
          <rect x="48" y="86" width="44" height="18" rx="6" fill="#0A84FF" />
          <rect x="148" y="86" width="44" height="18" rx="6" fill="#30D158" />
          <circle cx="144" cy="174" r="12" fill="#FFD60A" opacity="0.32" />
          <circle cx="118" cy="208" r="13" fill="#FFFFFF" stroke="#FFD60A" strokeWidth="3.5" />
          <rect x="66" y="258" width="108" height="16" rx="8" fill="#FFFFFF" />
          <rect x="88" y="263" width="64" height="6" rx="3" fill="#FFD60A" />
        </svg>
      );

    case 'flux-aurora':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <defs>
            <radialGradient id="fxBg" cx="50%" cy="45%" r="70%">
              <stop offset="0%" stopColor="#1B2238" />
              <stop offset="100%" stopColor="#090B12" />
            </radialGradient>
          </defs>
          <rect width="240" height="320" fill="url(#fxBg)" />
          <circle cx="120" cy="160" r="88" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1.5" />
          <circle cx="120" cy="160" r="54" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
          <circle cx="120" cy="64" r="22" fill="none" stroke="#FF375F" strokeWidth="4" />
          <circle cx="120" cy="64" r="13" fill="#FF375F" />
          <circle cx="72" cy="148" r="28" fill="#FF375F" />
          <circle cx="72" cy="148" r="35" fill="none" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="2.5" />
          <circle cx="62" cy="138" r="7" fill="rgba(255,255,255,0.38)" />
          <circle cx="164" cy="144" r="24" fill="#0A84FF" opacity="0.85" />
          <circle cx="155" cy="135" r="6" fill="rgba(255,255,255,0.35)" />
          <circle cx="114" cy="218" r="30" fill="#30D158" opacity="0.85" />
          <circle cx="102" cy="206" r="8" fill="rgba(255,255,255,0.35)" />
          <circle cx="176" cy="236" r="22" fill="#FFD60A" opacity="0.9" />
          <circle cx="168" cy="228" r="5" fill="rgba(255,255,255,0.4)" />
        </svg>
      );

    case 'pocket-lavender':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#E8E6F0" />
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={i} cx={92 + i * 14} cy="56" r="2.5" fill="rgba(30,41,59,0.16)" />
          ))}
          <rect x="26" y="76" width="188" height="188" rx="26" fill="rgba(0,0,0,0.08)" transform="translate(0 6)" />
          <rect x="26" y="76" width="188" height="188" rx="26" fill="#F8FAFC" stroke="rgba(15,23,42,0.08)" strokeWidth="2" />
          {[0, 1, 2, 3].map((r) =>
            [0, 1, 2, 3].map((c) => {
              const x = 40 + c * 41;
              const y = 90 + r * 41;
              const activeColor =
                r === 1 && c === 1 ? '#2563EB' : r === 2 && c === 2 ? '#FF375F' : r === 0 && c === 3 ? '#F59E0B' : r === 3 && c === 0 ? '#10B981' : null;
              return (
                <g key={`${r}-${c}`}>
                  <rect x={x} y={y + 4} width="35" height="33" rx="9" fill={activeColor ? 'rgba(15,23,42,0.22)' : '#CBD5E1'} />
                  <rect x={x} y={y} width="35" height="33" rx="9" fill={activeColor || '#FFFFFF'} />
                  {activeColor && <circle cx={x + 17.5} cy={y + 16.5} r="8" fill="none" stroke="#FFFFFF" strokeWidth="3.2" />}
                </g>
              );
            })
          )}
        </svg>
      );

    case 'pocket-blueprint':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#DCE8F7" />
          <path d="M0 80H240M0 160H240M0 240H240M60 0V320M120 0V320M180 0V320" stroke="rgba(2,132,199,0.12)" strokeWidth="1" />
          <rect x="26" y="76" width="188" height="188" rx="22" fill="#F7FBFF" stroke="#0284C7" strokeOpacity="0.22" strokeWidth="2" />
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3, 4].map((c) => {
              const x = 38 + c * 33;
              const y = 88 + r * 33;
              const active =
                (r === 1 && c === 3) ? '#0284C7' : (r === 2 && c === 1) ? '#0F766E' : (r === 3 && c === 3) ? '#E11D48' : null;
              return (
                <g key={`${r}-${c}`}>
                  <rect x={x} y={y + 3} width="28" height="27" rx="7" fill={active ? '#0F172A' : '#CBD5E1'} fillOpacity="0.45" />
                  <rect x={x} y={y} width="28" height="27" rx="7" fill={active || '#FFFFFF'} />
                </g>
              );
            })
          )}
        </svg>
      );

    case 'stack-paper':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#F7F5F0" />
          <path d="M0 40H240M0 80H240M0 120H240M0 160H240M0 200H240M0 240H240M40 0V320M80 0V320M120 0V320M160 0V320M200 0V320" stroke="rgba(0,0,0,0.05)" strokeWidth="1" />
          <rect x="42" y="232" width="156" height="28" rx="4" fill="#18181B" />
          <rect x="52" y="202" width="136" height="28" rx="4" fill="#2563EB" />
          <rect x="56" y="172" width="128" height="28" rx="4" fill="#EF4444" />
          <rect x="64" y="142" width="112" height="28" rx="4" fill="#F59E0B" />
          <rect x="68" y="112" width="104" height="28" rx="4" fill="#059669" />
          <rect x="92" y="72" width="104" height="26" rx="4" fill="#2563EB" opacity="0.92" />
          <ellipse cx="120" cy="126" rx="72" ry="16" fill="none" stroke="#18181B" strokeWidth="2" opacity="0.22" />
        </svg>
      );

    case 'stack-matcha':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#EFF4EC" />
          <path d="M0 64H240M0 128H240M0 192H240M0 256H240M60 0V320M120 0V320M180 0V320" stroke="rgba(20,38,30,0.06)" strokeWidth="1" />
          <rect x="44" y="226" width="152" height="28" rx="5" fill="#1F362B" />
          <rect x="52" y="196" width="136" height="28" rx="5" fill="#059669" />
          <rect x="58" y="166" width="124" height="28" rx="5" fill="#65A30D" />
          <rect x="64" y="136" width="112" height="28" rx="5" fill="#D97706" />
          <rect x="74" y="106" width="92" height="28" rx="5" fill="#0F766E" />
          <rect x="38" y="114" width="26" height="24" rx="4" fill="#059669" transform="rotate(-24 51 126)" />
        </svg>
      );

    case 'hop-golden':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="hgSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FED7AA" />
              <stop offset="100%" stopColor="#F97316" />
            </linearGradient>
          </defs>
          <rect width="240" height="320" fill="url(#hgSky)" />
          <circle cx="164" cy="108" r="46" fill="#FFF7ED" opacity="0.9" />
          <path d="M0 240V165h38v75h12v-95h44v95h14v-60h36v60h18v-112h42v112h36v80H0z" fill="#334155" opacity="0.4" />
          <rect y="228" width="240" height="92" fill="#1E293B" />
          <rect y="228" width="240" height="9" fill="#475569" />
          <polygon points="154,228 206,202 206,228" fill="#FFFFFF" />
          <g transform="translate(94 188) rotate(-18)">
            <circle cx="-18" cy="18" r="12" fill="#0F172A" />
            <circle cx="20" cy="18" r="12" fill="#0F172A" />
            <path d="M-20 12 L-2 0 L18 2 L24 14 L-12 16 Z" fill="#FFFFFF" />
            <circle cx="6" cy="-22" r="8" fill="#FFFFFF" />
            <rect x="8" y="-25" width="6" height="4" fill="#0F172A" />
          </g>
        </svg>
      );

    case 'hop-clay':
    default:
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="hcSky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#EED6C4" />
              <stop offset="100%" stopColor="#C2410C" />
            </linearGradient>
          </defs>
          <rect width="240" height="320" fill="url(#hcSky)" />
          <circle cx="76" cy="96" r="42" fill="#FDE6C4" opacity="0.88" />
          <path d="M0 240V182h52v58h14v-88h48v88h18v-104h56v104h52v80H0z" fill="#3D2C2E" opacity="0.48" />
          <rect y="232" width="240" height="88" fill="#2E1F21" />
          <rect y="232" width="240" height="8" fill="#8D6E63" />
          <polygon points="140,232 196,204 196,232" fill="#FAF3ED" />
          <g transform="translate(88 182) rotate(-22)">
            <circle cx="-18" cy="18" r="12" fill="#1C1917" />
            <circle cx="20" cy="18" r="12" fill="#1C1917" />
            <path d="M-20 12 L-2 0 L18 2 L24 14 L-12 16 Z" fill="#FAF3ED" />
            <circle cx="6" cy="-22" r="8" fill="#FAF3ED" />
          </g>
        </svg>
      );
  }
});

export const AvatarArtwork = memo(function AvatarArtwork({
  avatarId = 0,
  size = 38,
  className = '',
}: {
  avatarId?: number;
  size?: number;
  className?: string;
}) {
  return <EditorialAvatar avatarId={avatarId} size={size} className={className} />;
});
