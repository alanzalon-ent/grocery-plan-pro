import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Order history lives in one place only (/orders). This older account path is
 * kept so existing links and notifications keep working.
 */
export const Route = createFileRoute("/_authenticated/account/orders")({
  beforeLoad: () => {
    throw redirect({ to: "/orders", search: { order: "" }, replace: true });
  },
  component: () => null,
});
