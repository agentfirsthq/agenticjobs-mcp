// MCP tool definitions + handlers. Each tool maps 1:1 to a small REST
// call via the api client. Schemas are minimal JSON Schema — the MCP
// host (Claude / Cursor / Cline) renders these as the UI when the user
// invokes a tool.
//
// Adding a tool here means adding its entry to GUIDE_TEXT in ./guide.ts.
// That is not a convention anybody has to remember: GUIDE_TEXT is keyed by
// ToolName below, so a tool without an entry fails `npm run typecheck`.

import type { Job, SearchArgs } from "./api";
import { MAX_FETCH, MAX_SEARCH_LIMIT, buildGuide } from "./guide";

type Client = ReturnType<typeof import("./api").makeClient>;

export const TOOLS = [
  {
    name: "guide",
    description: "How to use this server: what the index holds, what the scores mean, what it will not do. Call this first, before any other tool.",
    inputSchema: {
      type: "object",
      properties: {
        skill_version: { type: "integer", description: "The version of the agenticjobs skill file you have saved, if you have one." },
      },
    },
  },
  {
    name: "search_jobs",
    description: "Filter the agenticjobs.dev index by free-text and structured constraints. Returns up to `limit` rows sorted by vibe-coding fit, each description cut to 240 characters. The strongest single tool — call this first.",
    inputSchema: {
      type: "object",
      properties: {
        q:           { type: "string",  description: "Free-text — matches title, company, tags, AI-tool names." },
        source:      { type: "array",   items: { type: "string" } },
        country:     { type: "array",   items: { type: "string" }, description: "Full country names (Germany, UK, USA), not ISO codes." },
        remote_type: { type: "string",  enum: ["fully_remote","hybrid","onsite"] },
        tools:       { type: "array",   items: { type: "string" }, description: "Restrict to jobs mentioning these AI-coding tools (e.g. Claude Code, Cursor, Codex)." },
        min_score:   { type: "integer", minimum: 0, maximum: 100, description: "Minimum LLM rubric score: 70 is a good fit, 85 the curated top." },
        ids:         { type: "array",   items: { type: "string" }, description: "Narrow to these postings — pass ids from an earlier answer to re-check them under new conditions." },
        exclude_ids: { type: "array",   items: { type: "string" }, description: "Drop these postings — pass ids the person has already been shown." },
        limit:       { type: "integer", minimum: 1, maximum: MAX_SEARCH_LIMIT, default: 50 },
      },
    },
  },
  {
    name: "fetch_jobs",
    description: `Whole job descriptions for up to ${MAX_FETCH} postings named by id, in one call. Use this before judging anything — search_jobs summaries are too short to form an opinion on.`,
    inputSchema: {
      type: "object",
      properties: {
        ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MAX_FETCH, description: "dedup_hash values from an earlier search." },
      },
      required: ["ids"],
    },
  },
  {
    name: "get_job",
    description: "Single job with the full description and the LLM scoring reason.",
    inputSchema: {
      type: "object",
      properties: { dedup_hash: { type: "string" } },
      required: ["dedup_hash"],
    },
  },
  {
    name: "vibe_top",
    description: "Top N roles by vibe-coding fit — use when the user just wants the best matches without supplying filters.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
    },
  },
  {
    name: "stats",
    description: "Aggregate counts: total, good-matches, by source, plus when the index was last refreshed.",
    inputSchema: { type: "object", properties: {} },
  },
] as const;

export type ToolName = (typeof TOOLS)[number]["name"];

const TOOL_NAMES = TOOLS.map((t) => t.name);

/** How much of one description a batch fetch prints, and a single lookup. */
const FETCH_DESC_CAP = 4000;
const SINGLE_DESC_CAP = 12000;

