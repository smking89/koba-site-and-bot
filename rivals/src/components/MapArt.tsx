import { seeded } from "@/lib/brackets";

// A generated top-down island for a server card, used until the owner uploads their own map picture.
// Same seed, same island, every time.

export function MapArt({ seed, className = "" }: { seed: number; className?: string }) {
  const random = seeded(seed);
  const points: string[] = [];
  const steps = 28;
  for (let index = 0; index < steps; index += 1) {
    const angle = (index / steps) * Math.PI * 2;
    const radius = 19 + random() * 7 + Math.sin(angle * 3 + seed) * 2.5;
    points.push(`${(50 + Math.cos(angle) * radius * 1.25).toFixed(1)},${(50 + Math.sin(angle) * radius).toFixed(1)}`);
  }
  const monuments = Array.from({ length: 7 }, () => ({ x: 30 + random() * 40, y: 38 + random() * 24, r: 1.1 + random() * 1.1 }));
  const road = monuments.slice(0, 5).map((m, index) => `${index ? "L" : "M"}${m.x.toFixed(1)},${m.y.toFixed(1)}`).join(" ");
  const id = `map-${seed}`;
  return (
    <svg viewBox="-10 20 120 60" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <defs>
        <radialGradient id={`${id}-sea`} cx="50%" cy="45%" r="70%">
          <stop offset="0%" stopColor="#1a1416" />
          <stop offset="100%" stopColor="#070506" />
        </radialGradient>
        <linearGradient id={`${id}-land`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#3a1e1a" />
          <stop offset="55%" stopColor="#2a1513" />
          <stop offset="100%" stopColor="#1c0f0e" />
        </linearGradient>
        <pattern id={`${id}-grid`} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M10 0H0V10" fill="none" stroke="rgba(255,59,47,0.16)" strokeWidth="0.3" />
        </pattern>
      </defs>
      <rect x="-10" y="0" width="120" height="100" fill={`url(#${id}-sea)`} />
      <polygon points={points.join(" ")} fill="#4a1410" opacity="0.55" transform="translate(0 1.4)" />
      <polygon points={points.join(" ")} fill={`url(#${id}-land)`} stroke="rgba(255,90,70,0.55)" strokeWidth="0.5" />
      <path d={road} fill="none" stroke="rgba(255,210,200,0.32)" strokeWidth="0.6" strokeDasharray="1.6 1" />
      {monuments.map((m, index) => (
        <g key={index}>
          <circle cx={m.x} cy={m.y} r={m.r + 1.4} fill="rgba(255,42,26,0.18)" />
          <circle cx={m.x} cy={m.y} r={m.r * 0.55} fill={index === 0 ? "#ff3b2f" : "#ffd7d2"} opacity={index === 0 ? 1 : 0.7} />
        </g>
      ))}
    </svg>
  );
}
