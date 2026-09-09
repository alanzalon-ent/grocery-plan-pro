import { createFileRoute } from "@tanstack/react-router";
import { SecurityPanel } from "@/components/store/SecurityPanel";

export const Route = createFileRoute("/_authenticated/admin/security")({
  head: () => ({
    meta: [
      { title: "Security | De Silva Mini Mart" },
      { name: "description", content: "Password and Quick PIN settings for store staff." },
      { property: "og:title", content: "Security | De Silva Mini Mart" },
      { property: "og:description", content: "Password and Quick PIN settings for store staff." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: OperationsSecurity,
});

/** Staff-safe security screen: same personal controls, inside the operations shell. */
function OperationsSecurity() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="font-display text-xl font-700 text-primary">Security</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Your password and the Quick PIN for this device.
      </p>
      <SecurityPanel showPush={false} />
    </div>
  );
}
