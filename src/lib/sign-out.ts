import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { disableDevicePush } from "@/lib/push";
import { clearPin, lockNow } from "@/lib/pin";

/**
 * Full logout: cached data, device PIN, unlock state and the Supabase session
 * are all cleared, so the next visit needs the password again.
 */
export async function signOutEverything(queryClient?: QueryClient) {
  if (queryClient) {
    await queryClient.cancelQueries();
    queryClient.clear();
  }
  clearPin();
  void disableDevicePush().catch(() => {});
  lockNow();
  await supabase.auth.signOut();
}
