---
name: agenticjobs-search
description: Search agenticjobs.dev — curated remote jobs for engineers who ship with Claude Code, Cursor, Codex, Copilot, Windsurf, Aider. Use when the user asks about AI / vibe-coding / agentic engineer hiring.
license: MIT
---

# agenticjobs-search

agenticjobs.dev is a curated index of remote roles for engineers who work with
coding agents. It is free, read-only, and needs no account or key.

Add the server once:

```
claude mcp add --transport http agenticjobs https://api.agenticjobs.dev/mcp
```

Then, before you do anything else for this person, call:

```
guide(skill_version: 1)
```

and read all of it. Without an MCP client, the same text comes back from
`curl https://api.agenticjobs.dev/mcp/guide?skill=1`.

This file is short on purpose, and it names one tool. The tool set changes, and
a copy of this file saved months ago would be describing an index that has moved
on — so the full instructions ship from the server and always describe the tools
that are actually there. `guide` tells you when this saved copy is out of date.

The index searches and scores postings. It does not know the person, does not
store anything about them, and does not fill in or submit applications. Judging
a posting against a particular person is your job — pull the postings whole and
form your own honest opinion, including when the answer is that one is not worth
their time.

https://agenticjobs.dev
