/**
 * Big lettering for big moments (MATCH. CHAT. PLAY., names, scores): the app's chunky gold outlined words.
 * `fill` swaps the gradient for one colour (a name colour won on the rewards wheel).
 */
export function Big({ children, tone = "gold", className = "", fill }: { children: string; tone?: "gold" | "red" | "white"; className?: string; fill?: string }) {
  return (
    <span className={`rv-big${tone === "gold" ? "" : ` rv-big--${tone}`} ${className}`} data-text={children} style={fill ? ({ "--fill": `linear-gradient(${fill}, ${fill})` } as React.CSSProperties) : undefined}>
      {children}
    </span>
  );
}
