import { useEffect, useRef, useState } from 'react';
import { formatINR } from '../../utils/currency.js';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// A number that rolls up (or down) to its new value instead of jumping.
export default function CountUp({ value, format = formatINR, duration = 800, className }) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  const from = useRef(reduced() ? value : 0);
  useEffect(() => {
    const to = Number(value) || 0;
    if (reduced()) { setShown(to); from.current = to; return undefined; }
    const start = performance.now(), a = from.current;
    let raf;
    const tick = (now) => {
      const k = Math.min(1, (now - start) / duration), e = 1 - Math.pow(1 - k, 3);
      const v = a + (to - a) * e;
      from.current = v; setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <span className={className}>{format(shown)}</span>;
}
