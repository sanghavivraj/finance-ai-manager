import { useId, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Animated FinanceAI logo.
 * A dot grows into a coin, the coin morphs into the rounded app icon, the rupee
 * sign draws itself stroke by stroke, AI sparkles pop in and a ripple spreads.
 * Plays on mount and replays every time it is clicked.
 */
const T = 3.2; // total seconds

// [start, end] in seconds for each rupee stroke
const STROKES = [
  { d: 'M128 128 H272', s: 1.6, e: 2.0 },
  { d: 'M128 172 H272', s: 1.8, e: 2.2 },
  { d: 'M170 128 C250 128 250 216 170 216 H150', s: 1.92, e: 2.5 },
  { d: 'M150 216 L240 302', s: 2.4, e: 2.9 },
];

export default function AnimatedLogo({ size = 64, className = '', replay = true, glow = true, onClick }) {
  const [run, setRun] = useState(0);
  const reduce = useReducedMotion();
  const gid = 'fai-g-' + useId().replace(/:/g, '');
  const skip = reduce ? false : undefined; // reduced motion: render the finished logo

  const svg = (
    <motion.svg
      key={run}
      width={size}
      height={size}
      viewBox="0 0 400 400"
      style={{ overflow: 'visible', filter: glow ? 'drop-shadow(0 8px 14px rgba(91,33,182,0.35))' : undefined }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#14B8A6" />
        </linearGradient>
      </defs>

      {/* ripple rings */}
      {[1.5, 1.85].map((delay) => (
        <motion.circle
          key={delay}
          cx="200" cy="200" fill="none" stroke="#53E3CF" strokeWidth="6"
          initial={skip ?? { r: 160, opacity: 0 }}
          animate={reduce ? { r: 160, opacity: 0 } : { r: [160, 250], opacity: [0.7, 0] }}
          transition={{ delay, duration: 1.3, ease: 'easeOut' }}
        />
      ))}

      {/* dot -> coin -> rounded icon */}
      <motion.rect
        fill={`url(#${gid})`}
        initial={skip ?? { attrX: 200, attrY: 200, width: 0, height: 0, rx: 175 }}
        animate={{ attrX: [200, 25, 40, 40], attrY: [200, 25, 40, 40], width: [0, 350, 320, 320], height: [0, 350, 320, 320], rx: [175, 175, 160, 62, 84, 84] }}
        transition={{
          attrX: { duration: T, times: [0, 0.2, 0.27, 1], ease: 'easeOut' },
          attrY: { duration: T, times: [0, 0.2, 0.27, 1], ease: 'easeOut' },
          width: { duration: T, times: [0, 0.2, 0.27, 1], ease: 'easeOut' },
          height: { duration: T, times: [0, 0.2, 0.27, 1], ease: 'easeOut' },
          rx: { duration: T, times: [0, 0.2, 0.27, 0.42, 0.5, 1], ease: 'easeOut' },
        }}
      />

      {/* rupee sign draws itself */}
      <g transform="translate(0 -14)" fill="none" stroke="#fff" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round">
        {STROKES.map((p) => (
          <motion.path
            key={p.d}
            d={p.d}
            initial={skip ?? { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{
              pathLength: { delay: p.s, duration: p.e - p.s, ease: 'easeInOut' },
              opacity: { delay: p.s, duration: 0.01 },
            }}
          />
        ))}
      </g>

      {/* AI sparkles */}
      <motion.path
        d="M300 62 L308 84 L330 92 L308 100 L300 122 L292 100 L270 92 L292 84 Z"
        fill="#fff"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        initial={skip ?? { scale: 0, rotate: -90, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ delay: 2.5, type: 'spring', stiffness: 220, damping: 12 }}
      />
      <motion.path
        d="M338 120 L342 131 L353 135 L342 139 L338 150 L334 139 L323 135 L334 131 Z"
        fill="#fff"
        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
        initial={skip ?? { scale: 0, rotate: 90, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ delay: 2.7, type: 'spring', stiffness: 220, damping: 12 }}
      />
    </motion.svg>
  );

  if (!replay) return <div className={className}>{svg}</div>;

  return (
    <motion.button
      type="button"
      onClick={() => (onClick ? onClick() : setRun((r) => r + 1))}
      whileHover={{ scale: 1.06 }}
      whileTap={{ scale: 0.92 }}
      className={`block cursor-pointer bg-transparent border-0 p-0 ${className}`}
      aria-label="FinanceAI logo. Click to play the intro animation"
      title="Click to play the intro"
    >
      {svg}
    </motion.button>
  );
}
