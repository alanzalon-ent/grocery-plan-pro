export type AppRuntimeMode = "native" | "standalone" | "browser";

type NativeWindow = Window & {
  Capacitor?: { isNativePlatform?: () => boolean };
  ReactNativeWebView?: unknown;
  Android?: unknown;
  webkit?: { messageHandlers?: Record<string, unknown> };
};

export function getAppRuntimeMode(): AppRuntimeMode {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "browser";

  const nativeWindow = window as NativeWindow;
  const androidWebView = /;\s*wv\)/i.test(navigator.userAgent);
  const native = Boolean(
    nativeWindow.Capacitor?.isNativePlatform?.() === true ||
      nativeWindow.ReactNativeWebView ||
      nativeWindow.Android ||
      nativeWindow.webkit?.messageHandlers?.["nativeBridge"] ||
      androidWebView,
  );
  if (native) return "native";

  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone ? "standalone" : "browser";
}