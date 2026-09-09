import { createFileRoute } from "@tanstack/react-router";
import { StoreShell } from "@/components/store/StoreShell";
import { SecurityPanel } from "@/components/store/SecurityPanel";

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

function SecurityPage() {
  return (
    <StoreShell>
      <div className="mx-auto max-w-2xl px-3 py-4">
        <h1 className="px-1 font-display text-xl font-700 text-primary">Security</h1>
        <SecurityPanel />
      </div>
    </StoreShell>
  );
}
