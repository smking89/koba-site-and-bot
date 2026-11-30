import { hashString, seeded } from "@/lib/brackets";

// An 8×8 mirrored pixel avatar generated from the player's name, in KOBA reds and whites.
// Stands in until players upload their own picture.

const PALETTES = [
  ["#ff2a1a", "#7a0600", "#ffd7d2"],
  ["#ffffff", "#ff3b2f", "#3a0a08"],
  ["#ff6b5e", "#1d1d22", "#ffb3aa"],
  ["#e50701", "#f2f2f2", "#550300"],
];

export function PixelAvatar({ name, size = 64, className = "" }: { name: string; size?: number; className?: string }) {
  const hash = hashString(name);
  const random = seeded(hash);
  const [main, dark, light] = PALETTES[hash % PALETTES.length];
  const cells: { x: number; y: number; fill: string }[] = [];
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 4; x += 1) {
      const roll = random();
      if (roll < 0.42) continue;
      const fill = roll > 0.9 ? light : roll > 0.66 ? dark : main;
      cells.push({ x, y, fill }, { x: 7 - x, y, fill });
    }
  }
  return (
    <svg viewBox="-1 -1 10 10" width={size} height={size} className={className} shapeRendering="crispEdges" aria-hidden>
      <rect x="-1" y="-1" width="10" height="10" fill="#120607" />
      {cells.map((cell) => (
        <rect key={`${cell.x}-${cell.y}`} x={cell.x} y={cell.y} width="1" height="1" fill={cell.fill} />
      ))}
    </svg>
  );
}
