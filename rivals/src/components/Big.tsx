/** Big lettering for big moments (MATCH. CHAT. PLAY., names, scores): the app's chunky gold outlined words. */
export function Big({ children, tone = "gold", className = "" }: { children: string; tone?: "gold" | "red" | "white"; className?: string }) {
  return (
    <span className={`rv-big${tone === "gold" ? "" : ` rv-big--${tone}`} ${className}`} data-text={children}>
      {children}
    </span>
  );
}
