import { PortalType } from '../types/madrasa';

export function SidebarMosqueSilhouette({ portal }: { portal: PortalType }) {
  const palette: Record<PortalType, { fill: string; highlight: string; glow: string }> = {
    student: { fill: '#0A3C8C', highlight: '#38BDF8', glow: 'rgba(56, 189, 248, 0.25)' },
    teacher: { fill: '#086B4E', highlight: '#6EE7B7', glow: 'rgba(110, 231, 183, 0.24)' },
    parent: { fill: '#1259C9', highlight: '#7DD3FC', glow: 'rgba(125, 211, 252, 0.28)' },
    admin: { fill: '#5B21B6', highlight: '#F6D58E', glow: 'rgba(246, 213, 142, 0.24)' },
  };
  const c = palette[portal];

  return (
    <svg
      viewBox="0 0 260 150"
      className="w-full h-36 select-none pointer-events-none"
      aria-hidden="true"
      preserveAspectRatio="xMidYMax slice"
    >
      <defs>
        <radialGradient id={`mosque-glow-${portal}`} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor={c.glow} />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        <linearGradient id={`mosque-body-${portal}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={c.highlight} stopOpacity="0.34" />
          <stop offset="50%" stopColor={c.fill} stopOpacity="0.65" />
          <stop offset="100%" stopColor="#020617" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      <rect width="260" height="150" fill={`url(#mosque-glow-${portal})`} />

      {/* Stars */}
      <circle cx="38" cy="24" r="1.2" fill="#FDE68A" opacity="0.65" />
      <circle cx="88" cy="14" r="1" fill="#FDE68A" opacity="0.5" />
      <circle cx="176" cy="18" r="1.3" fill="#FDE68A" opacity="0.65" />
      <circle cx="226" cy="30" r="1.1" fill="#FDE68A" opacity="0.55" />

      {/* Left Minaret */}
      <g opacity="0.85">
        <rect x="28" y="54" width="12" height="96" fill={`url(#mosque-body-${portal})`} />
        <path d="M26 54 L42 54 L39 42 L29 42 Z" fill={c.highlight} opacity="0.32" />
        <path d="M29 42 C29 34 39 34 39 42 Z" fill={c.highlight} opacity="0.5" />
        <line x1="34" y1="26" x2="34" y2="34" stroke="#F6D58E" strokeWidth="1.2" opacity="0.7" />
        <circle cx="34" cy="25" r="1.8" fill="#F6D58E" opacity="0.75" />
        <rect x="25" y="74" width="18" height="3.5" rx="1.5" fill={c.highlight} opacity="0.35" />
      </g>

      {/* Right Minaret */}
      <g opacity="0.85">
        <rect x="220" y="54" width="12" height="96" fill={`url(#mosque-body-${portal})`} />
        <path d="M218 54 L234 54 L231 42 L221 42 Z" fill={c.highlight} opacity="0.32" />
        <path d="M221 42 C221 34 231 34 231 42 Z" fill={c.highlight} opacity="0.5" />
        <line x1="226" y1="26" x2="226" y2="34" stroke="#F6D58E" strokeWidth="1.2" opacity="0.7" />
        <circle cx="226" cy="25" r="1.8" fill="#F6D58E" opacity="0.75" />
        <rect x="217" y="74" width="18" height="3.5" rx="1.5" fill={c.highlight} opacity="0.35" />
      </g>

      {/* Side Domes */}
      <path
        d="M58 96 C58 76 92 76 92 96 Z"
        fill={`url(#mosque-body-${portal})`}
        stroke={c.highlight}
        strokeOpacity="0.28"
        strokeWidth="1"
      />
      <path
        d="M168 96 C168 76 202 76 202 96 Z"
        fill={`url(#mosque-body-${portal})`}
        stroke={c.highlight}
        strokeOpacity="0.28"
        strokeWidth="1"
      />

      {/* Central Grand Dome */}
      <line x1="130" y1="16" x2="130" y2="32" stroke="#F6D58E" strokeWidth="1.4" opacity="0.85" />
      <path d="M126.5 18 A4.2 4.2 0 1 0 133.5 18 A3.1 3.1 0 1 1 126.5 18 Z" fill="#F6D58E" opacity="0.9" />
      <path
        d="M90 88 C90 42 130 28 130 28 C130 28 170 42 170 88 Z"
        fill={`url(#mosque-body-${portal})`}
        stroke={c.highlight}
        strokeOpacity="0.4"
        strokeWidth="1.2"
      />

      {/* Base Facade & Illuminated Windows */}
      <rect x="44" y="88" width="172" height="62" fill={`url(#mosque-body-${portal})`} />
      <path d="M118 150 L118 112 C118 100 142 100 142 112 L142 150 Z" fill="#F6D58E" opacity="0.22" />
      <path d="M68 150 L68 118 C68 110 82 110 82 118 L82 150 Z" fill={c.highlight} opacity="0.22" />
      <path d="M178 150 L178 118 C178 110 192 110 192 118 L192 150 Z" fill={c.highlight} opacity="0.22" />
    </svg>
  );
}

export function HeroCurvedGoldWave() {
  return (
    <svg
      viewBox="0 0 800 220"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gold-wave-stroke" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#F6D58E" stopOpacity="0.1" />
          <stop offset="50%" stopColor="#F6D58E" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#EAB308" stopOpacity="0.18" />
        </linearGradient>
      </defs>
      <path
        d="M0,188 Q220,130 430,170 T800,115 L800,220 L0,220 Z"
        fill="rgba(255,255,255,0.04)"
      />
      <path
        d="M0,185 Q240,122 470,162 T800,98"
        fill="none"
        stroke="url(#gold-wave-stroke)"
        strokeWidth="1.5"
      />
      <path
        d="M0,36 Q260,8 520,48 T800,24"
        fill="none"
        stroke="url(#gold-wave-stroke)"
        strokeWidth="1"
        opacity="0.6"
      />
    </svg>
  );
}

export function StudentHeroArtwork() {
  return (
    <svg
      viewBox="0 0 360 190"
      className="w-full h-full max-w-[340px] select-none pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="stu-glow" cx="56%" cy="56%" r="50%">
          <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.32" />
          <stop offset="55%" stopColor="#38BDF8" stopOpacity="0.14" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        <linearGradient id="rehal-wood" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#C27D38" />
          <stop offset="100%" stopColor="#7C4716" />
        </linearGradient>
        <linearGradient id="quran-page" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFDF5" />
          <stop offset="100%" stopColor="#F5E6C4" />
        </linearGradient>
      </defs>

      <rect width="360" height="190" fill="url(#stu-glow)" />

      {/* Distant Mosque Silhouette */}
      <g opacity="0.36" fill="#0EA5E9">
        <rect x="42" y="96" width="8" height="72" />
        <path d="M40 96 L52 96 L46 80 Z" />
        <path d="M72 125 C72 95 112 88 112 88 C112 88 152 95 152 125 L152 168 L72 168 Z" />
        <rect x="166" y="88" width="8" height="80" />
        <path d="M164 88 L176 88 L170 72 Z" />
      </g>

      {/* Hanging Golden Lanterns */}
      {[
        { x: 205, len: 34, s: 0.9 },
        { x: 256, len: 22, s: 1 },
        { x: 306, len: 42, s: 0.85 },
      ].map((lamp, idx) => (
        <g key={idx} transform={`translate(${lamp.x}, 0) scale(${lamp.s})`}>
          <line x1="0" y1="0" x2="0" y2={lamp.len} stroke="#F6D58E" strokeWidth="1.2" opacity="0.8" />
          <circle cx="0" cy={lamp.len + 14} r="16" fill="#FDE68A" opacity="0.16" />
          <path d={`M-7 ${lamp.len + 6} L0 ${lamp.len} L7 ${lamp.len + 6} L5 ${lamp.len + 20} L0 ${lamp.len + 25} L-5 ${lamp.len + 20} Z`} fill="#F6D58E" stroke="#B45309" strokeWidth="0.8" />
          <ellipse cx="0" cy={lamp.len + 13} rx="3" ry="5" fill="#FFFBEB" />
        </g>
      ))}

      {/* Wooden Rehal Stand */}
      <path d="M162 178 L208 134 L222 134 L178 178 Z" fill="url(#rehal-wood)" />
      <path d="M294 178 L248 134 L234 134 L278 178 Z" fill="url(#rehal-wood)" />
      <path d="M148 114 L228 140 L228 148 L145 121 Z" fill="#9A5B20" />
      <path d="M308 114 L228 140 L228 148 L311 121 Z" fill="#7C4716" />

      {/* Open Illuminated Quran */}
      <path d="M148 108 C176 96 206 102 228 118 L228 142 C205 128 176 122 146 130 Z" fill="url(#quran-page)" stroke="#D97706" strokeWidth="1" />
      <path d="M308 108 C280 96 250 102 228 118 L228 142 C251 128 280 122 310 130 Z" fill="url(#quran-page)" stroke="#D97706" strokeWidth="1" />
      {/* Gold Border & Script Lines */}
      <path d="M158 112 C180 105 202 108 219 119 M158 118 C180 111 202 114 219 125 M158 124 C180 117 202 120 219 131" stroke="#92400E" strokeWidth="1.2" opacity="0.55" fill="none" />
      <path d="M298 112 C276 105 254 108 237 119 M298 118 C276 111 254 114 237 125 M298 124 C276 117 254 120 237 131" stroke="#92400E" strokeWidth="1.2" opacity="0.55" fill="none" />
    </svg>
  );
}

export function TeacherHeroArtwork() {
  return (
    <svg
      viewBox="0 0 360 190"
      className="w-full h-full max-w-[340px] select-none pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="teach-glow" cx="62%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#F6D58E" stopOpacity="0.3" />
          <stop offset="60%" stopColor="#10B981" stopOpacity="0.14" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
      </defs>

      <rect width="360" height="190" fill="url(#teach-glow)" />

      {/* Mosque Mihrab & Domes Backdrop */}
      <g opacity="0.38" fill="#34D399">
        <path d="M40 175 L40 112 C40 78 96 78 96 112 L96 175 Z" />
        <path d="M126 175 L126 96 C126 54 198 54 198 96 L198 175 Z" />
        <rect x="218" y="64" width="10" height="111" />
        <path d="M216 64 L230 64 L223 44 Z" />
      </g>

      {/* Hanging Gold Crescent Lamps */}
      {[
        { x: 188, y: 38 },
        { x: 266, y: 26 },
        { x: 318, y: 48 },
      ].map((l, i) => (
        <g key={i}>
          <line x1={l.x} y1="0" x2={l.x} y2={l.y} stroke="#F6D58E" strokeWidth="1.2" opacity="0.85" />
          <circle cx={l.x} cy={l.y + 12} r="14" fill="#FDE68A" opacity="0.18" />
          <path d={`M${l.x - 6} ${l.y + 6} L${l.x} ${l.y} L${l.x + 6} ${l.y + 6} L${l.x + 4} ${l.y + 19} L${l.x} ${l.y + 23} L${l.x - 4} ${l.y + 19} Z`} fill="#F6D58E" />
        </g>
      ))}

      {/* Golden Crescent Moon Badge */}
      <path d="M254 58 A22 22 0 1 0 278 86 A17 17 0 1 1 254 58 Z" fill="#F6D58E" opacity="0.72" />

      {/* Open Manuscript & Calligraphy Pen Emblem */}
      <g transform="translate(154, 102)">
        <path d="M8 60 L68 74 L74 16 C52 6 28 8 10 18 Z" fill="#FFFDF5" stroke="#D97706" strokeWidth="1.1" />
        <path d="M140 60 L80 74 L74 16 C96 6 120 8 138 18 Z" fill="#FBF3DB" stroke="#D97706" strokeWidth="1.1" />
        <path d="M22 26 L62 23 M22 35 L62 32 M22 44 L62 41 M22 53 L62 50" stroke="#065F46" strokeWidth="1.3" opacity="0.5" />
        <path d="M86 23 L126 26 M86 32 L126 35 M86 41 L126 44 M86 50 L126 53" stroke="#065F46" strokeWidth="1.3" opacity="0.5" />
        <rect x="6" y="64" width="136" height="9" rx="4" fill="#B45309" opacity="0.85" />
      </g>
    </svg>
  );
}

export function ParentHeroArtwork() {
  return (
    <svg
      viewBox="0 0 360 190"
      className="w-full h-full max-w-[340px] select-none pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="par-glow" cx="62%" cy="48%" r="54%">
          <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.34" />
          <stop offset="60%" stopColor="#F6D58E" stopOpacity="0.12" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
      </defs>

      <rect width="360" height="190" fill="url(#par-glow)" />

      {/* Glowing Blue Masjid Skyline */}
      <g opacity="0.48" fill="#60A5FA">
        <rect x="92" y="68" width="9" height="106" />
        <path d="M90 68 L103 68 L96.5 48 Z" />
        <path d="M138 118 C138 72 192 58 192 58 C192 58 246 72 246 118 L246 174 L138 174 Z" />
        <rect x="274" y="60" width="9" height="114" />
        <path d="M272 60 L285 60 L278.5 40 Z" />
      </g>

      {/* Soft Light Beams */}
      <polygon points="215,15 155,155 280,155" fill="#FDE68A" opacity="0.12" />

      {/* Illuminated Quran & Star Crest */}
      <g transform="translate(158, 102)">
        <path d="M10 56 C38 46 60 52 78 66 L78 24 C60 10 38 4 12 16 Z" fill="#FFFFFF" stroke="#EAB308" strokeWidth="1.2" />
        <path d="M146 56 C118 46 96 52 78 66 L78 24 C96 10 118 4 144 16 Z" fill="#EFF6FF" stroke="#EAB308" strokeWidth="1.2" />
        <path d="M24 26 Q48 20 68 28 M24 36 Q48 30 68 38 M24 46 Q48 40 68 48" stroke="#1E40AF" strokeWidth="1.2" opacity="0.5" fill="none" />
        <path d="M132 26 Q108 20 88 28 M132 36 Q108 30 88 38 M132 46 Q108 40 88 48" stroke="#1E40AF" strokeWidth="1.2" opacity="0.5" fill="none" />
      </g>

      {/* Hanging Star & Lanterns */}
      <circle cx="190" cy="40" r="1.8" fill="#FDE68A" />
      <circle cx="242" cy="28" r="2.2" fill="#FDE68A" />
      <circle cx="305" cy="44" r="1.8" fill="#FDE68A" />
    </svg>
  );
}

export function AdminHeroArtwork() {
  return (
    <svg
      viewBox="0 0 360 190"
      className="w-full h-full max-w-[340px] select-none pointer-events-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="adm-sunset" cx="65%" cy="56%" r="55%">
          <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.48" />
          <stop offset="45%" stopColor="#F472B6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="transparent" />
        </radialGradient>
        <linearGradient id="adm-dome" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.88" />
          <stop offset="55%" stopColor="#C084FC" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#3B0764" stopOpacity="0.95" />
        </linearGradient>
      </defs>

      <rect width="360" height="190" fill="url(#adm-sunset)" />

      {/* Dusk Horizon Glow */}
      <circle cx="234" cy="116" r="64" fill="#FDE68A" opacity="0.25" />

      {/* Outer Minarets */}
      <rect x="88" y="64" width="11" height="126" fill="url(#adm-dome)" opacity="0.85" />
      <path d="M86 64 L101 64 L93.5 42 Z" fill="#F6D58E" opacity="0.85" />
      <rect x="314" y="58" width="11" height="132" fill="url(#adm-dome)" opacity="0.85" />
      <path d="M312 58 L327 58 L319.5 36 Z" fill="#F6D58E" opacity="0.85" />

      {/* Inner Minarets */}
      <rect x="134" y="84" width="9" height="106" fill="url(#adm-dome)" />
      <path d="M132 84 L145 84 L138.5 68 Z" fill="#F6D58E" />
      <rect x="272" y="84" width="9" height="106" fill="url(#adm-dome)" />
      <path d="M270 84 L283 84 L276.5 68 Z" fill="#F6D58E" />

      {/* Grand Central Masjid Dome & Base */}
      <line x1="208" y1="22" x2="208" y2="42" stroke="#F6D58E" strokeWidth="1.8" />
      <path d="M204 24 A5 5 0 1 0 212 24 A3.8 3.8 0 1 1 204 24 Z" fill="#F6D58E" />
      <path d="M158 112 C158 58 208 40 208 40 C208 40 258 58 258 112 Z" fill="url(#adm-dome)" />
      <rect x="120" y="112" width="176" height="78" fill="#2E064F" opacity="0.92" />

      {/* Glowing Golden Arches */}
      <path d="M192 190 L192 138 C192 122 224 122 224 138 L224 190 Z" fill="#F6D58E" opacity="0.42" />
      <path d="M148 190 L148 148 C148 138 168 138 168 148 L168 190 Z" fill="#F6D58E" opacity="0.28" />
      <path d="M248 190 L248 148 C248 138 268 138 268 148 L268 190 Z" fill="#F6D58E" opacity="0.28" />

      {/* Twinkling Dusk Stars */}
      <circle cx="152" cy="36" r="1.5" fill="#FDE68A" />
      <circle cx="288" cy="32" r="1.8" fill="#FDE68A" />
      <circle cx="332" cy="24" r="1.4" fill="#FDE68A" />
    </svg>
  );
}

export function CircularProgressRing({
  percentage,
  size = 96,
  strokeWidth = 9,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
}) {
  const safePct = Math.max(0, Math.min(100, Math.round(percentage || 0)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safePct / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id="dqa-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#16A34A" />
            <stop offset="100%" stopColor="#0D63D6" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#E2E8F0"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="url(#dqa-ring-grad)"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute font-bold font-mono tabular-nums text-lg text-[#0B2D6B]">
        {safePct}%
      </span>
    </div>
  );
}
