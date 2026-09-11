import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { clearPin, lockNow } from "@/lib/pin";
import { disableNativePush, isNativeApp } from "@/lib/native-push";

/**
 * Full logout: cached data, device PIN, unlock state and the Supabase session
 * are all cleared, so the next visit needs the password again.
 */
export async function signOutEverything(queryClient?: QueryClient) {
  // Native Android: release this device's FCM token while still signed in, so
  // the next account on this phone never receives the previous user's alerts.
  if (isNativeApp()) {
    try {
      await disableNativePush();
    } catch {
      /* offline — the token is cleaned up on the next failed delivery */
    }
  }
  if (queryClient) {
    await queryClient.cancelQueries();
    queryClient.clear();
  }
  clearPin();
  lockNow();
  await supabase.auth.signOut();
}
