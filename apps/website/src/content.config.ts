import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * Blogbeiträge als Inhaltssammlung (ADR 0010). Später kommen sie beim Build
 * aus der API, die Felder bleiben gleich. Der Dateiname ist der Slug und damit
 * die URL wie bei WordPress (ohne Präfix).
 */
const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    /** Auszug als reiner Text wie in WordPress. Karten zeigen davon 20 Wörter. */
    excerpt: z.string(),
    /** Seitentitel, falls er vom angezeigten Titel abweicht (Yoast ersetzt „“ durch ""). */
    seoTitle: z.string().optional(),
    publishedAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
    image: z.object({ src: z.string(), width: z.number(), height: z.number() }),
    /** Slugs aus src/data/blog-taxonomy.ts */
    categories: z.array(z.string()),
    tags: z.array(z.string()),
    /** GUID aus dem WordPress-Feed, damit Feed-Reader den Beitrag nicht doppelt zeigen. */
    guid: z.string().optional(),
  }),
});

export const collections = { blog };
