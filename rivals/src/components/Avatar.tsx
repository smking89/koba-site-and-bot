// A player's photo in a circle. Without a photo: a plain silhouette, never a made-up face.

export function Avatar({ name, src, size = 64 }: { name: string; src?: string; size?: number }) {
  return src ? (
    <img className="rv-avatar-img" src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />
  ) : (
    <span className="rv-avatar-none" style={{ width: size, height: size }} role="img" aria-label={`${name} has no photo`}>
      <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56} aria-hidden>
        <path fill="currentColor" d="M12 3.5a4.2 4.2 0 1 1 0 8.4 4.2 4.2 0 0 1 0-8.4Zm0 10.2c4.6 0 8 2.6 8 6v.8H4v-.8c0-3.4 3.4-6 8-6Z" />
      </svg>
    </span>
  );
}
