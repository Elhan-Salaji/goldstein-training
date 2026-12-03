/**
 * RSS-Feed wie WordPress: Titel, Link, Datum, Kategorien und Schlagwörter,
 * Auszug und voller Inhalt. Die alte Adresse /feed/ zeigt per Rewrite in der
 * .htaccess hierher (Issue #16).
 */
import type { APIRoute } from 'astro';
import { categories, tags } from '../data/blog-taxonomy.ts';
import { excerpt, getPosts, postHref } from '../data/posts.ts';
import { site } from '../data/site.ts';

const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Text für XML maskieren, alle Sonderzeichen in einem Durchgang. */
const escape = (text: string): string => text.replace(/[&<>"']/g, (char) => ENTITIES[char] ?? char);

const cdata = (text: string): string => `<![CDATA[${text.replaceAll(']]>', ']]]]><![CDATA[>')}]]>`;

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const lastBuild = posts.reduce(
    (latest, post) => (post.data.updatedAt > latest ? post.data.updatedAt : latest),
    new Date(0),
  );

  const items = posts.map((post) => {
    const link = new URL(postHref(post), site.url).toString();
    const terms = [
      ...post.data.categories.map((slug) => categories[slug] ?? slug),
      ...post.data.tags.map((slug) => tags[slug] ?? slug),
    ];
    return [
      '<item>',
      `<title>${escape(post.data.title)}</title>`,
      `<link>${link}</link>`,
      `<pubDate>${post.data.publishedAt.toUTCString()}</pubDate>`,
      ...terms.map((term) => `<category>${cdata(term)}</category>`),
      post.data.guid
        ? `<guid isPermaLink="false">${escape(post.data.guid)}</guid>`
        : `<guid>${link}</guid>`,
      `<description>${cdata(excerpt(post))}</description>`,
      `<content:encoded>${cdata(post.body ?? '')}</content:encoded>`,
      '</item>',
    ].join('\n');
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">',
    '<channel>',
    `<title>${escape(site.name)}</title>`,
    `<atom:link href="${site.url}/feed/" rel="self" type="application/rss+xml" />`,
    `<link>${site.url}/</link>`,
    '<description>Stuttgart</description>',
    `<lastBuildDate>${lastBuild.toUTCString()}</lastBuildDate>`,
    '<language>de</language>',
    ...items,
    '</channel>',
    '</rss>',
  ].join('\n');

  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
