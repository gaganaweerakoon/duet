import { Heart, MessageCircle, Phone, Settings } from "lucide-react";
import { useDuet } from "../model";

const tabs = [
  ["inbox", "Chats", MessageCircle],
  ["calls", "Calls", Phone],
  ["us", "Us", Heart],
  ["settings", "Settings", Settings],
] as const;

export function NavigationBar() {
  const { view, go, back, root } = useDuet();
  if (view.name !== root || !tabs.some(([id]) => id === root)) return null;
  return (
    <nav aria-label="Main" className="duet-nav">
      {tabs.map(([id, title, Icon]) => (
        <button
          type="button"
          key={id}
          aria-current={root === id ? "page" : undefined}
          onClick={() => {
            if (root === id) return;
            if (id === "inbox") back();
            else go(id, undefined, root !== "inbox");
          }}
        >
          <span>
            <Icon size={21} />
          </span>
          {title}
        </button>
      ))}
    </nav>
  );
}
