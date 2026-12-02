/**
 * Übergangslösung bis zum Blog (Issue #14): Die Beiträge kommen dann als
 * Inhaltssammlung und später aus der API (ADR 0010).
 */
export interface PostSummary {
  title: string;
  href: string;
  publishedAt: string;
}

const posts: PostSummary[] = [
  {
    title: 'Neujahr, Goldener Start: „Reden ist Silber, Taten sind Gold!“ Aktion!',
    href: '/neujahr-goldener-start-reden-ist-silber-taten-sind-gold-aktion/',
    publishedAt: '2015-05-12',
  },
];

export function latestPosts(count: number): PostSummary[] {
  return [...posts].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, count);
}
