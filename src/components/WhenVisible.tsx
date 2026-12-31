import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Mounts its children once they're about to scroll into view, so a long page doesn't send
 * every card's requests at once (enough of them trips Cloudflare's rate limit).
 */
export function WhenVisible({ children, minHeight = 160 }: { children: ReactNode; minHeight?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (shown || !el) return;
    const io = new IntersectionObserver(
      (entries) => entries.some((e) => e.isIntersecting) && setShown(true),
      { rootMargin: "150px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown]);
  // Hold the space while the card loads: a short spinner would let the next card slide into
  // view, and they'd all load in a chain anyway.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setSettled(true), 4000);
    return () => clearTimeout(t);
  }, [shown]);

  return (
    <div ref={ref} style={settled ? undefined : { minHeight }}>
      {shown && children}
    </div>
  );
}
