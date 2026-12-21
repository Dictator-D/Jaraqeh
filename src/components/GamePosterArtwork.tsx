import { memo } from 'react';
import { EditorialAvatar } from './Icons';

interface PosterProps {
  variant: string;
  className?: string;
}

export const GamePosterArtwork = memo(function GamePosterArtwork({ variant, className = '' }: PosterProps) {
  switch (variant) {
    case 'asphalt-daylight':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#EFECE4" />
          <circle cx="38" cy="70" r="24" fill="#5E8C61" />
          <circle cx="32" cy="64" r="14" fill="#7BA87D" />
          <circle cx="206" cy="212" r="28" fill="#5E8C61" />
          <circle cx="198" cy="204" r="16" fill="#7BA87D" />
          <path d="M56 330 Q62 210 132 150 T168 -10" stroke="#E11D48" strokeWidth="92" fill="none" />
          <path d="M56 330 Q62 210 132 150 T168 -10" stroke="#FFFFFF" strokeWidth="92" strokeDasharray="24 24" fill="none" />
          <path d="M56 330 Q62 210 132 150 T168 -10" stroke="#2B2D31" strokeWidth="76" fill="none" />
          <path d="M56 330 Q62 210 132 150 T168 -10" stroke="rgba(255,255,255,0.28)" strokeWidth="3" strokeDasharray="12 16" fill="none" />
          <g transform="translate(120 185) rotate(28)">
            <rect x="-15" y="-26" width="32" height="54" rx="9" fill="rgba(0,0,0,0.28)" transform="translate(5 5)" />
            <rect x="-16" y="-28" width="32" height="56" rx="9" fill="#FFFFFF" />
            <rect x="-5" y="-28" width="10" height="56" fill="#E11D48" />
            <rect x="-12" y="-12" width="24" height="15" rx="4" fill="#1E293B" />
            <rect x="-11" y="10" width="22" height="8" rx="3" fill="#1E293B" />
            <rect x="-17" y="21" width="34" height="5" rx="2" fill="#18181B" />
          </g>
          <circle cx="96" cy="222" r="10" fill="rgba(255,255,255,0.65)" />
          <circle cx="86" cy="236" r="14" fill="rgba(255,255,255,0.45)" />
        </svg>
      );

    case 'rally-midnight':
      return (
        <svg viewBox="0 0 240 320" className={`w-full h-full object-cover ${className}`} preserveAspectRatio="xMidYMid slice">
          <rect width="240" height="320" fill="#232830" />
          <circle cx="195" cy="78" r="22" fill="#2F5241" />
          <circle cx="34" cy="240" r="26" fill="#2F5241" />
          <path d="M180 330 Q168 205 106 148 T78 -10" stroke="#F59E0B" strokeWidth="92" fill="none" />
          <path d="M180 330 Q168 205 106 148 T78 -10" stroke="#E2E8F0" strokeWidth="92" strokeDasharray="22 22" fill="none" />
          <path d="M180 330 Q168 205 106 148 T78 -10" stroke="#111418" strokeWidth="76" fill="none" />
          <path d="M180 330 Q168 205 106 148 T78 -10" stroke="rgba(245,158,11,0.4)" strokeWidth="3" strokeDasharray="10 14" fill="none" />
          <g transform="translate(122 175) rotate(-32)">
            <rect x="-16" y="-28" width="32" height="56" rx="9" fill="#F8FAFC" />
            <rect x="-5" y="-28" width="10" height="56" fill="#F59E0B" />
            <rect x="-12" y="-12" width="24" height="15" rx="4" fill="#0F172A" />
            <rect x="-10" y="23" width="6" height="3" fill="#EF4444" />
            <rect x="4" y="23" width="6" height="3" fill="#EF4444" />
          </g>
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
