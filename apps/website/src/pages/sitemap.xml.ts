/**
 * Sitemap mit allen Seiten, die live in den Yoast-Sitemaps stehen (ohne die
 * Avada-Demo-Seiten und die Autorenseite, die per 301 weiterleiten).
 * Die alten Teil-Sitemaps leiten in der .htaccess hierher.
 */
import type { APIRoute } from 'astro';
import { categories, tags } from '../data/blog-taxonomy.ts';
import { getPosts, postHref } from '../data/posts.ts';
import { site } from '../data/site.ts';

const PAGES = [
  '/',
  '/uber-mich/',
  '/mein-angebot/',
  '/blog/',
  '/impressum/',
  '/datenschutzerklarung/',
  '/cookie-richtlinie/',
  // Neu für die App (#110), gibt es live noch nicht.
  '/nutzungsbedingungen/',
  // Neu für die App (#111): Löschanleitung für Google Play.
  '/konto-loeschen/',
];

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const used = (slugs: string[], key: 'categories' | 'tags'): string[] =>
    slugs.filter((slug) => posts.some((post) => post.data[key].includes(slug)));

  const entries: { path: string; lastmod?: Date }[] = [
    ...PAGES.map((path) => ({ path })),
    ...posts.map((post) => ({ path: postHref(post), lastmod: post.data.updatedAt })),
    ...used(Object.keys(categories), 'categories').map((slug) => ({ path: `/category/${slug}/` })),
    ...used(Object.keys(tags), 'tags').map((slug) => ({ path: `/tag/${slug}/` })),
  ];

  const urls = entries.map(({ path, lastmod }) =>
    [
      '<url>',
      `<loc>${new URL(path, site.url).toString()}</loc>`,
      lastmod ? `<lastmod>${lastmod.toISOString()}</lastmod>` : '',
      '</url>',
    ].join(''),
  );

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
  ].join('\n');

  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
