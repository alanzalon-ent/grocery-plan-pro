import { queryOptions } from "@tanstack/react-query";
import { getAdminSession } from "@/lib/admin.functions";

/**
 * Single shared cache entry for the viewer's operations role.
 *
 * Previously the header, the staff guard and the admin shell each used a
 * slightly different query key, so one navigation could trigger three
 * identical role lookups. One key + one stale window deduplicates them without
 * weakening the guards: the server still authorises every operational action,
 * and signing out clears the cache with the rest of the client state.
 */
export const adminSessionQuery = queryOptions({
  queryKey: ["admin-session"],
  queryFn: () => getAdminSession(),
  retry: false,
  staleTime: 5 * 60_000,
  gcTime: 10 * 60_000,
});
