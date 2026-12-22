import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";

export function Icon({
  label,
  icon: Glyph,
  onClick,
  disabled = false,
  fill = false,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  fill?: boolean;
}) {
  return (
    <button
      type="button"
      className="dc-icon"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Glyph size={21} fill={fill ? "currentColor" : "none"} />
    </button>
  );
}
export function Sheet({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const callback = useRef(close);
  callback.current = close;
  const key = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    const pop = () => {
      if (history.state?.duetChat !== key) callback.current();
    };
    history.pushState({ ...history.state, duetChat: key }, "");
    window.addEventListener("popstate", pop);
    return () => {
      el.close();
      window.removeEventListener("popstate", pop);
      if (history.state?.duetChat === key) history.back();
    };
  }, [key]);
  return (
    <dialog
      ref={ref}
      className="dc-sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (
          e.target === e.currentTarget &&
          e.clientY < e.currentTarget.getBoundingClientRect().top
        )
          close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <Icon label="Close" icon={X} onClick={close} />
      </header>
      {children}
    </dialog>
  );
}
export function LinkText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>]+)/gi).map((s, i) => {
        if (i % 2)
          try {
            const url = new URL(s);
            if (
              ["https:", "http:"].includes(url.protocol) &&
              !url.username &&
              !url.password
            )
              return (
                <a
                  key={i}
                  href={url.href}
                  rel="noreferrer noopener"
                  target="_blank"
                >
                  {s}
                </a>
              );
          } catch {
            /* Keep malformed links as literal text. */
          }
        return s;
      })}
    </>
  );
}