function summarise(j: Job): string {
  const sal =
    j.salary_min || j.salary_max
      ? ` · $${j.salary_min ?? "?"}-${j.salary_max ?? "?"}${j.salary_currency ?? ""}`
      : "";
  const tools = (j.ai_tools ?? []).slice(0, 4).join(", ");
  // The word first, the number after it: "78/100" needs the thresholds to mean
  // anything, "fair" does not. Only the rubric score is ever printed — falling
  // back to the keyword heuristic here would put a number an agent has been
  // told not to quote in the same place as one it has.
  const fit = j.fit && j.vibe_score !== null ? `${j.fit} (${j.vibe_score}/100)` : "unscored";
  return [
    `• ${j.title} — ${j.company || "—"}${sal}`,
    `  ${j.country || "—"} · ${j.remote_type}${tools ? ` · tools: ${tools}` : ""}`,
    `  fit: ${fit}   id: ${j.dedup_hash}`,
    `  apply: ${j.url}`,
  ].join("\n");
}

/**
 * A posting printed whole, for judging against a person. The body is cut at a
 * cap because a batch of 25 unabridged descriptions is a quarter of a million
 * characters, and an agent that runs out of context mid-judgment has helped
 * nobody. The cut is announced rather than silent: an agent that needs the
 * rest can say so, and get_job hands over one posting with a far higher cap.
 */
function inFull(j: Job, cap: number): string {
  const whole = (j.description ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const desc = whole.length > cap ? `${whole.slice(0, cap)} … [cut at ${cap} characters of ${whole.length}]` : whole;
  const why = j.vibe_reason ? `\nWhy ${j.vibe_score ?? "?"}/100: ${j.vibe_reason}` : "";
  return `${summarise(j)}${why}\n\n${desc || "(no description stored)"}`;
}

function ok(text: string) {
  return { content: [{ type: "text", text }] };
}

function hashesOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v).trim().toLowerCase()).filter((v) => /^[a-f0-9]{8,32}$/.test(v));
}

export async function callTool(client: Client, name: string, args: unknown) {
  switch (name) {
    case "guide": {
      const { skill_version } = (args ?? {}) as { skill_version?: number };
      return ok(buildGuide(TOOL_NAMES, skill_version));
    }
    case "search_jobs": {
      const jobs = await client.search((args ?? {}) as SearchArgs);
      if (!jobs.length) return ok("No jobs match.");
      return ok(`${jobs.length} matches:\n\n${jobs.map(summarise).join("\n\n")}`);
    }
    case "fetch_jobs": {
      const ids = hashesOf((args as { ids?: unknown } | undefined)?.ids);
      if (!ids.length) {
        return ok("fetch_jobs needs at least one posting id. Ids come back with every search_jobs row, on the line beginning \"fit:\".");
      }
      if (ids.length > MAX_FETCH) {
        return ok(`fetch_jobs takes at most ${MAX_FETCH} ids at a time, and ${ids.length} were given. Ask for them in batches.`);
      }
      const jobs = await client.fetchMany(ids);
      if (!jobs.length) {
        return ok("None of those ids are in the index. Postings older than 30 days fall out of it, so an id saved a while ago may no longer resolve.");
      }
      const missing = ids.filter((h) => !jobs.some((j) => j.dedup_hash === h));
      const note = missing.length ? `\n\nNot found (dropped from the index): ${missing.join(", ")}` : "";
      return ok(`${jobs.length} postings, in full:\n\n${jobs.map((j) => inFull(j, FETCH_DESC_CAP)).join("\n\n---\n\n")}${note}`);
    }
    case "get_job": {
      const { dedup_hash } = (args ?? {}) as { dedup_hash: string };
      const j = await client.getJob(dedup_hash);
      return ok(inFull(j, SINGLE_DESC_CAP));
    }
    case "vibe_top": {
      const { limit = 20 } = (args ?? {}) as { limit?: number };
      // No score floor. This used to ask for min_score 70, which on the live
      // index means one posting: the rubric has scored well under a third of
      // the rows, and of those exactly one clears 70. A tool whose whole job is
      // "show me the best ones" has to hand back the best ones it has, so it
      // takes the top of the ranking and lets the fit word say how good they
      // are — including "unscored".
      const jobs = await client.search({ limit });
      return ok(`Top ${jobs.length} by fit:\n\n${jobs.map(summarise).join("\n\n")}`);
    }
    case "stats":
      return ok(JSON.stringify(await client.stats(), null, 2));
    default:
      throw new Error(`unknown tool: ${name}. Call "guide" for the tools this server has.`);
  }
}
