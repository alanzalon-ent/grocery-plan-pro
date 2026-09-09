import { LOGO_URL } from "@/lib/brand";

/**
 * Shared branded loading screen: official De Silva Mini Mart – Online Ordering
 * logo with a subtle themed progress indicator beneath it.
 */
export function BrandSplash({
  message = "Loading…",
  fullScreen = true,
}: {
  message?: string;
  fullScreen?: boolean;
}) {
  return (
    <div
      className={`flex ${fullScreen ? "min-h-screen" : "min-h-[50vh]"} w-full flex-col items-center justify-center gap-5 bg-background px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]`}
      role="status"
      aria-live="polite"
    >
      <img
        src={LOGO_URL}
        alt="De Silva Mini Mart – Online Ordering"
        width={512}
        height={512}
        className="h-24 w-24 rounded-2xl object-contain sm:h-28 sm:w-28"
      />
      <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
        <div className="h-full w-1/2 animate-[brand-splash-slide_1.2s_ease-in-out_infinite] rounded-full bg-primary" />
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}
