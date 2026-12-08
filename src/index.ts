// MCP server (Streamable HTTP transport, MCP 2025-06-18).
// Entry: handles POST /mcp JSON-RPC + GET /mcp SSE / status.
//
// The protocol surface we implement is intentionally small:
//   initialize · tools/list · tools/call · ping
// Resources, prompts, sampling — out of scope for v1.

import { makeClient } from "./api";
import { TOOLS, callTool } from "./tools";
import { GUIDE_VERSION, buildGuide } from "./guide";

type RateLimiter = { limit: (opts: { key: string }) => Promise<{ success: boolean }> };
type Env = { API_BASE_URL: string; MCP_RATE?: RateLimiter };

const PROTOCOL_VERSION = "2025-06-18";
const SERVER_INFO = { name: "agenticjobs", version: "0.1.0" };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, MCP-Session-Id",
} as const;

function rpc(id: unknown, result?: unknown, error?: { code: number; message: string }) {
  const body = error ? { jsonrpc: "2.0", id, error } : { jsonrpc: "2.0", id, result };
  return new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json", ...CORS },
  });
}

async function handleRpc(env: Env, req: any) {
  const client = makeClient(env.API_BASE_URL);
  const { id, method, params } = req ?? {};
  try {
    if (method === "initialize") {
      return rpc(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
      });
    }
    if (method === "ping") return rpc(id, {});
    if (method === "notifications/initialized") return new Response(null, { status: 202, headers: CORS });
    if (method === "tools/list") return rpc(id, { tools: TOOLS });
    if (method === "tools/call") {
      const result = await callTool(client, params?.name, params?.arguments);
      return rpc(id, result);
    }
    return rpc(id, undefined, { code: -32601, message: `method not found: ${method}` });
  } catch (e) {
    return rpc(id, undefined, { code: -32000, message: e instanceof Error ? e.message : String(e) });
  }
}

async function rateLimited(env: Env, req: Request): Promise<Response | null> {
  if (!env.MCP_RATE) return null;
  const key = req.headers.get("cf-connecting-ip") || "anon";
  try {
    const { success } = await env.MCP_RATE.limit({ key });
    if (success) return null;
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32099, message: "Rate limited. Try again in a minute." },
      }),
      { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "60", ...CORS } },
    );
  } catch {
    return null;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    const blocked = await rateLimited(env, req);
    if (blocked) return blocked;

    // The same instructions the `guide` tool prints, over plain HTTP, for an
    // agent working through curl rather than through MCP. The skill file names
    // this URL, so it has to keep working under that name.
    if (req.method === "GET" && (url.pathname === "/mcp/guide" || url.pathname === "/guide")) {
      const asked = Number(url.searchParams.get("skill"));
      const text = buildGuide(
        TOOLS.map((t) => t.name),
        Number.isFinite(asked) ? asked : undefined,
      );
      return new Response(text, {
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300", ...CORS },
      });
    }

    // Friendly landing for humans / probes — describes the endpoint.
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/mcp")) {
      return new Response(JSON.stringify({
        name: SERVER_INFO.name,
        version: SERVER_INFO.version,
        protocol: PROTOCOL_VERSION,
        transport: "streamable-http",
        endpoint: `${url.origin}${url.pathname}`,
        tools: TOOLS.map((t) => t.name),
        guide: `${url.origin}/mcp/guide`,
        guide_version: GUIDE_VERSION,
        docs: "https://agenticjobs.dev/mcp",
      }, null, 2), { headers: { "Content-Type": "application/json", ...CORS } });
    }

    if (req.method === "POST") {
      const body = await req.json().catch(() => null);
      if (Array.isArray(body)) {
        const out = await Promise.all(body.map((r) => handleRpc(env, r).then((res) => res.json())));
        return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", ...CORS } });
      }
      return handleRpc(env, body);
    }
    return new Response("method not allowed", { status: 405, headers: CORS });
  },
};
