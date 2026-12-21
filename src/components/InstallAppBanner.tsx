import { Download, Share, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTheme } from "../contexts/ThemeContext";
import {
  type BeforeInstallPromptEvent,
  isIosSafari,
  isStandalone,
} from "../lib/pwa";

const DISMISS_KEY = "rem.installBanner.dismissedAt";
const DISMISS_DAYS = 14;

function recentlyDismissed(): boolean {
  try {
    const at = Number(window.localStorage.getItem(DISMISS_KEY));
    return (
      Number.isFinite(at) &&
      at > 0 &&
      Date.now() - at < DISMISS_DAYS * 86_400_000
    );
  } catch {
    return false;
  }
}

function rememberDismissal(): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // Storage can be unavailable (private mode); the banner simply reappears next visit.
  }
}

/**
 * Offers "Add to Home Screen": a one-tap Install on Android/desktop Chromium, and
 * Share → Add to Home Screen instructions on iPhone/iPad Safari. Hidden once installed.
 */
export function InstallAppBanner() {
  const { palette } = useTheme();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [mode, setMode] = useState<"hidden" | "prompt" | "ios">("hidden");

  useEffect(() => {
    if (isStandalone() || recentlyDismissed()) return;
    if (isIosSafari()) setMode("ios");
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
      setMode("prompt");
    };
    const onInstalled = () => setMode("hidden");
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "hidden") return null;

  const dismiss = () => {
    rememberDismissal();
    setMode("hidden");
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setMode("hidden");
  };

  return (
    <aside
      role="region"
      aria-label="Install REM Command Center"
      className="flex items-center gap-3 px-4 py-2.5 border-b text-sm"
      style={{
        backgroundColor: palette.cardBg,
        borderColor: palette.cardBorder,
        color: palette.textSecondary,
      }}
    >
      <img
        src="/icon-192.png"
        alt=""
        width={28}
        height={28}
        className="rounded-md shrink-0"
      />
      <p className="flex-1 min-w-0 leading-snug">
        {mode === "prompt" ? (
          <>
            Install REM Command Center on this device for full-screen, one-tap
            access.
          </>
        ) : (
          <>
            Add to your Home Screen: tap{" "}
            <Share
              aria-label="Share"
              className="inline w-4 h-4 -mt-0.5"
              style={{ color: palette.accentBlue }}
            />{" "}
            then{" "}
            <strong style={{ color: palette.textPrimary }}>
              Add to Home Screen
            </strong>
            .
          </>
        )}
      </p>
      {mode === "prompt" && (
        <button
          type="button"
          onClick={install}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-white transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{ backgroundColor: palette.accentBlue }}
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Install
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install suggestion"
        className="p-1.5 rounded-lg hover:bg-white/10 transition-colors"
      >
        <X className="w-4 h-4" style={{ color: palette.textMuted }} />
      </button>
    </aside>
  );
}
