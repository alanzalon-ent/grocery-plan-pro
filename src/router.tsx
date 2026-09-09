import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { BrandSplash } from "./components/store/BrandSplash";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Repeat visits to a screen reuse what was just fetched instead of
        // refiring the same request. Live data (orders, notifications) keeps
        // its own shorter windows and realtime invalidation.
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    // Warm the next screen's code and data as soon as a link is touched or
    // hovered, so tapping it feels instant. Query still owns freshness.
    defaultPreload: "intent",
    defaultPreloadDelay: 40,
    defaultPreloadStaleTime: 0,
    // Only show the branded loader when a transition is genuinely slow;
    // quick navigations keep the current screen instead of flashing a splash.
    defaultPendingMs: 700,
    defaultPendingMinMs: 300,
    defaultPendingComponent: () => <BrandSplash />,
  });

  return router;
};
