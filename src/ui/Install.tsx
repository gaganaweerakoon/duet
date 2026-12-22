import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Download } from "lucide-react";
import { Row } from "../common";
import { toast } from "sonner";

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
const Install = createContext<(() => void) | null>(null);

// Listen from startup, since the browser may offer installation before the
// user reaches Settings. Each native prompt can be used only once.
export function InstallProvider({ children }: { children: ReactNode }) {
  const [offer, setOffer] = useState<InstallPrompt>();
  useEffect(() => {
    if (
      !window.isSecureContext ||
      matchMedia("(display-mode: standalone)").matches
    )
      return;
    const available = (event: Event) => {
      if (!("prompt" in event) || typeof event.prompt !== "function") return;
      event.preventDefault();
      setOffer(event as InstallPrompt);
    };
    const installed = () => setOffer(undefined);
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", installed);
    return () => {
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  async function install() {
    if (!offer) return;
    setOffer(undefined);
    try {
      await offer.prompt();
    } catch {
      toast("Install unavailable. Check your browser’s menu.");
    }
  }
  return (
    <Install.Provider value={offer ? install : null}>
      {children}
    </Install.Provider>
  );
}

export function InstallOption() {
  const install = useContext(Install);
  if (!install) return null;
  return (
    <Row
      title="Install Duet"
      icon={Download}
      sub="Open in a separate window. Loading still needs a connection."
      onClick={install}
    />
  );
}
