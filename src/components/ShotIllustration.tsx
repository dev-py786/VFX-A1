import type { ShotTypeId } from '../types/studio';

interface ShotIllustrationProps {
  shotType: ShotTypeId;
  active?: boolean;
}

export function ShotIllustration({ shotType, active = false }: ShotIllustrationProps) {
  const stroke = active ? '#c4b5fd' : '#94a3b8';
  const accent = active ? '#a855f7' : '#64748b';

  return (
    <svg
      viewBox="0 0 120 68"
      className="w-full h-14 rounded-md bg-slate-950/80 border border-white/5"
      aria-hidden="true"
    >
      {/* Safe-frame guide */}
      <rect x="6" y="6" width="108" height="56" rx="3" fill="none" stroke={accent} strokeOpacity="0.25" strokeDasharray="3 3" />

      {shotType === 'extreme-close-up' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <path d="M26 34 Q60 16 94 34 Q60 52 26 34 Z" />
          <circle cx="60" cy="34" r="9" stroke={accent} />
          <circle cx="60" cy="34" r="3" fill={accent} />
        </g>
      )}
      {shotType === 'close-up' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <circle cx="60" cy="28" r="14" />
          <path d="M34 62 C36 46, 84 46, 86 62" />
        </g>
      )}
      {shotType === 'medium-close-up' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <circle cx="60" cy="23" r="11" />
          <path d="M36 62 C38 40, 82 40, 84 62" />
        </g>
      )}
      {shotType === 'medium-shot' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <circle cx="60" cy="20" r="9" />
          <path d="M41 62 L44 33 L76 33 L79 62" />
        </g>
      )}
      {shotType === 'medium-full-shot' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <circle cx="60" cy="17" r="7" />
          <path d="M46 62 L48 27 L72 27 L74 62" />
          <line x1="60" y1="47" x2="60" y2="62" strokeOpacity="0.6" />
        </g>
      )}
      {shotType === 'full-shot' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <circle cx="60" cy="14" r="5.5" />
          <path d="M51 38 L53 21 L67 21 L69 38 M54 38 L52 59 M66 38 L68 59" />
        </g>
      )}
      {shotType === 'wide-shot' && (
        <g stroke={stroke} fill="none" strokeWidth="1.4">
          <line x1="12" y1="52" x2="108" y2="52" stroke={accent} strokeOpacity="0.5" />
          <rect x="16" y="18" width="22" height="34" strokeOpacity="0.4" />
          <rect x="84" y="22" width="20" height="30" strokeOpacity="0.4" />
          <circle cx="60" cy="30" r="4" />
          <path d="M55 52 L56 36 L64 36 L65 52" />
        </g>
      )}
      {shotType === 'extreme-wide-shot' && (
        <g stroke={stroke} fill="none" strokeWidth="1.4">
          <path d="M10 48 L36 24 L56 42 L78 20 L110 48" strokeOpacity="0.5" />
          <circle cx="60" cy="46" r="2" fill={accent} />
          <line x1="60" y1="48" x2="60" y2="55" />
        </g>
      )}
      {shotType === 'low-angle' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <path d="M28 58 L46 14 M92 58 L74 14" strokeOpacity="0.4" />
          <circle cx="60" cy="24" r="9" />
          <path d="M44 58 L49 34 L71 34 L76 58" />
          <path d="M18 52 L24 44 L30 52" stroke={accent} />
        </g>
      )}
      {shotType === 'high-angle' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <path d="M26 14 L46 56 M94 14 L74 56" strokeOpacity="0.4" />
          <circle cx="60" cy="38" r="8" />
          <path d="M48 56 L51 47 L69 47 L72 56" />
          <path d="M18 20 L24 28 L30 20" stroke={accent} />
        </g>
      )}
      {shotType === 'eye-level' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <line x1="12" y1="30" x2="108" y2="30" stroke={accent} strokeDasharray="2 3" strokeOpacity="0.6" />
          <circle cx="60" cy="30" r="10" />
          <path d="M43 60 C44 45, 76 45, 77 60" />
        </g>
      )}
      {shotType === 'birds-eye' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <rect x="20" y="14" width="80" height="40" strokeOpacity="0.25" />
          <ellipse cx="60" cy="34" rx="18" ry="8" />
          <circle cx="60" cy="34" r="6" fill={accent} fillOpacity="0.3" />
        </g>
      )}
      {shotType === 'worms-eye' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <line x1="12" y1="58" x2="108" y2="58" stroke={accent} />
          <path d="M30 58 L50 10 M90 58 L70 10" strokeOpacity="0.45" />
          <circle cx="60" cy="28" r="7" />
        </g>
      )}
      {shotType === 'side-profile' && (
        <g stroke={stroke} fill="none" strokeWidth="1.6">
          <path d="M52 14 C64 14, 72 22, 70 30 L74 34 L69 38 L68 45 C62 47, 56 46, 52 44 L50 59" />
          <path d="M52 14 C44 18, 43 32, 47 42" strokeOpacity="0.6" />
        </g>
      )}
      {shotType === 'over-the-shoulder' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <path d="M12 62 C14 38, 38 36, 48 62" fill={accent} fillOpacity="0.18" />
          <circle cx="76" cy="27" r="9" />
          <path d="M62 56 C64 42, 88 42, 90 56" />
        </g>
      )}
      {shotType === 'pov' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5">
          <path d="M18 58 L38 40 M102 58 L82 40" stroke={accent} strokeWidth="2" />
          <circle cx="60" cy="28" r="8" strokeOpacity="0.7" />
          <rect x="48" y="20" width="24" height="16" strokeDasharray="2 2" strokeOpacity="0.5" />
        </g>
      )}
      {shotType === 'dutch-angle' && (
        <g stroke={stroke} fill="none" strokeWidth="1.5" transform="rotate(-12 60 34)">
          <line x1="14" y1="48" x2="106" y2="48" stroke={accent} strokeOpacity="0.5" />
          <circle cx="60" cy="26" r="9" />
          <path d="M44 58 L47 37 L73 37 L76 58" />
        </g>
      )}
    </svg>
  );
}
