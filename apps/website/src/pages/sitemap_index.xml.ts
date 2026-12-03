/**
 * Gleiche Adresse wie der Yoast-Sitemap-Index, damit die Google Search Console
 * und robots.txt nicht angepasst werden müssen. Verweist auf die eine Sitemap.
 */
import type { APIRoute } from 'astro';
import { site } from '../data/site.ts';

export const GET: APIRoute = () => {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `<sitemap><loc>${site.url}/sitemap.xml</loc></sitemap>`,
    '</sitemapindex>',
  ].join('\n');

  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
