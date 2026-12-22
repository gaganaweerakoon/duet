import {
  type ReactNode,
  useState,
  useRef,
  useEffect,
  type ComponentProps,
} from "react";
import { X, ArrowLeft, ChevronRight, type LucideIcon } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDuet, useSrc } from "./model";
import { NavigationBar } from "./ui/NavigationBar";
import { AudioWave } from "./ui/AudioWave";

export function IconButton({
  label,
  icon: Icon,
  className,
  ...props
}: ComponentProps<typeof Button> & { label: string; icon: LucideIcon }) {
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={label}
      title={label}
      className={cn("tap rounded-full size-12 [&_svg]:size-[22px]", className)}
      {...props}
    >
      <Icon />
    </Button>
  );
}
export function Face({ className }: { className?: string }) {
  const { db } = useDuet(),
    src = useSrc(db.avatar);
  return (
    <Avatar className={cn("size-11", className)}>
      <AvatarImage src={src} alt="" className="object-cover" />
      <AvatarFallback className="bg-outgoing text-primary font-semibold">
        {Array.from(db.name.trim())[0]?.toLocaleUpperCase() || "?"}
      </AvatarFallback>
    </Avatar>
  );
}
export function Page({
  title,
  children,
  right,
  bodyClass,
}: {
  title: string;
  children: ReactNode;
  right?: ReactNode;
  bodyClass?: string;
}) {
  const { back } = useDuet();
  return (
    <section className="page" aria-label={title}>
      <header className="bar">
        <IconButton label="Back" icon={ArrowLeft} onClick={back} />
        <h1 tabIndex={-1} className="grow min-w-0">
          {title}
        </h1>
        {right}
      </header>
      <div className={cn("scroll-pane", bodyClass)}>{children}</div>
      <NavigationBar />
    </section>
  );
}
export function Drawer({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const { back } = useDuet();
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <Sheet
      open
      onOpenChange={(v) => {
        if (!v) back();
      }}
    >
      <SheetContent
        aria-describedby={undefined}
        side="bottom"
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          // Enter on a bubble must not activate a newly focused Close button.
          event.preventDefault();
          heading.current?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className={cn(
          "drawer overflow-y-auto bg-card text-card-foreground rounded-t-drawer gap-0 border-none",
          className,
        )}
      >
        <SheetHeader className="sticky top-0 z-10 shrink-0 bg-card flex-row gap-2 items-center justify-between pl-5 pr-2 pt-2 pb-1">
          <SheetTitle
            ref={heading}
            tabIndex={-1}
            className="text-xl leading-tight tracking-tight wrap-anywhere"
          >
            {title}
          </SheetTitle>
          <IconButton label="Close" icon={X} onClick={back} />
        </SheetHeader>
        <div className="drawer-body shrink-0 px-3 pb-4">{children}</div>
      </SheetContent>
    </Sheet>
  );
}
export function Row({
  icon: Icon,
  title,
  detail,
  sub,
  onClick,
  destructive,
  disabled,
  label,
  children,
}: {
  icon: LucideIcon;
  title: string;
  sub?: string;
  detail?: string;
  onClick?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  label?: string;
  children?: ReactNode;
}) {
  const inner = (
    <>
      <Icon
        className={cn(
          "size-[22px] shrink-0",
          destructive ? "text-destructive" : "text-primary",
        )}
      />
      <span className="grow min-w-0 font-medium text-left">
        {title}
        {sub && (
          <span className="block text-sm font-normal text-muted-foreground">
            {sub}
          </span>
        )}
      </span>
      {detail && (
        <span className="text-sm text-muted-foreground text-right max-w-[38%]">
          {detail}
        </span>
      )}
      {children ??
        (onClick && (
          <ChevronRight size={18} className="text-muted-foreground shrink-0" />
        ))}
    </>
  );
  return onClick ? (
    <button
      data-focus={title}
      aria-label={label}
      type="button"
      disabled={disabled}
      className={cn("row hover:bg-muted", destructive && "text-destructive")}
      onClick={onClick}
    >
      {inner}
    </button>
  ) : (
    <div className="row">{inner}</div>
  );
}
export function Wave({
  src,
  duration = 0,
}: {
  src: string;
  duration?: number;
}) {
  return <AudioWave key={src} src={src} duration={duration} />;
}
export function useTimer(running: boolean) {
  const [seconds, tick] = useState(0);
  useEffect(() => {
    if (running) {
      const k = setInterval(() => tick((s) => s + 1), 1000);
      return () => clearInterval(k);
    }
  }, [running]);
  return seconds;
}
