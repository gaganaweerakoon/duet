// Bundled only by the isolated HTTPS test. No production entry imports this.
import { createRoot } from "react-dom/client";
import { createElement } from "react";
import { usePair, type Pair } from "../../../src/paired/pair";
declare global {
  interface Window {
    probe: Pair;
  }
}
function Probe() {
  window.probe = usePair();
  return null;
}
createRoot(document.body).render(createElement(Probe));
