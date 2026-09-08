import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, LogOut, ShieldCheck, Smartphone } from "lucide-react";
import { signOutEverything } from "@/lib/sign-out";
import { changeCredentials } from "@/lib/credentials.functions";
import { getAuthStatus } from "@/lib/auth.functions";
import { formatPhMobile } from "@/lib/phone";
import { clearPin, isPinEnabled, isValidPinFormat, setPin } from "@/lib/pin";
import { StoreShell } from "@/components/store/StoreShell";
import { DevicePushCard } from "@/components/store/DevicePushCard";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/account/security")({
  head: () => ({
    meta: [
      { title: "Security | De Silva Mini Mart" },
      {
        name: "description",
        content: "Manage your mobile verification and Quick PIN for the De Silva Mini Mart app.",
      },
      { property: "og:title", content: "Security | De Silva Mini Mart" },
      { property: "og:description", content: "Mobile verification and Quick PIN settings." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SecurityPage,
});

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function SecurityPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["auth-status"], queryFn: () => getAuthStatus() });
  const status = data?.status;

  const [enabled, setEnabled] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [pin, setPinValue] = React.useState("");
  const [pin2, setPin2] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => setEnabled(isPinEnabled()), []);

  const save = async (event: React.FormEvent) => {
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
      setEnabled(true);
      setEditing(false);
      setPinValue("");
      setPin2("");
      toast.success("Quick PIN saved for this device.");
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    clearPin();
    setEnabled(false);
    toast.success("Quick PIN removed from this device.");
  };

  const signOut = async () => {
    await signOutEverything(queryClient);
    navigate({ to: "/login", search: { redirect: "", mode: "signin" }, replace: true });
  };

  return (
    <StoreShell>
      <div className="mx-auto max-w-2xl px-3 py-4">
        <h1 className="px-1 font-display text-xl font-700 text-primary">Security</h1>

        <div className="mt-3 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          <div className="flex items-center gap-3 px-4 py-3.5">
            <Smartphone className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Mobile number</span>
              <span className="block text-xs text-muted-foreground">
                {formatPhMobile(status?.mobile) || "Not set"}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <KeyRound className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Quick PIN</span>
              <span className="block text-xs text-muted-foreground">
                Unlocks this device only — it never replaces mobile verification.
              </span>
            </span>
            <Badge
              className={
                enabled ? "bg-highlight text-highlight-foreground" : "bg-secondary text-secondary-foreground"
              }
            >
              {enabled ? "Enabled" : "Not set"}
            </Badge>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Last full verification</span>
              <span className="block text-xs text-muted-foreground">
                {formatDate(status?.last_full_auth_at ?? null)}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5">
            <ShieldCheck className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">Verification valid until</span>
              <span className="block text-xs text-muted-foreground">
                {formatDate(status?.expires_at ?? null)}
                {status && !status.valid ? " — verify your mobile number again" : ""}
              </span>
            </span>
          </div>
          <button
            type="button"
            onClick={signOut}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left text-sm font-medium text-destructive hover:bg-accent/50"
          >
            <LogOut className="size-4" /> Sign out
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-border bg-card p-4">
          {editing ? (
            <form className="space-y-4" onSubmit={save}>
              <div>
                <Label htmlFor="s-pin">{enabled ? "New PIN" : "Create PIN"}</Label>
                <Input
                  id="s-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPinValue(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              <div>
                <Label htmlFor="s-pin2">Confirm PIN</Label>
                <Input
                  id="s-pin2"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin2}
                  onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" className="rounded-full" disabled={busy}>
                  {busy ? "Saving…" : "Save PIN"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button className="rounded-full" onClick={() => setEditing(true)}>
                {enabled ? "Change Quick PIN" : "Set up Quick PIN"}
              </Button>
              {enabled && (
                <Button variant="outline" className="rounded-full" onClick={remove}>
                  Remove Quick PIN
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="mt-4">
          <DevicePushCard />
        </div>

        <CredentialsCard />
      </div>

    </StoreShell>
  );
}

function CredentialsCard() {
  const [form, setForm] = React.useState({ current: "", identifier: "", password: "" });
  const [busy, setBusy] = React.useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.current) {
      toast.error("Enter your current password.");
      return;
    }
    if (!form.identifier.trim() && !form.password) {
      toast.error("Enter a new mobile number/email or a new password.");
      return;
    }
    if (form.password && form.password.length < 8) {
      toast.error("Your new password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      const result = await changeCredentials({
        data: {
          current_password: form.current,
          ...(form.identifier.trim() ? { new_identifier: form.identifier.trim() } : {}),
          ...(form.password ? { new_password: form.password } : {}),
        },
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setForm({ current: "", identifier: "", password: "" });
      toast.success("Your sign-in details were updated.");
    } catch {
      toast.error("Could not update your credentials.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4 rounded-2xl border border-border bg-card p-4">
      <h2 className="text-sm font-medium">Change sign-in details</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Update the mobile number or email you log in with, your password, or both.
      </p>
      <form className="mt-4 space-y-4" onSubmit={submit}>
        <div>
          <Label htmlFor="c-current">Current password</Label>
          <Input
            id="c-current"
            type="password"
            autoComplete="current-password"
            value={form.current}
            onChange={(e) => setForm({ ...form, current: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="c-id">New mobile number or email (optional)</Label>
          <Input
            id="c-id"
            autoComplete="username"
            value={form.identifier}
            onChange={(e) => setForm({ ...form, identifier: e.target.value })}
            placeholder="09171234567"
          />
        </div>
        <div>
          <Label htmlFor="c-pass">New password (optional)</Label>
          <Input
            id="c-pass"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>
        <Button type="submit" className="rounded-full" disabled={busy}>
          {busy ? "Saving…" : "Update sign-in details"}
        </Button>
      </form>
    </div>
  );
}

