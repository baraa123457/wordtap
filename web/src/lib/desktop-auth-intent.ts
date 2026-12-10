const KEY = "wordtap-desktop-auth-intent";
const MAX_AGE = 5 * 60 * 1000;
export function desktopAuthPath(port: number, state: string): string | null {
  return Number.isInteger(port) && port >= 54321 && port <= 54325 && /^[a-f0-9]{64}$/i.test(state)
    ? `/auth/desktop?port=${port}&state=${state}` : null;
}
export function rememberDesktopAuth(port: number, state: string) {
  const path = desktopAuthPath(port, state);
  if (!path) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({port,state,at:Date.now()})); } catch {}
}
export function pendingDesktopAuth(): string | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "null");
    if (!value || !Number.isFinite(value.at) || Date.now() - value.at > MAX_AGE || value.at > Date.now()) { sessionStorage.removeItem(KEY); return null; }
    return desktopAuthPath(value.port, value.state);
  } catch { return null; }
}
export function clearDesktopAuth() { try { sessionStorage.removeItem(KEY); } catch {} }
