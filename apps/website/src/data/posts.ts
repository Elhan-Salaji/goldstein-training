import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'blog'>;

/** Alle Beiträge, neueste zuerst. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog');
  return posts.sort((a, b) => b.data.publishedAt.getTime() - a.data.publishedAt.getTime());
}

export async function latestPosts(count: number): Promise<Post[]> {
  return (await getPosts()).slice(0, count);
}

export function postHref(post: Post): string {
  return `/${post.id}/`;
}

/**
 * Text ohne HTML-Tags. Inline-Tags fallen ohne Leerzeichen weg ("<b>Wort</b>!").
 * Nur für eigene Beitragstexte; übrige spitze Klammern werden entfernt, das
 * Ergebnis landet ohnehin maskiert in Meta-Tags, Karten und im Feed.
 */
export function plainText(html: string): string {
  return html
    .replace(/<\/?(?:a|b|em|i|span|strong)\b[^>]*>/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Auszug wie Avada: die ersten Wörter, dann " [...]". */
export function excerpt(post: Post, words = 20): string {
  const all = plainText(post.body ?? '').split(' ');
  return all.length > words ? `${all.slice(0, words).join(' ')} [...]` : all.join(' ');
}
