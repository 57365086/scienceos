// Unified external course provider interface (PART 5).
// Platform access is decoupled from ScienceOS business logic.

export interface ProviderVideo {
  page: number;
  title: string | null;
  cid: string | null;
  duration_seconds: number | null;
}

export interface ProviderMetadata {
  provider: string;
  /** Canonical platform id (e.g. BV id). */
  external_id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  author: string | null;
  total_pages: number;
  embed_allowed: boolean;
  videos: ProviderVideo[];
  raw: unknown;
}

export interface CourseProvider {
  id: string;
  name: string;
  /** Resolve a user URL (following short-link redirects) to a canonical external id + optional page. */
  resolve(url: string): Promise<{ external_id: string; page?: number } | null>;
  /** Fetch allowed public metadata from the platform. Throws on failure. */
  fetchMetadata(external_id: string): Promise<ProviderMetadata>;
  /** Build the official embedded-player URL for a page (1-based). */
  buildEmbedUrl(external_id: string, page: number): string;
}
