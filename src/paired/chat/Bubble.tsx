import { useEffect } from "react";
import { Reply, Ellipsis } from "lucide-react";
import { usePress } from "../../messaging/usePress";
import { status, summary, type Row } from "./model";
import { LinkText } from "./ui";
export function Bubble({
  row: r,
  quote,
  reply,
  menu,
  jump,
  retry,
  children,
}: {
  row: Row;
  quote?: Row;
  reply: () => void;
  menu: () => void;
  jump: (id: string) => void;
  retry: () => void;
  children?: React.ReactNode;
}) {
  const disabled = !!(r.deleted || r.failed || r.pending);
  const { handlers, offset } = usePress(menu, {
    swipe: disabled ? undefined : reply,
    disabled,
  });
  const armed = Math.abs(offset) >= 46;
  useEffect(() => {
    if (armed) navigator.vibrate?.(12);
  }, [armed]);
  return (
    <article data-row={r.id} className={"dc-row " + (r.own ? "dc-mine" : "")}>
      {offset !== 0 && (
        <span
          className="dc-swipe"
          style={{
            opacity: Math.min(1, Math.abs(offset) / 46),
            [offset > 0 ? "left" : "right"]: 0,
          }}
        >
          <Reply size={20} />
        </span>
      )}
      <div
        className="dc-bubble"
        style={{
          transform: "translateX(" + offset + "px)",
          transition: offset ? "none" : undefined,
        }}
        {...(disabled ? {} : handlers)}
      >
        {r.reply && !r.deleted && (
          <button
            type="button"
            className="dc-quote"
            onClick={() => jump(r.reply!)}
          >
            {quote ? summary(quote) : "Earlier message unavailable"}
          </button>
        )}
        {children ?? (
          <div className="dc-body">
            {r.deleted ? <i>Message deleted</i> : <LinkText text={r.text} />}
          </div>
        )}
        <footer>
          {r.mine}
          {r.theirs} {r.edited && !r.deleted ? "Edited · " : ""}
          <time>
            {new Date(r.at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
          {r.own && <span>{status(r)}</span>}
          {r.own && r.failed && (
            <button type="button" onClick={retry}>
              Retry
            </button>
          )}
        </footer>
      </div>
      {!disabled && (
        <button
          type="button"
          aria-label="Message actions"
          className="dc-more"
          onClick={menu}
        >
          <Ellipsis size={18} />
        </button>
      )}
    </article>
  );
}
