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

/** Auszug wie Avada: die ersten Wörter, dann " [...]". */
export function excerpt(post: Post, words = 20): string {
  const all = post.data.excerpt.split(/\s+/);
  return all.length > words ? `${all.slice(0, words).join(' ')} [...]` : all.join(' ');
}
