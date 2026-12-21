import { useDuet } from "../model";

// A minimized call sits between chat and media routes. Unwind only those
// routes when sending so the existing call instance and its timer survive.
export const callLevels = new WeakMap<object, number>();
export function useReturnToChat() {
  const { call, home } = useDuet();
  return () => {
    const level = call && callLevels.get(call);
    const current = history.state?.level;
    if (level && current > level) history.go(level - current);
    else home();
  };
}
