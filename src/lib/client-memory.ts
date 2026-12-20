"use client";

import { useSyncExternalStore } from "react";

// The content pages (bank, shoots, schedule) are worked through for one client at a time: the client picked or
// shown on one is remembered in a cookie (the server reads it too, see remembered-client.ts), and the links between
// the three carry it in the URL. A link without it would let the router's 30 s cache show the page as it was for
// the previous client.
const COOKIE = "snf-client";
const EVENT = "snf-client-shown";

export function rememberClient(id: string) {
  if (!id || id === "all") return;
  if (readRememberedClient() === id) return;
  document.cookie = `${COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
const readRememberedClient = () => document.cookie.match(/(?:^|; )snf-client=([^;]+)/)?.[1] ?? null;

export function useRememberedClient(): string | null {
  return useSyncExternalStore(subscribe, readRememberedClient, () => null);
}

/** A content page's link for the remembered client (the bare link when none is remembered yet). */
export function contentHref(href: string, client: string | null) {
  return client ? `${href}?client=${client}` : href;
}
