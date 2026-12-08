// Thin REST client over the public JSON API at `${API_BASE_URL}/api/*`.
// The MCP layer never talks to D1 directly — it composes calls to this
// adapter so the same auth / rate-limit / caching policy applies as it
// does for browser users.

import { MAX_FETCH, MAX_SEARCH_LIMIT } from "./guide";

export type Job = {
  dedup_hash: string;
  title: string;
  company: string;
  source: string;
  url: string;
  description?: string | null;
  location: string;
  country: string;
  remote_type: string;
  us_only: number;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency?: string | null;
  tags: string;
  ai_tools: string[];
  score: number | null;
  vibe_score: number | null;
  vibe_reason: string | null;
  /** The rubric score as a word: strong | fair | weak | no, or null if unscored. */
  fit: string | null;
  posted_at: string | null;
  scraped_at: string;
};

export type SearchArgs = {
  q?: string;
  source?: string[];
  country?: string[];
  remote_type?: "fully_remote" | "hybrid" | "onsite";
  tools?: string[];
  min_score?: number;
  ids?: string[];
  exclude_ids?: string[];
  limit?: number;
};

const HASH = /^[a-f0-9]{8,32}$/;

function cleanHashes(ids: string[] | undefined, cap: number): string[] {
  return (ids ?? [])
    .map((id) => String(id).trim().toLowerCase())
    .filter((id) => HASH.test(id))
    .slice(0, cap);
}

export function makeClient(baseUrl: string) {
  const get = async <T>(path: string): Promise<T> => {
    const r = await fetch(`${baseUrl}${path}`, { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(`upstream ${r.status} ${path}`);
    return r.json() as Promise<T>;
  };

  return {
    async search(args: SearchArgs): Promise<Job[]> {
      const p = new URLSearchParams();
      const limit = Math.max(1, Math.min(args.limit ?? 50, MAX_SEARCH_LIMIT));
      p.set("limit", String(limit));
      p.set("sort", "vibe");
      if (args.q) p.set("q", args.q);
      args.source?.forEach((s) => p.append("source", s));
      args.country?.forEach((c) => p.append("country", c));
      if (args.remote_type === "fully_remote") p.set("remote_only", "true");
      else if (args.remote_type) p.append("remote", args.remote_type);
      // min_score here means the LLM rubric, which is what the rows are ranked
      // and badged by. It used to be passed straight through to the API's
      // min_score, which filters the old keyword heuristic — so an agent asking
      // for "good fits" got a set chosen on one scale and ordered by another.
      if (args.min_score) p.set("min_vibe_score", String(args.min_score));
      const ids = cleanHashes(args.ids, 200);
      const excluded = cleanHashes(args.exclude_ids, 200);
      if (ids.length) p.set("ids", ids.join(","));
      if (excluded.length) p.set("exclude_ids", excluded.join(","));
      const { jobs } = await get<{ jobs: Job[] }>(`/api/jobs?${p}`);
      if (!args.tools?.length) return jobs;
      const wanted = new Set(args.tools.map((t) => t.toLowerCase()));
      return jobs.filter((j) => (j.ai_tools ?? []).some((t) => wanted.has(t.toLowerCase())));
    },
    /** Whole descriptions for a named handful — one request, not one per id. */
    async fetchMany(ids: string[]): Promise<Job[]> {
      const wanted = cleanHashes(ids, MAX_FETCH);
      if (!wanted.length) return [];
      const p = new URLSearchParams({ ids: wanted.join(","), full: "true", sort: "vibe" });
      const { jobs } = await get<{ jobs: Job[] }>(`/api/jobs?${p}`);
      return jobs ?? [];
    },
    getJob: (hash: string) => get<Job>(`/api/jobs/${encodeURIComponent(hash)}`),
    vibeStats: () => get<unknown>(`/api/vibe-coding/stats`),
    stats: () => get<unknown>(`/api/stats`),
  };
}
