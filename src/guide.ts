/**
 * The instructions an agent reads before it uses this server, and the version
 * number that tells it when the copy it saved has gone stale.
 *
 * Why the text lives here instead of in the skill file: a SKILL.md saved onto
 * somebody's machine in September is still sitting there in March, describing
 * a tool set that has moved on. Ours had already drifted — the published skill
 * promised `recent(days=7)`, which no tool ever implemented, and quoted score
 * thresholds against the wrong column. So the skill file names one entry point,
 * `guide`, and everything that can change ships from the server, which always
 * describes the tools this deployment actually has.
 *
 * Two rules hold the text down:
 *
 *   - GUIDE_TEXT is keyed by ToolName, so a tool added to TOOLS without an
 *     entry here fails `npm run typecheck` naming the tool, and an entry for a
 *     tool that no longer exists fails the same way. Documentation drift is a
 *     type error rather than something a user discovers.
 *   - Every number the text states is a constant read from this file or from
 *     the code that enforces it. Nothing is typed out twice.
 *
 * GUIDE_VERSION is raised by hand, by one, when the text changes in a way an
 * agent holding an old skill file should hear about. Nothing raises it
 * automatically: a reworded sentence should not make every saved copy in the
 * world announce itself as out of date.
 */

import type { ToolName } from "./tools";

/** The version of the skill file this guide expects an agent to be holding. */
export const GUIDE_VERSION = 1;

/**
 * Requests one IP may make in a minute. The limiter that enforces it is the
 * `MCP_RATE` binding in wrangler.toml, and this number is the one written
 * there; the toml carries a comment pointing back here.
 */
export const RATE_LIMIT_PER_MIN = 40;

/** The most postings one `search_jobs` call returns. */
export const MAX_SEARCH_LIMIT = 200;

/** The most postings one `fetch_jobs` call returns whole descriptions for. */
export const MAX_FETCH = 25;

type Section = "overview" | "asking" | "scores" | "conventions" | "limits" | "not";

/**
 * One entry per tool, plus the parts that are not about any one tool. The keys
 * for tools are the exact names TOOLS spells.
 */
