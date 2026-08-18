import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, LogOut, ShieldCheck, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getAuthStatus } from "@/lib/auth.functions";
import { formatPhMobile } from "@/lib/phone";
import { clearPin, isPinEnabled, isValidPinFormat, setPin } from "@/lib/pin";
import { StoreShell } from "@/components/store/StoreShell";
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
    await queryClient.cancelQueries();
    queryClient.clear();
    clearPin();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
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
                  maxLength={6}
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
                  maxLength={6}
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
      </div>
    </StoreShell>
  );
}
