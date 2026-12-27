import * as React from "react";
import { SITE_URL } from "@/lib/brand";
import { toast } from "sonner";
import { Check, Copy, Share2 } from "lucide-react";
import { LOGO_URL } from "@/lib/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const SHARE_URL =
  typeof window !== "undefined" ? window.location.origin : SITE_URL;
const SHARE_TITLE = "De Silva Mini Mart – Online Ordering";
const SHARE_TEXT =
  "Order your daily groceries online from De Silva Mini Mart and pick them up at the store. Give it a try:";

export function InviteFriends() {
  const [copied, setCopied] = React.useState(false);

  const handleShare = async () => {
    const nav = typeof navigator !== "undefined" ? navigator : undefined;
    if (nav && typeof nav.share === "function") {
      try {
        await nav.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: SHARE_URL });
        return;
      } catch (err) {
        // If the user cancelled, silently return; otherwise fall through to copy.
        if (err instanceof DOMException && err.name === "AbortError") return;
        // fall through to copy fallback
      }
    }
    await copyLink();
  };

  const copyLink = async () => {
    const nav = typeof navigator !== "undefined" ? navigator : undefined;
    try {
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
        await nav.clipboard.writeText(SHARE_URL);
      } else {
        // Legacy fallback for older browsers
        const el = document.createElement("textarea");
        el.value = SHARE_URL;
        el.setAttribute("readonly", "");
        el.style.position = "absolute";
        el.style.left = "-9999px";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopied(true);
      toast.success("App link copied!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Could not copy the link. Long-press the field to copy it manually.");
    }
  };

  return (
    <section
      aria-label="Invite friends"
      className="rounded-2xl border border-border bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-center gap-3">
        <img
          src={LOGO_URL}
          alt=""
          aria-hidden="true"
          className="size-10 shrink-0 rounded-full object-contain"
        />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 font-display text-base font-700 text-primary">
            <Share2 className="size-4 text-highlight" />
            Invite friends
          </h2>
          <p className="text-xs text-muted-foreground">
            Share the app so friends can order groceries online too.
          </p>
        </div>
      </div>

      <div className="mt-3">
        <label htmlFor="invite-link" className="sr-only">
          App invite link
        </label>
        <Input
          id="invite-link"
          readOnly
          value={SHARE_URL}
          onFocus={(e) => e.currentTarget.select()}
          className="select-all"
          aria-describedby="invite-link-help"
        />
        <p id="invite-link-help" className="mt-1 text-xs text-muted-foreground">
          This is the link that will be shared.
        </p>
      </div>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <Button
          type="button"
          onClick={handleShare}
          className="h-11 flex-1 rounded-full"
          aria-label="Share app link"
        >
          <Share2 className="size-4" />
          Share app
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={copyLink}
          className="h-11 flex-1 rounded-full"
          aria-label="Copy app link"
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
    </section>
  );
}
