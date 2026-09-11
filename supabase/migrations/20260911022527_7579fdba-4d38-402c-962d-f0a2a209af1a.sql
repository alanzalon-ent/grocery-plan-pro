CREATE TABLE public.native_push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  platform text NOT NULL DEFAULT 'android',
  device_label text,
  is_active boolean NOT NULL DEFAULT true,
  last_success_at timestamptz,
  failure_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.native_push_tokens TO authenticated;
GRANT ALL ON public.native_push_tokens TO service_role;

ALTER TABLE public.native_push_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY native_push_select_own ON public.native_push_tokens
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY native_push_insert_own ON public.native_push_tokens
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY native_push_update_own ON public.native_push_tokens
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY native_push_delete_own ON public.native_push_tokens
  FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE INDEX native_push_tokens_user_idx ON public.native_push_tokens (user_id) WHERE is_active;

CREATE TRIGGER native_push_tokens_updated_at
  BEFORE UPDATE ON public.native_push_tokens
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.push_deliveries ALTER COLUMN subscription_id DROP NOT NULL;
ALTER TABLE public.push_deliveries ADD COLUMN native_token_id uuid REFERENCES public.native_push_tokens(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX push_deliveries_native_unique ON public.push_deliveries (notification_id, native_token_id) WHERE native_token_id IS NOT NULL;