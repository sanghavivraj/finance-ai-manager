import { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import AnimatedLogo from './AnimatedLogo.jsx';
import '../styles/money-splash.css';

/**
 * "Coin Drop" splash (original FinanceAI intro).
 *
 * Coloured rupee coins fall into a glass jar shaped like the app icon. Every coin raises the liquid.
 * When the jar is full it squashes and stretches, bursts into mini coins, the liquid becomes the
 * violet-to-teal icon and the rupee sign stamps in. Then the letters of "FinanceAI" drop in like coins
 * and bounce, and the tagline slides up word by word.
 *
 * Built with SVG and framer-motion springs: no canvas, no typing, no lines.
 */

const TOTAL_MS = 6200; // when the splash starts to leave
const FADE_MS = 500;
const COINS = [
  { x: 120, color: '#F5B544', t: 0.7 },
  { x: 275, color: '#14B8A6', t: 0.98 },
  { x: 200, color: '#8B5CF6', t: 1.26 },
  { x: 150, color: '#F5B544', t: 1.54 },
  { x: 255, color: '#14B8A6', t: 1.82 },
  { x: 200, color: '#F5B544', t: 2.1 },
];
const FALL = 0.75; // seconds a coin takes to fall
const LANDS = COINS.map((c) => c.t + FALL * 0.8);
const FULL_AT = LANDS[LANDS.length - 1] + 0.3; // jar is full: squash, burst, stamp
const LEVELS = COINS.map((_, i) => 380 - 60 * (i + 1)); // liquid surface y after each coin
const LIQUID_D = FULL_AT;

// liquid surface height over time: waits for each coin, then rises 60 units in 0.25s
const liquidY = [380];
const liquidT = [0];
LANDS.forEach((land, i) => {
  liquidY.push(i === 0 ? 380 : LEVELS[i - 1]);
  liquidT.push(land / LIQUID_D);
  liquidY.push(LEVELS[i]);
  liquidT.push(Math.min(1, (land + 0.25) / LIQUID_D));
});

const WAVE = 'M-200 0 q50 -22 100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 t100 0 V600 H-200 Z';
const BURST = Array.from({ length: 10 }, (_, i) => ({
  a: (i / 10) * Math.PI * 2,
  color: ['#F5B544', '#14B8A6', '#8B5CF6'][i % 3],
}));

const WORD_AT = FULL_AT + 0.45; // wordmark starts dropping

function Coin({ x, color, t, index }) {
  const surfaceBefore = index === 0 ? 380 : LEVELS[index - 1]; // liquid surface when this coin arrives
  const rest = Math.min(surfaceBefore, 330) - 10;
  return (
    <motion.g
      initial={{ y: -330, rotate: -40, opacity: 1, scale: 1 }}
      animate={{ y: [-330, rest, rest + 46], rotate: [-40, 12, 12], opacity: [1, 1, 0], scale: [1, 1, 0.5] }}
      transition={{ delay: t, duration: FALL, times: [0, 0.8, 1], ease: ['easeIn', 'easeOut'] }}
      style={{ originX: 0.5, originY: 0.5 }}
    >
      <circle cx={x} cy={0} r={30} fill={color} stroke="#fff" strokeWidth="5" />
      <circle cx={x} cy={0} r={21} fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="3" />
      <text x={x} y={1} textAnchor="middle" dominantBaseline="central" fontSize="28" fontWeight="800" fill="#fff">₹</text>
    </motion.g>
  );
}

export default function MoneySplash({
  title = 'Your money, in motion.',
  subtitle = 'Capture. Understand. Advise.',
  confettiOnFull = false,
  onDone,
}) {
  const reduced = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    []
  );
  const rootRef = useRef(null);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const finish = (fade = FADE_MS) => {
    if (doneRef.current) return;
    doneRef.current = true;
    rootRef.current?.classList.add('is-leaving');
    setTimeout(() => onDoneRef.current?.(), fade);
  };

  useEffect(() => {
    const id = requestAnimationFrame(() => rootRef.current?.classList.add('is-in'));
    const stay = setTimeout(() => finish(), reduced ? 1800 : TOTAL_MS);
    const skip = () => finish(200);
    window.addEventListener('keydown', skip);
    return () => { cancelAnimationFrame(id); clearTimeout(stay); window.removeEventListener('keydown', skip); };
  }, [reduced]);

  useEffect(() => {
    if (!confettiOnFull || reduced) return undefined;
    const id = setTimeout(() => {
      const colors = ['#8b5cf6', '#14b8a6', '#f5b544'];
      confetti({ particleCount: 110, spread: 85, origin: { y: 0.5 }, colors });
      confetti({ particleCount: 50, angle: 60, spread: 55, origin: { x: 0, y: 0.7 }, colors });
      confetti({ particleCount: 50, angle: 120, spread: 55, origin: { x: 1, y: 0.7 }, colors });
    }, (FULL_AT + 0.35) * 1000);
    return () => clearTimeout(id);
  }, [confettiOnFull, reduced]);

  const letters = 'FinanceAI'.split('');
  const words = title.split(' ');

  return (
    <div ref={rootRef} className="cd" onPointerDown={() => finish(200)} role="img" aria-label={`FinanceAI. ${title} ${subtitle}`}>
      <div className="cd-stage" aria-hidden="true">
        {reduced ? (
          <AnimatedLogo size={260} replay={false} glow />
        ) : (
          <svg viewBox="0 0 400 400" width="300" height="300" style={{ overflow: 'visible' }}>
            <defs>
              <linearGradient id="cdg" gradientUnits="userSpaceOnUse" x1="40" y1="40" x2="360" y2="360">
                <stop offset="0" stopColor="#8B5CF6" />
                <stop offset="1" stopColor="#14B8A6" />
              </linearGradient>
              <clipPath id="cdjar"><rect x="40" y="40" width="320" height="320" rx="84" /></clipPath>
            </defs>

            {/* the whole jar squashes and stretches when it is full */}
            <motion.g
              animate={{ scaleX: [1, 1.1, 0.95, 1.03, 1], scaleY: [1, 0.86, 1.07, 0.98, 1] }}
              transition={{ delay: FULL_AT, duration: 0.75, ease: 'easeOut' }}
              style={{ originX: 0.5, originY: 0.9 }}
            >
              <motion.rect x="40" y="40" width="320" height="320" rx="84" fill="#fff" fillOpacity="0.7"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4 }} />

              {/* liquid, clipped to the jar */}
              <g clipPath="url(#cdjar)">
                <motion.g initial={{ y: 380 }} animate={{ y: liquidY }} transition={{ duration: LIQUID_D, times: liquidT, ease: 'easeOut' }}>
                  <motion.path d={WAVE} fill="#8B5CF6" fillOpacity="0.45" initial={{ x: -100 }} animate={{ x: 0 }} transition={{ duration: 1.4, repeat: Infinity, ease: 'linear' }} />
                  <motion.path d={WAVE} fill="url(#cdg)" initial={{ x: 0, y: 10 }} animate={{ x: -100 }} transition={{ duration: 1.1, repeat: Infinity, ease: 'linear' }} />
                </motion.g>
                {/* splash ripple where each coin lands */}
                {COINS.map((c, i) => (
                  <motion.ellipse key={i} cx={c.x} cy={i === 0 ? 350 : LEVELS[i - 1]} ry="6" fill="none" stroke="#fff" strokeWidth="4"
                    initial={{ rx: 0, opacity: 0 }} animate={{ rx: [0, 46], opacity: [0.9, 0] }}
                    transition={{ delay: LANDS[i], duration: 0.5, ease: 'easeOut' }} />
                ))}
              </g>

              <motion.rect x="40" y="40" width="320" height="320" rx="84" fill="none" stroke="#8B5CF6" strokeWidth="6" strokeLinecap="round"
                initial={{ pathLength: 0 }} animate={{ pathLength: 1, opacity: [1, 1, 0] }}
                transition={{ pathLength: { duration: 0.8, ease: 'easeInOut' }, opacity: { duration: FULL_AT + 0.4, times: [0, 0.88, 1] } }} />

              {/* the rupee sign stamps in */}
              <motion.g initial={{ scale: 0, rotate: -25, opacity: 0 }} animate={{ scale: [0, 1.28, 1], rotate: [-25, 6, 0], opacity: 1 }}
                transition={{ delay: FULL_AT + 0.1, duration: 0.6, times: [0, 0.6, 1], opacity: { duration: 0.05, delay: FULL_AT + 0.1 } }}
                style={{ originX: 0.5, originY: 0.5 }}>
                <g transform="translate(0 -14)" fill="none" stroke="#fff" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M128 128 H272" /><path d="M128 172 H272" />
                  <path d="M170 128 C250 128 250 216 170 216 H150" /><path d="M150 216 L240 302" />
                </g>
              </motion.g>
            </motion.g>

            {/* coins fall in */}
            {COINS.map((c, i) => <Coin key={i} {...c} index={i} />)}

            {/* burst of mini coins when the jar is full */}
            {BURST.map((b, i) => (
              <motion.circle key={i} r="9" fill={b.color} stroke="#fff" strokeWidth="3"
                initial={{ cx: 200, cy: 200, opacity: 0, scale: 0 }}
                animate={{ cx: 200 + Math.cos(b.a) * 210, cy: 200 + Math.sin(b.a) * 210, opacity: [0, 1, 0], scale: [0, 1.3, 0.6] }}
                transition={{ delay: FULL_AT, duration: 0.9, ease: 'easeOut' }} />
            ))}
          </svg>
        )}

        {/* wordmark: letters drop in like coins and bounce */}
        <div className="cd-word">
          {letters.map((ch, i) => (
            <motion.span key={i} className={i >= 7 ? 'cd-ai' : ''}
              initial={reduced ? false : { y: -420, opacity: 0, scaleY: 1.35 }}
              animate={{ y: 0, opacity: 1, scaleY: 1 }}
              transition={{ delay: WORD_AT + i * 0.07, type: 'spring', stiffness: 420, damping: 11, opacity: { duration: 0.1, delay: WORD_AT + i * 0.07 } }}>
              {ch}
            </motion.span>
          ))}
        </div>

        {/* tagline slides up word by word */}
        <div className="cd-title">
          {words.map((w, i) => (
            <span key={i} className="cd-mask">
              <motion.span initial={reduced ? false : { y: '115%' }} animate={{ y: 0 }}
                transition={{ delay: WORD_AT + 0.75 + i * 0.12, type: 'spring', stiffness: 260, damping: 20 }}>
                {w}&nbsp;
              </motion.span>
            </span>
          ))}
        </div>
        <motion.p className="cd-sub" initial={reduced ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: WORD_AT + 1.4, duration: 0.5 }}>
          {subtitle}
        </motion.p>
      </div>
      <div className="cd-hint" aria-hidden="true">Click, tap or press any key to skip</div>
    </div>
  );
}
