import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Eye, EyeOff, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAdminSession } from "@/lib/admin.functions";
import { recordFullVerification } from "@/lib/auth.functions";
import { identifierToEmail } from "@/lib/identity";
import { normalizePhMobile } from "@/lib/phone";
import {
  attemptsRemaining,
  clearPin,
  isPinEnabled,
  isValidPinFormat,
  markUnlocked,
  setPin,
  verifyPin,
} from "@/lib/pin";
import { useSession } from "@/lib/use-session";
import { StoreShell, StoreLogo } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "signin" | "signup";
type Step = "credentials" | "pin-setup" | "pin-unlock";

export const Route = createFileRoute("/login")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Log In | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Log in to De Silva Mini Mart with your mobile number or email and password to order groceries for store pickup.",
      },
      { property: "og:title", content: "Log In | De Silva Mini Mart" },
      {
        property: "og:description",
        content: "One secure login for customers and store management.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search["redirect"] === "string" ? (search["redirect"] as string) : "",
    mode: search["mode"] === "signup" ? ("signup" as const) : ("signin" as const),
  }),
  component: LoginPage,
});

function safePath(path: string) {
  return path.startsWith("/") && !path.startsWith("//") ? path : "/account";
}

/** Admins land on the merchant terminal unless a specific page was requested. */
async function resolveDestination(requested: string, fallback: string) {
  if (requested.startsWith("/admin")) return requested;
  try {
    const session = await getAdminSession();
    // Staff are operations-only, so they always land on the Orders board.
    if (session?.role === "staff") return "/admin";
    if (session?.isAdmin && !requested) return "/admin";
  } catch {
    /* not an admin — stay on the customer path */
  }
  return fallback;
}

function friendlyError(message: string, mode: Mode): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials"))
    return "Those sign-in details were not accepted. Please check and try again.";
  if (m.includes("already registered") || m.includes("already been registered") || m.includes("already exists"))
    return "That mobile number or email is already registered. Log in instead.";
  if (m.includes("pwned") || m.includes("weak") || m.includes("compromised") || m.includes("easy to guess"))
    return "That password has appeared in a data breach. Please choose a different, less common password.";
  if (m.includes("at least") && m.includes("characters"))
    return "Your password is too short. Please choose a longer one.";
  if (m.includes("invalid") && m.includes("email"))
    return "Enter a valid mobile number (09171234567) or email address.";
  if (m.includes("rate") || m.includes("too many") || m.includes("security purposes"))
    return "Too many attempts. Please wait a minute and try again.";
  if (m.includes("signups not allowed"))
    return mode === "signup" ? "New accounts are currently closed." : "Please try again.";
  return "Something went wrong. Please try again.";
}

const MIN_PASSWORD = 8;


function LoginPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { user, loading } = useSession();

  const [mode, setMode] = React.useState<Mode>(search.mode);
  const [step, setStep] = React.useState<Step>("credentials");
  const [form, setForm] = React.useState({ identifier: "", password: "", name: "" });
  const [pin, setPinValue] = React.useState("");
  const [pin2, setPin2] = React.useState("");
  const [remaining, setRemaining] = React.useState(5);
  const [busy, setBusy] = React.useState(false);
  const [showPassword, setShowPassword] = React.useState(false);
  const [touched, setTouched] = React.useState({ identifier: false, password: false, name: false });
  const [submitError, setSubmitError] = React.useState("");


  const destination = safePath(search.redirect || "/account");
  const pinAvailable = !loading && Boolean(user) && isPinEnabled();

  // Only accidental leading/trailing spaces are removed; inner characters are kept as typed.
  const password = mode === "signup" ? form.password.trim() : form.password;
  const passwordLength = [...password].length;
  const passwordOk = passwordLength >= MIN_PASSWORD;
  const resolvedEmail = identifierToEmail(form.identifier);
  const identifierOk = Boolean(resolvedEmail);
  const nameOk = mode === "signin" || form.name.trim().length >= 2;
  const canSubmit = identifierOk && passwordOk && nameOk && !busy;

  React.useEffect(() => {
    if (pinAvailable) {
      setStep("pin-unlock");
      setRemaining(attemptsRemaining());
    }
  }, [pinAvailable]);

  const finish = async () => {
    navigate({ to: await resolveDestination(search.redirect, destination) });
  };

  const submitCredentials = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setSubmitError("");
    setTouched({ identifier: true, password: true, name: true });
    const email = resolvedEmail;
    if (!email || !passwordOk || !nameOk) return;


    setBusy(true);
    try {
      if (mode === "signup") {
        const mobile = normalizePhMobile(form.identifier);
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: form.name.trim(),
              ...(mobile ? { mobile } : {}),
            },
          },
        });
        if (error) {
          const friendly = friendlyError(error.message, mode);
          setSubmitError(friendly);
          toast.error(friendly);
          return;
        }
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInError) {
          const friendly = friendlyError(signInError.message, mode);
          setSubmitError(friendly);
          toast.error(friendly);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) {
          const friendly = friendlyError(error.message, mode);
          setSubmitError(friendly);
          toast.error(friendly);
          return;
        }
      }


      markUnlocked();
      const mobile = normalizePhMobile(form.identifier);
      await recordFullVerification({
        data: {
          ...(form.name.trim() ? { full_name: form.name.trim() } : {}),
          ...(mobile ? { mobile } : {}),
          ...(form.identifier.includes("@") ? { email: form.identifier.trim() } : {}),
        },
      });

      if (!isPinEnabled()) {
        setStep("pin-setup");
        return;
      }
      await finish();
    } finally {
      setBusy(false);
    }
  };

  const savePin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isValidPinFormat(pin)) {
      toast.error("Your Quick PIN must be exactly 4 digits.");
      return;
    }
    if (pin !== pin2) {
      toast.error("The two PINs don't match.");
      return;
    }
    setBusy(true);
    try {
      await setPin(pin);
      toast.success("Quick PIN enabled for this device.");
      await finish();
    } finally {
      setBusy(false);
    }
  };

  const unlockWithPin = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await verifyPin(pin);
      setPinValue("");
      if (result.ok) {
        await finish();
        return;
      }
      if (result.lockedOut) {
        clearPin();
        await supabase.auth.signOut();
        setStep("credentials");
        toast.error("Too many incorrect PINs. Please log in with your password.");
        return;
      }
      setRemaining(result.remaining);
      toast.error(`Incorrect PIN. ${result.remaining} attempt${result.remaining === 1 ? "" : "s"} left.`);
    } finally {
      setBusy(false);
    }
  };

  const usePasswordInstead = async () => {
    await supabase.auth.signOut();
    setStep("credentials");
  };

  const [resetSent, setResetSent] = React.useState(false);

  const sendResetEmail = async () => {
    const email = resolvedEmail;
    if (!email) {
      setTouched((t) => ({ ...t, identifier: true }));
      toast.error("Enter your mobile number or email first so we know where to send the reset link.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/account/reset-password`,
      });
      if (error) {
        toast.error(friendlyError(error.message, mode));
        return;
      }
      setResetSent(true);
      toast.success("Password reset link sent. Please check your email.");
    } finally {
      setBusy(false);
    }
  };


  return (
    <StoreShell allowStaff>
      <div className="mx-auto w-full max-w-md px-4 py-10">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-col items-center text-center">
            <StoreLogo className="h-14 w-14" />
          </div>

          {step === "credentials" && (
            <>
              <h1 className="mt-4 text-center font-display text-2xl font-700 text-primary">
                {mode === "signin" ? "Log in" : "Create your account"}
              </h1>
              <p className="mt-1 text-center text-sm text-muted-foreground">
                Use your mobile number or email with your password. Browsing stays open to everyone.
              </p>

              <form className="mt-6 space-y-4" onSubmit={submitCredentials} noValidate>
                {mode === "signup" && (
                  <div>
                    <Label htmlFor="l-name">Full name</Label>
                    <Input
                      id="l-name"
                      autoComplete="name"
                      value={form.name}
                      aria-invalid={touched.name && !nameOk}
                      onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Juan Dela Cruz"
                    />
                    {touched.name && !nameOk && (
                      <p className="mt-1 text-xs text-destructive">Please enter your full name.</p>
                    )}
                  </div>
                )}
                <div>
                  <Label htmlFor="l-id">Mobile number or email</Label>
                  <Input
                    id="l-id"
                    autoComplete="username"
                    inputMode="text"
                    value={form.identifier}
                    aria-invalid={touched.identifier && !identifierOk}
                    onBlur={() => setTouched((t) => ({ ...t, identifier: true }))}
                    onChange={(e) => setForm({ ...form, identifier: e.target.value })}
                    placeholder="09171234567"
                  />
                  {touched.identifier && !identifierOk && (
                    <p className="mt-1 text-xs text-destructive">
                      Enter a mobile number like 09171234567, or your email address.
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="l-password">Password</Label>
                  <div className="relative">
                    <Input
                      id="l-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={mode === "signin" ? "current-password" : "new-password"}
                      value={form.password}
                      className="pr-12"
                      aria-invalid={touched.password && !passwordOk}
                      aria-describedby="l-password-help"
                      onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <p
                    id="l-password-help"
                    className={`mt-1 text-xs ${passwordOk ? "text-primary" : "text-muted-foreground"}`}
                  >
                    {passwordOk ? "✓ " : ""}At least {MIN_PASSWORD} characters ({passwordLength}/{MIN_PASSWORD})
                  </p>
                  {mode === "signup" && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Avoid very common passwords — they are blocked for your safety.
                    </p>
                  )}
                  {mode === "signin" && (
                    <div className="mt-1 text-right">
                      <button
                        type="button"
                        onClick={sendResetEmail}
                        disabled={busy || resetSent}
                        className="text-xs font-medium text-primary underline underline-offset-4 disabled:opacity-60"
                      >
                        {resetSent ? "Reset link sent — check your email" : "Forgot password?"}
                      </button>
                    </div>
                  )}
                </div>
                {submitError && (
                  <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    {submitError}
                  </p>
                )}
                <Button
                  type="submit"
                  className="w-full rounded-full"
                  disabled={!canSubmit}
                  aria-busy={busy}
                >
                  {busy
                    ? mode === "signin"
                      ? "Logging in…"
                      : "Creating account…"
                    : mode === "signin"
                      ? "Log in"
                      : "Create account"}
                </Button>
              </form>


              <div className="mt-5 text-center text-sm">
                <button
                  type="button"
                  className="text-primary underline underline-offset-4"
                  onClick={() => {
                    setSubmitError("");
                    setTouched({ identifier: false, password: false, name: false });
                    setMode(mode === "signin" ? "signup" : "signin");
                  }}
                >
                  {mode === "signin" ? "Create an account" : "I already have an account"}
                </button>
              </div>
            </>
          )}

          {step === "pin-unlock" && (
            <>
              <h1 className="mt-4 text-center font-display text-2xl font-700 text-primary">
                Welcome back
              </h1>
              <p className="mt-1 text-center text-sm text-muted-foreground">
                Enter your Quick PIN to continue on this device.
              </p>
              <form className="mt-6 space-y-3" onSubmit={unlockWithPin}>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  aria-label="Quick PIN"
                  value={pin}
                  onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ""))}
                  className="text-center text-xl tracking-[0.5em]"
                />
                <p className="text-center text-xs text-muted-foreground">
                  {remaining} attempt{remaining === 1 ? "" : "s"} remaining
                </p>
                <Button type="submit" className="w-full rounded-full" disabled={busy || pin.length !== 4}>
                  <Lock className="mr-1 size-4" /> {busy ? "Checking…" : "Unlock"}
                </Button>
              </form>
              <div className="mt-5 text-center text-sm">
                <button
                  type="button"
                  className="text-muted-foreground underline underline-offset-4"
                  onClick={() => void usePasswordInstead()}
                >
                  Log in with password instead
                </button>
              </div>
            </>
          )}

          {step === "pin-setup" && (
            <>
              <h1 className="mt-4 text-center font-display text-2xl font-700 text-primary">
                Set a Quick PIN
              </h1>
              <p className="mt-1 text-center text-sm text-muted-foreground">
                A 4-digit Quick PIN unlocks this device quickly. Your account password is still required after two
                months or on a new device.
              </p>
              <form className="mt-6 space-y-4" onSubmit={savePin}>
                <div>
                  <Label htmlFor="l-pin">Quick PIN</Label>
                  <Input
                    id="l-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pin}
                    onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <div>
                  <Label htmlFor="l-pin2">Confirm PIN</Label>
                  <Input
                    id="l-pin2"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pin2}
                    onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <Button type="submit" className="w-full rounded-full" disabled={busy}>
                  {busy ? "Saving…" : "Save PIN"}
                </Button>
                <button
                  type="button"
                  className="w-full text-center text-sm text-muted-foreground underline underline-offset-4"
                  onClick={() => void finish()}
                >
                  Skip for now
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </StoreShell>
  );
}
