import { useEffect, useState } from "react";
import { colorForScore } from "../lib/format";

interface Props {
  value: number | null; // null = información insuficiente
  size?: number;
}

/** Indicador semicircular con animación progresiva. */
export default function Gauge({ value, size = 260 }: Props) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value == null) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setShown(value);
    let raf = 0;
    const start = performance.now();
    const dur = 1100;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(value * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const r = 100;
  const c = Math.PI * r;
  const frac = value == null ? 0 : shown / 100;
  const color = value == null ? "#999" : colorForScore(shown);
  return (
    <div className="relative mx-auto" style={{ width: size, height: size * 0.62 }} role="img" aria-label={value == null ? "Información insuficiente" : `Índice de riesgo ${Math.round(value)}%`}>
      <svg viewBox="0 0 240 140" width={size} height={size * 0.58}>
        <path d="M20 120 A100 100 0 0 1 220 120" fill="none" stroke="#eee" strokeWidth="18" strokeLinecap="round" />
        {value != null && (
          <path
            d="M20 120 A100 100 0 0 1 220 120"
            fill="none"
            stroke={color}
            strokeWidth="18"
            strokeLinecap="round"
            strokeDasharray={`${c * frac} ${c}`}
          />
        )}
        {[0, 20, 40, 60, 80, 100].map((t) => {
          const a = Math.PI * (1 - t / 100);
          return <line key={t} x1={120 + 82 * Math.cos(a)} y1={120 - 82 * Math.sin(a)} x2={120 + 76 * Math.cos(a)} y2={120 - 76 * Math.sin(a)} stroke="#ccc" strokeWidth="2" />;
        })}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        {value == null ? (
          <div className="text-2xl font-bold text-mf-muted leading-tight">
            Sin
            <br />
            conclusión
          </div>
        ) : (
          <div className="text-5xl font-bold tabular-nums" style={{ color }} data-testid="risk-value">
            {Math.round(shown)}%
          </div>
        )}
      </div>
    </div>
  );
}
