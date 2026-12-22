import type { Session } from "./contract";

// Do not pass full URLs to transport, persist invitations, or accept a code
// from a query string. Both pasted and clicked links require explicit consent.
export function extractInvite(input: string) {
  let value = input.trim();
  if (/^https?:/i.test(value)) {
    try {
      const url = new URL(value);
      if (
        url.origin !== location.origin ||
        url.username ||
        url.password ||
        url.pathname !== location.pathname ||
        url.search ||
        !url.hash.startsWith("#invite=")
      )
        return "";
      value = decodeURIComponent(url.hash.slice(8));
    } catch {
      return "";
    }
  }
  return /^D3\.[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[\w-]{43}$/.test(
    value,
  )
    ? value
    : "";
}

export function takeInvite() {
  if (!location.hash && !location.search) return;
  const url = location.href;
  const incoming =
    location.hash.startsWith("#invite=") ||
    new URLSearchParams(location.search).has("invite");
  history.replaceState(null, "", location.pathname);
  if (incoming) return extractInvite(url);
}

export function explain(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /expired|used|claimed|invalid invite|not found|cancelled|canceled|410|409/i.test(
      message,
    )
  )
    return "This invitation has expired, was canceled or was already used. Ask for a new one.";
  if (/rate|too many|429/i.test(message))
    return "Too many attempts. Wait a minute and try again.";
  if (/storage|quota|indexeddb/i.test(message))
    return "Couldn’t save on this device. Check browser storage and try again.";
  if (/secure|https|crypto/i.test(message))
    return "Open Duet over HTTPS in a supported browser.";
  if (/access denied/i.test(message))
    return "Access denied. Check that you opened the same Duet site as your partner.";
  if (/damaged update/i.test(message)) return "A damaged update was skipped.";
  if (/name/i.test(message)) return "Check your name and try again.";
  if (/revok|unpaired|ended|no longer paired/i.test(message))
    return "This pairing has ended. Create a new invitation to start again.";
  if (/code|invite format|check the invitation/i.test(message))
    return "Check the invitation and paste the entire code.";
  return "Can’t reach Duet. Check your connection and try again.";
}

export function cleanName(input: string) {
  return input
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim()
    .slice(0, 80);
}

const verificationKey = "duet.ui.confirmed";
export function verified(pair: Session) {
  try {
    return (
      !!pair.pairId && localStorage.getItem(verificationKey) === pair.pairId
    );
  } catch {
    return false;
  }
}
export function remember(id?: string) {
  try {
    if (id) localStorage.setItem(verificationKey, id);
    else localStorage.removeItem(verificationKey);
  } catch {
    /* Require confirmation again on reload. */
  }
}
