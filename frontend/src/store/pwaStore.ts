import { create } from 'zustand';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface PwaState {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isStandalone: boolean;
  swRegistered: boolean;
  isSecureContext: boolean;
  browserFamily: 'edge' | 'chrome' | 'other';
  lastOutcome: 'accepted' | 'dismissed' | null;
  setDeferredPrompt: (event: BeforeInstallPromptEvent | null) => void;
  setIsInstalled: (installed: boolean) => void;
  setIsStandalone: (standalone: boolean) => void;
  setSwRegistered: (ready: boolean) => void;
  triggerInstallPrompt: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

function detectBrowserFamily(): 'edge' | 'chrome' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (/\bEdg\//.test(ua)) return 'edge';
  if (/\bChrome\//.test(ua)) return 'chrome';
  return 'other';
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const mediaMatch = window.matchMedia?.('(display-mode: standalone)')?.matches ?? false;
  const wcoMatch = window.matchMedia?.('(display-mode: window-controls-overlay)')?.matches ?? false;
  return mediaMatch || wcoMatch;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  deferredPrompt: null,
  isInstalled: detectStandalone(),
  isStandalone: detectStandalone(),
  swRegistered: false,
  isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
  browserFamily: detectBrowserFamily(),
  lastOutcome: null,
  setDeferredPrompt: (deferredPrompt) => set({ deferredPrompt }),
  setIsInstalled: (isInstalled) => set({ isInstalled }),
  setIsStandalone: (isStandalone) => set({ isStandalone }),
  setSwRegistered: (swRegistered) => set({ swRegistered }),
  triggerInstallPrompt: async () => {
    const promptEvent = get().deferredPrompt;
    if (!promptEvent) {
      return 'unavailable';
    }
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    set({
      lastOutcome: choice.outcome,
      deferredPrompt: choice.outcome === 'accepted' ? null : promptEvent,
      isInstalled: choice.outcome === 'accepted' ? true : get().isInstalled
    });
    return choice.outcome;
  }
}));

let listenersInitialized = false;

export function initPwaListeners(): void {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  const store = usePwaStore.getState();
  store.setIsStandalone(detectStandalone());

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    usePwaStore.getState().setDeferredPrompt(e as BeforeInstallPromptEvent);
  });

  window.addEventListener('appinstalled', () => {
    usePwaStore.getState().setDeferredPrompt(null);
    usePwaStore.getState().setIsInstalled(true);
    usePwaStore.getState().setIsStandalone(detectStandalone());
  });

  const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener('change', (ev) => {
      usePwaStore.getState().setIsStandalone(ev.matches);
      if (ev.matches) {
        usePwaStore.getState().setIsInstalled(true);
      }
    });
  }

  if ('serviceWorker' in navigator && window.isSecureContext) {
    const registerSw = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(() => {
          usePwaStore.getState().setSwRegistered(true);
        })
        .catch(() => {
          usePwaStore.getState().setSwRegistered(false);
        });
    };

    if (document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }
  }
}
