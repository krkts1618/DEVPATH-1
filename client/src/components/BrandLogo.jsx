import { useId } from 'react';

export function DevPathMark({ size = 36, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const bgId = `dp-bg-${uid}`;
  const slashId = `dp-slash-${uid}`;

  return (
    <div
      className={`shrink-0 rounded-xl group-hover:shadow-[0_0_16px_rgba(82,166,131,0.3)] transition-all ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={bgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#19241E" />
            <stop offset="100%" stopColor="#0E1210" />
          </linearGradient>
          <linearGradient id={slashId} x1="25" y1="45" x2="39" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#3B8266" />
            <stop offset="100%" stopColor="#6EE7B7" />
          </linearGradient>
        </defs>

        <rect
          x="2"
          y="2"
          width="60"
          height="60"
          rx="16"
          fill={`url(#${bgId})`}
          stroke="#2A3B32"
          strokeWidth="1.5"
        />

        <path
          d="M22.5 23.5L13.5 32.5L22.5 41.5"
          stroke="#52A683"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M41.5 23.5L50.5 32.5L41.5 41.5"
          stroke="#52A683"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <path
          d="M25.5 44.5L38.5 19.5"
          stroke={`url(#${slashId})`}
          strokeWidth="3.6"
          strokeLinecap="round"
        />

        <circle cx="38.5" cy="19.5" r="6" fill="#6EE7B7" fillOpacity="0.22" />
        <circle cx="38.5" cy="19.5" r="3.2" fill="#6EE7B7" />
        <circle cx="38.5" cy="19.5" r="1.2" fill="#ECEFE9" />
      </svg>
    </div>
  );
}

export default function BrandLogo({ showSubtitle = true, size = 36 }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <DevPathMark size={size} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold tracking-tight text-sm text-[var(--dp-text)]">
            DevPath
          </span>
        </div>
        {showSubtitle && (
          <p className="text-[11px] text-[#94A39B] truncate">
            5-Day IST Studio
          </p>
        )}
      </div>
    </div>
  );
}
