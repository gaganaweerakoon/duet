import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export type Route =
  | "Chats"
  | "Calls"
  | "Us"
  | "Settings"
  | "Chat"
  | "Profile"
  | "Appearance"
  | "Permissions"
  | "Storage"
  | "Unpair"
  | "Music"
  | "Partner";

// No codes, names or pairing identifiers in history. Entries made before
// a reload or a change of partner cannot reopen a previous conversation.
export function useRoutes(root: Route = "Chats") {
  const [stack, set] = useState<Route[]>([root]);
  const [scope] = useState(() => crypto.randomUUID());
  const openers = useRef<
    { element: HTMLElement; key?: string; scroll: number }[]
  >([]);
  const previous = useRef(stack);
  const route = stack[stack.length - 1];
  useLayoutEffect(() => {
    history.replaceState({ scope, stack: [root] }, "", location.pathname);
    function back(event: PopStateEvent) {
      set(event.state?.scope === scope ? event.state.stack : [root]);
    }
    addEventListener("popstate", back);
    return () => removeEventListener("popstate", back);
  }, [scope, root]);
  const go = useCallback(
    (next: Route) => {
      if (next === route) return;
      if (next === root) {
        history.go(1 - stack.length);
        return;
      }
      const tab = ["Us", "Settings", "Calls"].includes(next);
      const trail = tab ? [root, next] : [...stack, next];
      const element = document.activeElement as HTMLElement;
      openers.current[trail.length - 1] = {
        element,
        key: element.dataset.return,
        scroll: element.closest(".d-body")?.scrollTop ?? 0,
      };
      if (tab && stack.length === 2)
        history.replaceState({ scope, stack: trail }, "");
      else history.pushState({ scope, stack: trail }, "");
      set(trail);
    },
    [scope, root, route, stack],
  );
  const back = useCallback(() => {
    if (stack.length > 1 && history.state?.scope === scope) history.back();
  }, [stack.length, scope]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !e.repeat &&
        !document.querySelector("[role=dialog],dialog[open]")
      )
        back();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [back]);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = stack;
    if (from === stack) return;
    const restore =
      from.length > stack.length ? openers.current[stack.length] : undefined;
    const frame = requestAnimationFrame(() => {
      if (document.querySelector("[role=dialog],dialog[open]")) return;
      let target: HTMLElement | null = null;
      if (
        restore?.element?.isConnected &&
        !restore.element.closest("[hidden],[inert]") &&
        restore.element !== document.body
      )
        target = restore.element;
      else if (restore?.key)
        target = document.querySelector<HTMLElement>(
          `[data-return="${CSS.escape(restore.key)}"]`,
        );
      if (target && restore) {
        const pane = target.closest(".d-body");
        if (pane) pane.scrollTop = restore.scroll;
      }
      (target ?? document.querySelector<HTMLElement>(".d-app h1"))?.focus({
        preventScroll: true,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [stack]);
  return {
    route,
    go,
    back,
    screen:
      route === "Music" || route === "Unpair" ? (stack.at(-2) ?? root) : route,
  };
}
