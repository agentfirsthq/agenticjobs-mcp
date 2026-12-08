# AgenticJobs MCP server: remote AI engineering jobs for Claude Code, Cursor and Codex

An MCP server that lets an AI agent search [AgenticJobs.dev](https://agenticjobs.dev), a free index of remote and
hybrid software jobs that name AI coding tools such as Claude Code, Cursor, Codex and GitHub Copilot. Postings are
collected from about 20 job boards, de-duplicated and scored by an LLM for remote-fit and AI-tool use. Ask your
agent "find me remote Claude Code jobs in Europe" and it queries the index directly.

- Endpoint: `https://api.agenticjobs.dev/mcp` (Streamable HTTP, MCP 2025-06-18)
- No account, no API key, read-only
- Listed in the official MCP Registry as `dev.agenticjobs/agenticjobs`
- Runs as a single Cloudflare Worker; this repository is its source

## Install

**Claude Code**

```bash
claude mcp add --transport http agenticjobs https://api.agenticjobs.dev/mcp
```

**Cursor** (`~/.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "agenticjobs": { "url": "https://api.agenticjobs.dev/mcp" }
  }
}
```

**VS Code / GitHub Copilot** (`.vscode/mcp.json`)

```json
{
  "servers": {
    "agenticjobs": { "type": "http", "url": "https://api.agenticjobs.dev/mcp" }
  }
}
```

**Codex CLI** (`~/.codex/config.toml`)

```toml
[mcp_servers.agenticjobs]
url = "https://api.agenticjobs.dev/mcp"
```

Any other MCP client that speaks Streamable HTTP works with the same URL.

## Tools

| Tool | What it does |
| --- | --- |
| `guide` | How to use the server: what the index holds, what the scores mean, what it will not do. Agents call it first. |
| `search_jobs` | Filter by free text, country, remote type (`fully_remote`, `hybrid`, `onsite`), AI tool and minimum LLM score. |
| `fetch_jobs` | Full descriptions for up to 25 postings by id, so the agent can judge them properly. |
| `get_job` | One posting with its full description and the reason behind its score. |
| `vibe_top` | Top roles by AI-coding fit when no filters are given. |
| `stats` | Totals, good matches, counts by source and when the index was last refreshed. |

Example prompts:

- "Find fully remote jobs that mention Claude Code, score 70 or higher."
- "Which companies in Germany or Poland hire engineers who use Cursor?"
- "Show me the top agentic engineering roles I haven't seen yet."

Scores: 70 is a good fit, 85 is the curated top. The index does not know who you are, stores nothing about you
and never applies for jobs on your behalf.

## Agent skill

[`skills/agenticjobs-search/SKILL.md`](skills/agenticjobs-search/SKILL.md) is an
[Agent Skill](https://agentskills.io) for Claude Code, Codex, Cursor and other hosts that read `SKILL.md`. Copy the
folder into `~/.claude/skills/` (or your host's skills directory). It adds the server and points the agent to the
`guide` tool, so the instructions always match the live tool set.

Without an MCP client the same guide is plain text:

```bash
curl https://api.agenticjobs.dev/mcp/guide?skill=1
```

## Limits

One IP may make 40 requests a minute; past that the server returns a rate-limit error with `Retry-After: 60`.

## Run it yourself

```bash
npm install
API_BASE_URL=https://api.agenticjobs.dev npx wrangler dev
curl -X POST http://localhost:8787/mcp \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

`npm run typecheck` and `npm run check` (tool schemas against the guide) run before every deploy. The worker is
stateless: each call goes to the AgenticJobs REST API at `API_BASE_URL`. To deploy under your own domain, change
`routes` in `wrangler.toml`.

## Links

- Job board: https://agenticjobs.dev
- MCP setup page: https://agenticjobs.dev/mcp
- Share of job postings that name AI coding tools, last 30 days: https://agenticjobs.dev/stats
- Self-hosted job aggregator with its own MCP server: [agentfirsthq/jobtrawl](https://github.com/agentfirsthq/jobtrawl)

## License

MIT
