import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { desktopAuthPath, rememberDesktopAuth, pendingDesktopAuth, clearDesktopAuth } from "./desktop-auth-intent";
describe("desktop OAuth intent", () => {
  const state = "a".repeat(64);
  beforeEach(() => {
    const values = new Map<string,string>();
    vi.stubGlobal("sessionStorage", { setItem: (k:string,v:string) => values.set(k,v), getItem: (k:string) => values.get(k) ?? null, removeItem: (k:string) => values.delete(k) });
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-10T00:00:00Z"));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it("recovers the pending desktop connection across the normal callback", () => {
    rememberDesktopAuth(54321,state);
    expect(pendingDesktopAuth()).toBe(desktopAuthPath(54321,state));
    clearDesktopAuth();
    expect(pendingDesktopAuth()).toBeNull();
  });
  it("rejects invalid state and port and expires old intents", () => {
    rememberDesktopAuth(1234,state); expect(pendingDesktopAuth()).toBeNull();
    rememberDesktopAuth(54321,"bad"); expect(pendingDesktopAuth()).toBeNull();
    rememberDesktopAuth(54321,state); vi.advanceTimersByTime(300001); expect(pendingDesktopAuth()).toBeNull();
  });
});