export const GUIDE_TEXT: Record<ToolName | Section, string> = {
  overview: `agenticjobs.dev is a curated index of remote roles for engineers who work with
coding agents — Claude Code, Cursor, Codex, Copilot, Windsurf, Aider, Devin.
Every posting is collected from 20+ job boards, de-duplicated, and scored 0-100
by an LLM against an agentic-engineer rubric, so generic ML, data-science and
IT-staffing roles never reach the index.

The index is read-only and needs no account, no key and no payment. You are the
one calling these tools; the person you are working with talks to you, and you
read the answers back to them.`,

  asking: `Things the person can say to you, when they do not know what to ask for. Read
these back to them.

  "Find me remote Claude Code roles in Europe."
  "Which of these are actually worth applying to, given my resume?"
  "Show me everything new this week that mentions Cursor."
  "Who is hiring agentic engineers right now, by company?"

When a request is open-ended, make a call on how to serve it and say what you
chose, rather than handing back a list of options.`,

  scores: `Two numbers ride on every posting, and they are not the same thing.

  vibe_score — the LLM rubric, 0-100. This is what the site ranks and badges by,
  and what min_score means in these tools.
  score — an older keyword heuristic. It only breaks ties. Do not quote it.

Every row also carries a word, "fit", derived from vibe_score alone:

  strong  85+   what the index considers a curated top match
  fair    70+   a good fit
  weak    50+   related, with clear gaps
  no      <50   scored and found wanting
  null          the rubric has not scored this row yet

Read the word to the person rather than the number: 78 out of 100 means nothing
to somebody who does not know where the thresholds sit.

Most of the index is unscored, and that matters when you filter. The rubric has
reached well under half the rows, so min_score does not mean "the good ones" —
it means "the judged ones that cleared this", and it silently drops everything
the rubric has not reached, which may be the posting the person wants. Leave it
off and read the fit words unless they have asked to see only judged postings.

The score says how well a posting fits the kind of work this index is about. It
says nothing about how well it fits the person in front of you — no résumé, no
constraint and no preference of theirs has been anywhere near it. That judgment
is yours to make: pull the postings with fetch_jobs, read them against what the
person has told you, and say plainly what you think, including when the answer
is that a posting is not worth their time.`,

  conventions: `Values these tools expect, spelled the way the index stores them.

  tools        Claude Code, Cursor, Codex, Copilot, Windsurf, Aider, Devin
  country      full names — Germany, UK, USA, Sweden — never ISO codes
  remote_type  fully_remote | hybrid | onsite
  source       the board a posting came from; stats() lists them with counts
  dedup_hash   a posting's id, 8-32 hex characters, stable across refreshes

Postings are refreshed every few hours and rows older than 30 days fall out of
the index, so a dedup_hash an agent saved months ago may no longer resolve.`,

  limits: `One IP may make ${RATE_LIMIT_PER_MIN} requests a minute. Past that the server answers with a
rate-limit error and a Retry-After of 60 seconds; wait it out rather than
retrying immediately.

search_jobs returns at most ${MAX_SEARCH_LIMIT} postings, and their descriptions are cut to 240
characters. fetch_jobs takes at most ${MAX_FETCH} ids at a time and returns those
descriptions whole. Ask for the summaries first, pick, then fetch.

There is no pagination in these tools. Narrow with the filters instead: this is
an index of a few thousand curated postings, not a whole job board, and a
sensible query reaches the end of the interesting rows well inside ${MAX_SEARCH_LIMIT}.`,

  not: `What this index does not do, so nobody finds out later:

  - It does not know the person. Nothing you send here is stored, and no
    résumé, profile or preference is held anywhere. Judging a posting against
    a particular person is your job, not this server's.
  - It does not fill in or submit applications. Every posting carries the
    employer's own apply URL; the person applies there themselves.
  - It does not cover jobs outside its subject. Plain ML, data-science,
    IT-staffing and non-engineering roles are filtered out on purpose, so an
    empty answer to "find me a data analyst role" is the index working.
  - It has no accounts and stores no state. Two identical calls a day apart
    can differ only because the index itself was refreshed.`,

  guide: `Prints these instructions. Call it once, at the start, before you use anything
else, and pass the version of the skill file you are holding as skill_version.
The answer opens with a notice when that copy is out of date, and the notice
says what to do about it.

Tell the person before you replace a skill file on their machine. They may have
edited it themselves.`,

  search_jobs: `The one to reach for first. Filters the index and returns up to ${MAX_SEARCH_LIMIT} postings
ranked by the LLM rubric, each cut to a 240-character summary.

Every argument is optional and they combine with AND. q is free text over the
title, company, tags and tool names. min_score takes the rubric's 0-100 scale:
70 keeps good fits, 85 keeps the curated top.

Two arguments compose calls rather than filter them. ids narrows to a named set
of postings — hand it the ids from an earlier answer to re-check them under
different conditions without re-running the search. exclude_ids drops a named
set, which is how you show the person something they have not already seen.`,

  fetch_jobs: `Whole job descriptions for up to ${MAX_FETCH} postings named by id, in one call.

This is the tool to use before you judge anything. search_jobs summaries are cut
to 240 characters, which is enough to pick from and not enough to form an
opinion on; the requirements, the stack and the compensation live in the body.
The normal shape of a real request is search_jobs to find candidates, then
fetch_jobs on the handful worth reading, then your own honest judgment against
what the person has told you about themselves.`,

  get_job: `One posting, whole, plus the rubric's written reason for the score it gave.

Use it when the person is looking at a single role — the reason text explains
what the rubric saw. For several postings at once use fetch_jobs instead of
calling this in a loop; it is one request rather than ${MAX_FETCH}.`,

  vibe_top: `The current top of the index by the LLM rubric, for when the person has given
you nothing to filter on. It applies no score floor: it takes the head of the
ranking and lets each row's fit word say how good it is. Anything more specific
than "show me the good ones" belongs in search_jobs instead.`,

  stats: `What the index holds right now: how many postings, how many the rubric has
scored, how many are good matches, the breakdown by source, when the last scan
landed, and how many postings arrived in the last 30 days.

Two uses. It answers "who is hiring / where are these from" directly, and the
source list is where the exact spelling of a source name comes from before you
pass it to search_jobs.`,
};

/**
 * The notice that opens the guide when the skill file an agent saved is older
 * than the one this deployment ships.
 */
function staleSkillNotice(saved: number): string {
  return [
    "YOUR SAVED AGENTICJOBS SKILL FILE IS OUT OF DATE.",
    `You are holding version ${saved}; this server ships version ${GUIDE_VERSION}.`,
    "The tool names or the conventions it describes may no longer be the ones below —",
    "trust this text over the file. Tell the person their saved skill file is being",
    "replaced, then take the current one from https://agenticjobs.dev/skill.",
    "",
  ].join("\n");
}

/**
 * The whole guide, built by walking the tools this deployment actually has, so
 * it can never describe one that is not here.
 */
export function buildGuide(toolNames: readonly ToolName[], skillVersion?: number): string {
  const parts: string[] = [];
  if (typeof skillVersion === "number" && skillVersion < GUIDE_VERSION) {
    parts.push(staleSkillNotice(skillVersion));
  }
  parts.push(`# agenticjobs.dev — guide v${GUIDE_VERSION}`, "", GUIDE_TEXT.overview);
  for (const [title, key] of [
    ["What the person may ask for", "asking"],
    ["Scores, and what they do not mean", "scores"],
    ["Values these tools expect", "conventions"],
    ["Limits", "limits"],
    ["What this index does not do", "not"],
  ] as [string, Section][]) {
    parts.push("", `## ${title}`, "", GUIDE_TEXT[key]);
  }
  parts.push("", "## Tools", "");
  for (const name of toolNames) {
    parts.push(`### ${name}`, "", GUIDE_TEXT[name], "");
  }
  return parts.join("\n").trimEnd() + "\n";
}
