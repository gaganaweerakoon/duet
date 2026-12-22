import { useEffect, useState, useSyncExternalStore } from "react";
import { Controller } from "./transport/controller";
import type { Pair } from "./transport/types";

export * from "./transport/types";
export function usePair(): Pair {
  const [controller] = useState(() => new Controller());
  useEffect(controller.start, [controller]);
  return useSyncExternalStore(controller.subscribe, controller.snapshot);
}
