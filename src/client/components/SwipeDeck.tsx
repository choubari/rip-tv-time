import {
  Children,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSearchParams } from "react-router-dom";

// Distance between two cards: their width plus the gap.
const step = (el: HTMLElement) =>
  el.clientWidth + (parseFloat(getComputedStyle(el).columnGap) || 0);

/**
 * One card per screen, swiped left and right. The current card is kept in the
 * URL (?card=3) so coming back from a title lands on the same one.
 */
export function SwipeDeck({ children }: { children: ReactNode }) {
  const count = Children.toArray(children).length;
  const [sp, setSp] = useSearchParams();
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(() =>
    Math.min(count - 1, Math.max(0, Number(sp.get("card")) || 0)),
  );

  const current = useRef(index);
  current.current = index;

  useLayoutEffect(() => {
    const el = track.current!;
    el.scrollLeft = index * step(el);
    // Keep the card in place when the window is resized or rotated.
    const realign = () => {
      el.scrollLeft = current.current * step(el);
    };
    window.addEventListener("resize", realign);
    return () => window.removeEventListener("resize", realign);
  }, []);

  useEffect(() => {
    if (Number(sp.get("card") ?? 0) !== index)
      setSp({ card: String(index) }, { replace: true });
  }, [index]);

  const go = (to: number) => {
    const el = track.current!;
    const next = Math.min(count - 1, Math.max(0, to));
    el.scrollTo({ left: next * step(el), behavior: "smooth" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, count]);

  return (
    <>
      <div className="deck-progress" aria-hidden>
        {Array.from({ length: count }, (_, i) => (
          <i key={i} className={i <= index ? "on" : ""} />
        ))}
      </div>
      <div
        className="deck"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / step(el)));
        }}
      >
        {children}
      </div>
      <div className="deck-nav">
        <button
          className="chip"
          disabled={index === 0}
          onClick={() => go(index - 1)}
          aria-label="Previous card"
        >
          ‹
        </button>
        <span>
          {index + 1} / {count}
        </span>
        <button
          className="chip"
          disabled={index === count - 1}
          onClick={() => go(index + 1)}
          aria-label="Next card"
        >
          ›
        </button>
      </div>
    </>
  );
}
