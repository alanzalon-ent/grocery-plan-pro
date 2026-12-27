import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

const BASE_URL =
  process.env["SITE_URL"] ??
  process.env["VITE_SITE_URL"] ??
  "https://de-silva-mini-mart.vercel.app";

interface SitemapEntry {
  path: string;
  lastmod?: string | undefined;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never" | undefined;
  priority?: string | undefined;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        // Static public, indexable storefront pages.
        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "weekly", priority: "1.0" },
          { path: "/about", changefreq: "monthly", priority: "0.5" },
          { path: "/shop", changefreq: "weekly", priority: "0.9" },
        ];

        // Dynamic product pages — one entry per product slug.
        const { getPublicClient } = await import("@/lib/supabase-public.server");
        const supabase = getPublicClient();
        const { data: products } = await supabase
          .from("products")
          .select("slug, updated_at")
          .order("name")
          .limit(500);

        for (const p of products ?? []) {
          const entry: SitemapEntry = {
            path: `/product/${p.slug}`,
            changefreq: "weekly",
            priority: "0.7",
          };
          if (p.updated_at) {
            entry.lastmod = new Date(p.updated_at).toISOString().split("T")[0];
          }
          entries.push(entry);
        }

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
