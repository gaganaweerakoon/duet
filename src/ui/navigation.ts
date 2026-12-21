import { useEffect, useLayoutEffect, useRef } from "react";

// Routes replace the current overlay, so an opener in a parent page may be
// remounted by the time Back is pressed. Keep a stable label as a fallback.
type Opener = { element: HTMLElement; scrollTop?: number };

export function useOverlayFocus(route: string) {
  const openers = useRef(new Map<number, Opener>());
  const previous = useRef("chat");

  useEffect(() => {
    function remember(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== "Enter") return;
      if (!(event.target instanceof Element)) return;
      const element = event.target.closest<HTMLElement>(
        "button, a, [tabindex='0']",
      );
      if (!element) return;
      openers.current.set(history.state?.level ?? 0, {
        element,
        scrollTop: element.closest(".scroll-pane, .drawer")?.scrollTop,
      });
    }
    document.addEventListener("keydown", remember, true);
    document.addEventListener("pointerdown", remember, true);
    document.addEventListener("click", remember, true);
    return () => {
      document.removeEventListener("keydown", remember, true);
      document.removeEventListener("pointerdown", remember, true);
      document.removeEventListener("click", remember, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (previous.current === route) return;
    previous.current = route;
    // home() clears the view stack synchronously, before history.go resolves.
    const depth = route === "chat" ? 0 : (history.state?.level ?? 0);
    const opener = openers.current.get(depth);
    for (const key of openers.current.keys())
      if (key >= depth) openers.current.delete(key);

    const frame = requestAnimationFrame(() => {
      // A search result or an edit can already have focused the destination.
      // Restoring Menu here would send the next Enter to the wrong control.
      if (route === "chat" && document.activeElement?.closest(".chat")) return;
      const surface = document.querySelector<HTMLElement>(
        '[role="dialog"], .app > .page',
      );
      const original = opener?.element;
      if (original?.isConnected && !original.closest("[inert]")) {
        original.focus({ preventScroll: true });
        return;
      }
      if (!surface) return;
      if (original) {
        const key = (e: HTMLElement) =>
          e.dataset.focus ?? e.getAttribute("aria-label") ?? e.textContent;
        const target = Array.from(
          surface.querySelectorAll<HTMLElement>("button, a"),
        ).find((el) => key(el) && key(el) === key(original));
        if (target) {
          const pane = target.closest(".scroll-pane, .drawer");
          if (pane && opener.scrollTop !== undefined)
            pane.scrollTop = opener.scrollTop;
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: "nearest" });
          return;
        }
      }
      if (!surface.contains(document.activeElement))
        surface
          .querySelector<HTMLElement>(
            "h1[tabindex], [data-slot=sheet-title], button",
          )
          ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [route]);
}

export function useViewport() {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const measure = () => {
      if (viewport && viewport.scale !== 1) return;
      const style = document.documentElement.style;
      style.setProperty(
        "--app-height",
        Math.round(viewport?.height ?? innerHeight) + "px",
      );
      style.setProperty(
        "--app-offset",
        Math.round(viewport?.offsetTop ?? 0) + "px",
      );
    };
    viewport?.addEventListener("resize", measure);
    viewport?.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      viewport?.removeEventListener("resize", measure);
      viewport?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
}

// Chromium can suppress the next tap as a fling stop after a horizontal
// swipe. Leave vertical scroll, zoom, sliders and reply handling to their
// owners, and suppress only the browser's horizontal pan on a bubble.
export function useBubblePan() {
  useEffect(() => {
    const timeline = document.querySelector<HTMLElement>(".timeline");
    if (!timeline) return;
    let start: Touch | undefined;
    function down(event: TouchEvent) {
      const target = event.target;
      start =
        event.touches.length === 1 &&
        target instanceof Element &&
        target.closest(".bubble") &&
        !target.closest("input")
          ? event.touches[0]
          : undefined;
    }
    function move(event: TouchEvent) {
      if (!start || !event.cancelable || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const dx = Math.abs(touch.clientX - start.clientX);
      const dy = Math.abs(touch.clientY - start.clientY);
      if (dx > dy && dx > 8) event.preventDefault();
    }
    timeline.addEventListener("touchstart", down, { passive: true });
    timeline.addEventListener("touchmove", move, { passive: false });
    return () => {
      timeline.removeEventListener("touchstart", down);
      timeline.removeEventListener("touchmove", move);
    };
  }, []);
}
