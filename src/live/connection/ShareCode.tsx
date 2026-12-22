import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";

export function ShareCode({
  value,
  quick = false,
}: {
  value: string;
  quick?: boolean;
}) {
  return (
    <>
      <Textarea
        readOnly
        rows={quick ? 2 : 3}
        aria-label={quick ? "Your quick invite" : "Your code"}
        className="max-h-28 break-all"
        value={value}
        onFocus={(e) => e.target.select()}
        onClick={(e) => e.currentTarget.select()}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
      />
      <Button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast("Code copied");
          } catch {
            toast("Select and copy the code above.");
          }
        }}
      >
        <Copy />
        Copy code
      </Button>
    </>
  );
}
