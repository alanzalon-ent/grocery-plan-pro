import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getAdminSession } from "@/lib/admin.functions";
import { StoreShell } from "@/components/store/StoreShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Mode = "signin" | "signup" | "forgot";

export const Route = createFileRoute("/account/auth")({
  head: () => ({
    meta: [
      { title: "Sign In or Create Account | De Silva Mini Mart" },
      {
        name: "description",
        content:
          "Sign in or create your De Silva Mini Mart account to reserve groceries for store pickup and track your orders.",
      },
      { property: "og:title", content: "Sign In or Create Account | De Silva Mini Mart" },
      { property: "og:description", content: "Customer accounts for pickup orders and order history." },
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

function AccountAuth() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [mode, setMode] = React.useState<Mode>(search.mode);
  const [form, setForm] = React.useState({ name: "", mobile: "", email: "", password: "" });
  const [busy, setBusy] = React.useState(false);
  const [sent, setSent] = React.useState<null | "confirm" | "reset">(null);

  const destination = safePath(search.redirect || "/account");

  const handle = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: form.email.trim(),
          password: form.password,
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        navigate({ to: await resolveDestination(search.redirect, destination) });
      } else if (mode === "signup") {
        if (!/^(\+?63|0)?9\d{9}$/.test(form.mobile.replace(/[\s-]/g, ""))) {
          toast.error("Enter a valid PH mobile number, e.g. 09171234567.");
          return;
        }
        const { data, error } = await supabase.auth.signUp({
          email: form.email.trim(),
          password: form.password,
          options: {
            emailRedirectTo: window.location.origin + "/account",
            data: {
              full_name: form.name.trim(),
              mobile: form.mobile.replace(/[\s-]/g, ""),
            },
          },
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        if (data.session) {
          navigate({ to: await resolveDestination(search.redirect, destination) });
          return;
        }
        setSent("confirm");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(form.email.trim(), {
          redirectTo: window.location.origin + "/account/reset-password",
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        setSent("reset");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <StoreShell>
      <div className="mx-auto w-full max-w-md px-4 py-14">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          {sent ? (
            <div className="text-center">
              <h1 className="font-display text-2xl font-700 text-primary">Check your email</h1>
              <p className="mt-3 text-sm text-muted-foreground">
                {sent === "confirm"
                  ? "We sent a confirmation link to your email address. Confirm it, then sign in to complete your pickup order."
                  : "We sent a password reset link to your email address."}
              </p>
              <Button
                variant="outline"
                className="mt-6 rounded-full"
                onClick={() => {
                  setSent(null);
                  setMode("signin");
                }}
              >
                Back to sign in
              </Button>
            </div>
          ) : (
            <>
              <h1 className="font-display text-2xl font-700 text-primary">
                {mode === "signin"
                  ? "Sign in"
                  : mode === "signup"
                    ? "Create your account"
                    : "Reset your password"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {mode === "forgot"
                  ? "We'll email you a link to set a new password."
                  : "An account is required to place a pickup order. Browsing stays open to everyone."}
              </p>

              <form className="mt-6 space-y-4" onSubmit={handle}>
                {mode === "signup" && (
                  <>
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
                  </>
                )}
                <div>
                  <Label htmlFor="a-email">Email</Label>
                  <Input
                    id="a-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="you@example.com"
                  />
                </div>
                {mode !== "forgot" && (
                  <div>
                    <Label htmlFor="a-password">Password</Label>
                    <Input
                      id="a-password"
                      type="password"
                      required
                      minLength={8}
                      autoComplete={mode === "signup" ? "new-password" : "current-password"}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                    />
                  </div>
                )}
                <Button type="submit" className="w-full rounded-full" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : mode === "signin"
                      ? "Sign in"
                      : mode === "signup"
                        ? "Create account"
                        : "Send reset link"}
                </Button>
              </form>

              <div className="mt-5 space-y-2 text-center text-sm">
                {mode === "signin" && (
                  <>
                    <button
                      type="button"
                      className="text-primary underline underline-offset-4"
                      onClick={() => setMode("signup")}
                    >
                      Create an account
                    </button>
                    <div>
                      <button
                        type="button"
                        className="text-muted-foreground underline underline-offset-4"
                        onClick={() => setMode("forgot")}
                      >
                        Forgot password?
                      </button>
                    </div>
                  </>
                )}
                {mode !== "signin" && (
                  <button
                    type="button"
                    className="text-primary underline underline-offset-4"
                    onClick={() => setMode("signin")}
                  >
                    I already have an account
                  </button>
                )}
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
