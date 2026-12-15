import { motion } from 'framer-motion';

export const EASE_OUT_EXPO = [0.22, 1, 0.36, 1];

export function PageTransition({ children, className = '' }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerContainer({ children, className = '', delay = 0 }) {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: 0.04,
            delayChildren: delay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className = '' }) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 8 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.24, ease: EASE_OUT_EXPO },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function TactileCard({ children, className = '', hoverLift = true, ...props }) {
  return (
    <motion.div
      whileHover={hoverLift ? { y: -2 } : undefined}
      transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
      className={`dp-card rounded-2xl border border-[var(--dp-border)] dark:border-[#1E2622] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] hover:border-[#3B8266]/50 transition-colors ${className}`}
      {...props}
    >
      {children}
    </motion.div>
  );
}

export function AnimatedCheckbox({
  checked = false,
  onClick,
  size = 'md',
  ariaLabel = 'Toggle task completion',
}) {
  const boxSize = size === 'sm' ? 'w-4 h-4 rounded-md' : 'w-5 h-5 rounded-lg';

  return (
    <motion.button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      whileTap={{ scale: 0.85 }}
      onClick={(e) => {
        if (onClick) onClick(e);
      }}
      className={`${boxSize} shrink-0 flex items-center justify-center border transition-colors cursor-pointer ${
        checked
          ? 'bg-[#3B8266] border-[#52A683] text-white shadow-[0_0_12px_rgba(82,166,131,0.28)]'
          : 'dp-card border-[var(--dp-border)] hover:border-[#52A683]/60'
      }`}
    >
      <svg
        viewBox="0 0 16 16"
        fill="none"
        className={size === 'sm' ? 'w-2.5 h-2.5' : 'w-3 h-3'}
      >
        <motion.path
          d="M3.5 8.5L6.5 11.5L12.5 4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{
            pathLength: checked ? 1 : 0,
            opacity: checked ? 1 : 0,
          }}
          transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
        />
      </svg>
    </motion.button>
  );
}

export function AnimatedProgressRing({
  completed = 0,
  required = 3,
  size = 112,
}) {
  const safeReq = required > 0 ? required : Math.max(1, completed || 1);
  const ratio =
    required === 0
      ? completed > 0
        ? 1
        : 0
      : Math.min(1, completed / safeReq);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - ratio);

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      {/* Subtle radial forest glow */}
      <div
        className="absolute inset-1 rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(82,166,131,0.18) 0%, rgba(59,130,102,0.04) 55%, transparent 72%)',
        }}
      />
      <svg className="w-full h-full -rotate-90" viewBox="0 0 104 104">
        <circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke="var(--dp-border)"
          strokeWidth="8"
        />
        <motion.circle
          cx="52"
          cy="52"
          r={radius}
          fill="none"
          stroke={ratio >= 1 ? '#52A683' : '#3B8266'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ type: 'spring', stiffness: 110, damping: 18 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold font-mono text-[var(--dp-text)]">
          {completed}/{required}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-[var(--dp-text-secondary)]">
          {required === 0 ? 'Bonus' : 'Today'}
        </span>
      </div>
    </div>
  );
}

export function AnimatedProgressBar({
  percent = 0,
  heightClass = 'h-2',
  className = '',
}) {
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));

  return (
    <div
      className={`${heightClass} rounded-full bg-[var(--dp-card-alt)] overflow-hidden ${className}`}
    >
      <motion.div
        className="h-full rounded-full bg-gradient-to-r from-[#3B8266] to-[#52A683]"
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </div>
  );
}
