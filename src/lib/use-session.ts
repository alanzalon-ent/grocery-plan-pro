import * as React from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * One shared auth subscription for the whole app.
 *
 * Every screen used to mount its own listener and re-run getSession(), so each
 * navigation restarted with `loading: true` and flashed a loading state even
 * though the session was already known. The snapshot below is cached in module
 * scope, so remounting a component is instant and only one realtime auth
 * listener exists at a time. Freshness is unchanged: Supabase still pushes
 * every auth state change into this store.
 */
type Snapshot = { session: Session | null; loading: boolean };

let snapshot: Snapshot = { session: null, loading: true };
let started = false;
const listeners = new Set<() => void>();

function emit(next: Snapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  supabase.auth.onAuthStateChange((_event, next) => {
    emit({ session: next, loading: false });
  });
  void supabase.auth.getSession().then(({ data }) => {
    emit({ session: data.session ?? null, loading: false });
  });
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const serverSnapshot: Snapshot = { session: null, loading: true };

export function useSession() {
  const state = React.useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => serverSnapshot,
  );

  return { session: state.session, user: state.session?.user ?? null, loading: state.loading };
}
