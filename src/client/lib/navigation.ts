import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";

/**
 * New pages open at the top; going back returns to where you were. Pages load
 * their data after mounting, so wait until the page is tall enough again.
 */
export function useScrollRestoration() {
  const { key, pathname } = useLocation();
  const type = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const current = useRef(key);

  useEffect(() => {
    window.history.scrollRestoration = "manual";
    const save = () => positions.current.set(current.current, window.scrollY);
    window.addEventListener("scroll", save, { passive: true });
    return () => window.removeEventListener("scroll", save);
  }, []);

  // Track every history entry, including ones that only change the query.
  useLayoutEffect(() => {
    current.current = key;
  }, [key]);

  useLayoutEffect(() => {
    const target = type === "POP" ? (positions.current.get(key) ?? 0) : 0;
    window.scrollTo(0, target);
    if (!target) return;
    let timer = 0;
    const started = performance.now();
    const retry = () => {
      window.scrollTo(0, target);
      const there = Math.abs(window.scrollY - target) < 2;
      if (!there && performance.now() - started < 3000)
        timer = window.setTimeout(retry, 50);
    };
    // Stop as soon as the user scrolls for themselves.
    const stop = () => clearTimeout(timer);
    window.addEventListener("touchstart", stop, { once: true });
    window.addEventListener("wheel", stop, { once: true });
    timer = window.setTimeout(retry, 50);
    return () => {
      stop();
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("wheel", stop);
    };
  }, [pathname]);
}

/** Go back, or to `fallback` when the page was opened directly. */
export function useBack(fallback = "/") {
  const nav = useNavigate();
  return () => {
    if (window.history.state?.idx > 0) nav(-1);
    else nav(fallback, { replace: true });
  };
}
