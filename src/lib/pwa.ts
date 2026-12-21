import { useSyncExternalStore } from "react";

/**
 * Installable app support: registers the service worker (production builds
 * only) and keeps the browser's install prompt for a later button click.
 * `beforeinstallprompt` is Chromium-only; other browsers install from their
 * own menus (Safari: Share → Add to Home Screen / Add to Dock).
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let installEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => {
  for (const listener of listeners) listener();
};

export function initPwa(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // show our own button instead of the mini-infobar
    installEvent = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    installEvent = null;
    notify();
  });

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((error: unknown) => {
        console.warn("Service worker registration failed", error);
      });
    });
  }
}

async function install(): Promise<void> {
  const event = installEvent;
  if (!event) return;
  installEvent = null; // a prompt can only be shown once
  notify();
  await event.prompt();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The install action while the browser offers one, otherwise null. */
export function useInstallPrompt(): (() => Promise<void>) | null {
  return useSyncExternalStore(
    subscribe,
    () => (installEvent ? install : null),
    () => null,
  );
}
