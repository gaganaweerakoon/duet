import { createRoot } from "react-dom/client";
import { Shell } from "./paired/Shell";
import type { Session } from "./paired/ui/contract";

import "./index.css";
import "./paired/ui/shell.css";

// Each workspace builds independently. Only the real feature modules in the
// checkout can be mounted here. The legacy UI has its own test-only entry.
document
  .querySelector('meta[name="description"]')
  ?.setAttribute(
    "content",
    "A shared space for two people to chat, take notes and listen together.",
  );
const transport = import.meta.glob<{ usePair?: () => Session }>(
  "./paired/pair.ts",
  { eager: true },
);
const usePair = transport["./paired/pair.ts"]?.usePair;
function Connected({ usePair }: { usePair: () => Session }) {
  const pair = usePair();
  return <Shell pair={pair} />;
}
createRoot(document.getElementById("root")!).render(
  usePair ? <Connected usePair={usePair} /> : <Shell />,
);
