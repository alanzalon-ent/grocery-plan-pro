import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/use-session";
import {
  attemptsRemaining,
  clearPin,
  isPinEnabled,
  isUnlocked,
  markUnlocked,
  verifyPin,
} from "@/lib/pin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StoreLogo } from "@/components/store/StoreShell";
import { BrandSplash } from "@/components/store/BrandSplash";

/**
 * Device lock screen. It never authenticates: it only reveals the app for a
 * Supabase session that already exists on this device.
 */
export function QuickLockGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  const navigate = useNavigate();
  const [locked, setLocked] = React.useState(false);
  const [pin, setPin] = React.useState("");
  const [remaining, setRemaining] = React.useState(5);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (loading) return;
    if (!user) {
      setLocked(false);
      return;
    }
    const needsPin = isPinEnabled() && !isUnlocked();
    setLocked(needsPin);
    setRemaining(attemptsRemaining());
  }, [user, loading]);

  if (loading) return <BrandSplash />;
  if (!locked) return <>{children}</>;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await verifyPin(pin);
      if (result.ok) {
        markUnlocked();
        setLocked(false);
        return;
      }
      setPin("");
      if (result.lockedOut) {
        clearPin();
        await supabase.auth.signOut();
        setLocked(false);
        navigate({ to: "/login", search: { redirect: "", mode: "signin" }, replace: true });
        return;
      }
      setRemaining(result.remaining);
      setError(`Incorrect PIN. ${result.remaining} attempt${result.remaining === 1 ? "" : "s"} left.`);
    } finally {
      setBusy(false);
    }
  };

  const useMobileInstead = async () => {
    clearPin();
    await supabase.auth.signOut();
    setLocked(false);
    navigate({ to: "/login", search: { redirect: "", mode: "signin" }, replace: true });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-xs text-center">
        <div className="flex justify-center">
          <StoreLogo className="h-14 w-14" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-700 text-primary">Welcome back</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter your Quick PIN to continue.</p>
        <form className="mt-6 space-y-3" onSubmit={submit}>
          <Input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            aria-label="Quick PIN"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            className="text-center text-xl tracking-[0.5em]"
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!error && (
            <p className="text-xs text-muted-foreground">
              {remaining} attempt{remaining === 1 ? "" : "s"} remaining
            </p>
          )}
          <Button type="submit" className="w-full rounded-full" disabled={busy || pin.length < 4}>
            <Lock className="mr-1 size-4" /> {busy ? "Checking…" : "Unlock"}
          </Button>
        </form>
        <button
          type="button"
          onClick={() => void useMobileInstead()}
          className="mt-5 text-sm text-muted-foreground underline underline-offset-4"
        >
          Log in with password instead
        </button>
      </div>
    </div>
  );
}
