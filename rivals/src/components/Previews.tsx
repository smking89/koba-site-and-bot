import { Big } from "./Big";

/** The five store pictures, side by side so the background and the line run across them like one long picture. */
const SHOTS = [
  { file: "1-deck", alt: "Find teammates: swipe through player cards to team up" },
  { file: "2-match", alt: "It's a match: chat and play together" },
  { file: "3-squads", alt: "Join a squad, or start your own" },
  { file: "4-reward", alt: "Daily streaks: earn badges" },
  { file: "5-profile", alt: "One KOBA Score from Xbox and Steam" },
];

export function Previews({ id = "previews" }: { id?: string }) {
  return (
    <section id={id} className="rv-prev" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="rv-prev__title"><Big tone="white">SEE THE</Big>{" "}<Big>APP</Big></h2>
      <div className="rv-prev__strip" tabIndex={0} aria-label="KOBA Rivals app pictures, scroll sideways for more">
        {SHOTS.map((shot) => (
          <img key={shot.file} src={`/assets/app/previews/${shot.file}.webp`} alt={shot.alt} width={645} height={1398} loading="lazy" decoding="async" />
        ))}
      </div>
    </section>
  );
}
