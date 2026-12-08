// Runs the real MCP tool handlers against a stub API client.
//
// What it is guarding: the text an agent actually reads. The handlers decide
// what a posting looks like on the way out — which score is quoted, what an
// unscored row says, where a long description is cut, what a refusal tells the
// agent to do — and none of that is visible to a type checker. The guide's own
// completeness is a type error rather than a check here (GUIDE_TEXT is keyed by
// ToolName), so this only asserts that the built text names every deployed tool.
//
//   node scripts/check-tools.mjs      (or: npm run check)

import { build } from 'esbuild';

const bundled = await build({
  entryPoints: [new URL('../src/tools.ts', import.meta.url).pathname],
  bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'error',
});
const { callTool, TOOLS } = await import(
  'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64')
);

const row = (h, vibe, fit, desc = 'Body '.repeat(1200)) => ({
  dedup_hash: h, title: 'Role ' + h, company: 'Acme', source: 'board', url: 'https://x/' + h,
  description: desc, location: 'Remote', country: 'Germany', remote_type: 'fully_remote',
  us_only: 0, salary_min: null, salary_max: null, tags: 'ai', ai_tools: ['Claude Code'],
  score: 50, vibe_score: vibe, vibe_reason: 'because', fit,
  posted_at: null, scraped_at: '2026-09-08T06:00:00',
});

const client = {
  search: async () => [row('aaaaaaa1', 91, 'strong'), row('aaaaaaa2', null, null)],
  fetchMany: async (ids) => ids.filter((i) => i === 'aaaaaaa1').map((i) => row(i, 91, 'strong')),
  getJob: async (h) => row(h, 91, 'strong', 'Body '.repeat(20000)),
  stats: async () => ({ total: 1 }),
  vibeStats: async () => ({}),
};

const text = async (name, args) => (await callTool(client, name, args)).content[0].text;
let bad = 0;
const check = (name, ok, extra = '') => {
  if (!ok) { bad++; console.log(`FAIL ${name} ${extra}`); } else console.log(`ok   ${name}`);
};

const search = await text('search_jobs', {});
check('search prints the fit word', search.includes('fit: strong (91/100)'));
check('an unscored row says so rather than borrowing the heuristic',
  search.includes('fit: unscored') && !search.includes('50/100'), search);

const fetched = await text('fetch_jobs', { ids: ['aaaaaaa1', 'aaaaaaa9'] });
check('fetch cuts the body at the cap', fetched.includes('[cut at 4000 characters of 5999]'));
check('fetch names the ids it could not find',
  fetched.includes('Not found (dropped from the index): aaaaaaa9'));
check('fetch refuses a bad id list',
  (await text('fetch_jobs', { ids: ['nope'] })).startsWith('fetch_jobs needs at least one'));
const tooMany = Array.from({ length: 26 }, (_, i) => 'b'.repeat(6) + i.toString(16).padStart(2, '0'));
check('fetch refuses past the cap',
  (await text('fetch_jobs', { ids: tooMany })).startsWith('fetch_jobs takes at most 25'));
check('get_job keeps a far bigger body',
  (await text('get_job', { dedup_hash: 'aaaaaaa1' })).includes('[cut at 12000 characters of 99999]'));

check('a stale skill file is told so', (await text('guide', { skill_version: 0 })).includes('OUT OF DATE'));
const guide = await text('guide', { skill_version: 1 });
check('a current skill file gets no stale notice', !guide.includes('OUT OF DATE'));
check('the guide covers every deployed tool', TOOLS.every((t) => guide.includes(`### ${t.name}`)));
check('an unknown tool says where to look',
  await callTool(client, 'nope', {}).then(() => false).catch((e) => String(e).includes('Call "guide"')));

console.log(bad ? `\n${bad} failing` : '\nall green');
process.exit(bad ? 1 : 0);
