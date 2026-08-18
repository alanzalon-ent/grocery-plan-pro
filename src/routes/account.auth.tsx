import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getAdminSession } from "@/lib/admin.functions";
import { recordFullVerification } from "@/lib/auth.functions";
import { normalizePhMobile, formatPhMobile } from "@/lib/phone";
import { isPinEnabled, isValidPinFormat, setPin, markUnlocked } from "@/lib/pin";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "signin" | "signup";
type Step = "details" | "code" | "pin";

export const Route = createFileRoute("/account/auth")({
  head: () => ({
    meta: [
      { title: "Sign In with Mobile | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Sign in to De Silva Mini Mart with your mobile number and a one-time verification code to reserve groceries for store pickup.",
      },
      { property: "og:title", content: "Sign In with Mobile | De Silva Mini Mart" },
      {
        property: "og:description",
        content: "Mobile verification for pickup orders and order history.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search["redirect"] === "string" ? (search["redirect"] as string) : "",
    mode: search["mode"] === "signup" ? ("signup" as const) : ("signin" as const),
  }),
  component: AccountAuth,
});

function safePath(path: string) {
  return path.startsWith("/") && !path.startsWith("//") ? path : "/account";
}

/** Admins signing in through the storefront land on the admin dashboard. */
async function resolveDestination(requested: string, fallback: string) {
  if (requested) return fallback;
  try {
    const session = await getAdminSession();
    if (session?.isAdmin) return "/admin";
  } catch {
    /* not an admin — stay on the customer path */
  }
  return fallback;
}

/** Customer-safe messages — never surface raw provider errors. */
function friendlyError(message: string, mode: Mode): string {
  const m = message.toLowerCase();
  if (m.includes("phone_provider_disabled") || m.includes("unsupported phone provider"))
    return "Mobile verification is temporarily unavailable. Please contact the store.";
  if (m.includes("signups not allowed") || m.includes("user not found"))
    return mode === "signin"
      ? "We couldn't find an account for that mobile number. Create one instead."
      : "We couldn't start verification. Please try again.";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "That mobile number already has an account. Sign in instead.";
  if (m.includes("expired")) return "That code has expired. Tap Resend code to get a new one.";
  if (m.includes("invalid") || m.includes("token")) return "That code is incorrect. Please try again.";
  if (m.includes("rate") || m.includes("too many") || m.includes("security purposes"))
    return "Too many attempts. Please wait a minute and try again.";
  return "Something went wrong. Please try again.";
}

const CODE_SECONDS = 60;

function AccountAuth() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = React.useState<Mode>(search.mode);
  const [step, setStep] = React.useState<Step>("details");
  const [form, setForm] = React.useState({ name: "", mobile: "", email: "" });
  const [code, setCode] = React.useState("");
  const [pin, setPinValue] = React.useState("");
  const [pin2, setPin2] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [cooldown, setCooldown] = React.useState(0);

  const destination = safePath(search.redirect || "/account");

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const finish = async () => {
    navigate({ to: await resolveDestination(search.redirect, destination) });
  };

  const sendCode = async (resend = false) => {
    const normalized = normalizePhMobile(form.mobile);
    if (!normalized) {
      toast.error("Enter a valid Philippine mobile number, e.g. 09171234567.");
      return;
    }
    if (mode === "signup" && form.name.trim().length < 2) {
      toast.error("Please enter your full name.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: normalized,
        options:
          mode === "signup"
            ? {
                shouldCreateUser: true,
                data: {
                  full_name: form.name.trim(),
                  mobile: normalized,
                  ...(form.email.trim() ? { email: form.email.trim() } : {}),
                },
              }
            : { shouldCreateUser: false },
      });
      if (error) {
        toast.error(friendlyError(error.message, mode));
        return;
      }
      setPhone(normalized);
      setStep("code");
      setCode("");
      setCooldown(CODE_SECONDS);
      toast.success(resend ? "New code sent." : `Verification code sent to ${formatPhMobile(normalized)}.`);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!/^\d{4,8}$/.test(code.trim())) {
      toast.error("Enter the code from the SMS.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone,
        token: code.trim(),
        type: "sms",
      });
      if (error) {
        toast.error(friendlyError(error.message, mode));
        return;
      }
      markUnlocked();
      await recordFullVerification({
        data: {
          ...(form.name.trim() ? { full_name: form.name.trim() } : {}),
          mobile: phone,
          ...(form.email.trim() ? { email: form.email.trim() } : {}),
        },
      });
      if (!isPinEnabled()) {
        setStep("pin");
        return;
      }
      await finish();
    } finally {
      setBusy(false);
    }
  };

  const savePin = async () => {
    if (!isValidPinFormat(pin)) {
      toast.error("Your PIN must be 4 to 6 digits.");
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

  return (
    <StoreShell>
      <div className="mx-auto w-full max-w-md px-4 py-10">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          {step === "details" && (
            <>
              <h1 className="font-display text-2xl font-700 text-primary">
                {mode === "signin" ? "Sign in" : "Create your account"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                We'll text a one-time verification code to your mobile number. Browsing stays open to
                everyone.
              </p>

              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendCode();
                }}
              >
                {mode === "signup" && (
                  <div>
                    <Label htmlFor="a-name">Full name</Label>
                    <Input
                      id="a-name"
                      required
                      autoComplete="name"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Juan Dela Cruz"
                    />
                  </div>
                )}
                <div>
                  <Label htmlFor="a-mobile">Mobile number</Label>
                  <Input
                    id="a-mobile"
                    required
                    inputMode="tel"
                    autoComplete="tel"
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="09171234567"
                  />
                </div>
                {mode === "signup" && (
                  <div>
                    <Label htmlFor="a-email">Email (optional)</Label>
                    <Input
                      id="a-email"
                      type="email"
                      autoComplete="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="you@example.com"
                    />
                  </div>
                )}
                <Button type="submit" className="w-full rounded-full" disabled={busy}>
                  {busy ? "Sending code…" : "Send verification code"}
                </Button>
              </form>

              <div className="mt-5 text-center text-sm">
                <button
                  type="button"
                  className="text-primary underline underline-offset-4"
                  onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
                >
                  {mode === "signin" ? "Create an account" : "I already have an account"}
                </button>
              </div>
            </>
          )}

          {step === "code" && (
            <>
              <h1 className="font-display text-2xl font-700 text-primary">Enter your code</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                We sent a 6-digit code to {formatPhMobile(phone)}. It expires after a few minutes.
              </p>
              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void verify();
                }}
              >
                <div>
                  <Label htmlFor="a-code">Verification code</Label>
                  <Input
                    id="a-code"
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="text-center text-lg tracking-[0.4em]"
                  />
                </div>
                <Button type="submit" className="w-full rounded-full" disabled={busy}>
                  {busy ? "Verifying…" : "Verify and continue"}
                </Button>
              </form>
              <div className="mt-5 space-y-2 text-center text-sm">
                <button
                  type="button"
                  disabled={busy || cooldown > 0}
                  className="text-primary underline underline-offset-4 disabled:text-muted-foreground disabled:no-underline"
                  onClick={() => void sendCode(true)}
                >
                  {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
                </button>
                <div>
                  <button
                    type="button"
                    className="text-muted-foreground underline underline-offset-4"
                    onClick={() => {
                      setStep("details");
                      setCode("");
                    }}
                  >
                    Change mobile number
                  </button>
                </div>
              </div>
            </>
          )}

          {step === "pin" && (
            <>
              <h1 className="font-display text-2xl font-700 text-primary">Set up Quick PIN</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Use a 4–6 digit PIN to reopen the app on this device without waiting for an SMS.
              </p>
              <form
                className="mt-6 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void savePin();
                }}
              >
                <div>
                  <Label htmlFor="a-pin">New PIN</Label>
                  <Input
                    id="a-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin}
                    onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <div>
                  <Label htmlFor="a-pin2">Confirm PIN</Label>
                  <Input
                    id="a-pin2"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pin2}
                    onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <Button type="submit" className="w-full rounded-full" disabled={busy}>
                  {busy ? "Saving…" : "Enable Quick PIN"}
                </Button>
              </form>
              <div className="mt-5 text-center text-sm">
                <button
                  type="button"
                  className="text-muted-foreground underline underline-offset-4"
                  onClick={() => void finish()}
                >
                  Skip for now
                </button>
              </div>
            </>
          )}
        </div>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          <Link
            to="/shop"
            search={{ q: "", category: "", sort: "name" }}
            className="underline underline-offset-4"
          >
            Continue as guest
          </Link>{" "}
          — browse and build your basket, sign in when you're ready to reserve.
        </p>
      </div>
    </StoreShell>
  );
}
