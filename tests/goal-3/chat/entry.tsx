import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import { usePair } from "paired-transport";
import { Chat, preview } from "../../../src/paired/Chat";
import { Calls } from "../../../src/paired/Calls";
import "../../../src/index.css";
function Test() {
  const pair = usePair();
  const [active, show] = useState(true);
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  Object.assign(window, { transport: pair });
  if (pair.status !== "paired") return <p>{pair.status}</p>;
  return (
    <div
      key={pair.pairId}
      style={{ height: "100dvh", display: "flex", flexDirection: "column" }}
    >
      <header className="dc-flex bg-card px-2">
        <button className="flex-1" onClick={() => show(!active)}>
          {active ? "Hide chat" : "Open chat"}
        </button>
        <Calls pair={pair} />
      </header>
      <div
        hidden={!active}
        style={
          active
            ? {
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                flex: 1,
              }
            : undefined
        }
      >
        <Chat pair={pair} active={active && visible} />
      </div>
      {!active && <output>{preview(pair.events)}</output>}
    </div>
  );
}
createRoot(document.getElementById("chat-test")!).render(<Test />);
