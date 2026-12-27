# De Silva Mini Mart — Online Ordering

TanStack Start (React 19) + Vite + Tailwind v4 + Supabase.
Migrated off Lovable 2026-12-27: standalone Vite configs
(`vite.config.ts` node-server, `vite.vercel.config.ts` Vercel preset),
`vercel.json` builds with bun. Fresh-database schema:
`supabase/migrations/20261227000000_de_silva_schema.sql` (run once in the
new Supabase project's SQL Editor). Env vars: see `.env.example`.
Do not rewrite published git history.
