/**
 * Copyable, spec-compliant MVP Profile 0.3 remediation snippets keyed by
 * official conformance check code (zero secrets, safe for direct copy-paste).
 */

export interface AuditFixRecipe {
  readonly fileName: string;
  readonly summary: string;
  readonly snippet: string;
}

function safeOriginHost(targetUrl?: string): string {
  if (!targetUrl) return "your-site.example.dev";
  try {
    const h = new URL(targetUrl).hostname;
    if (
      !h ||
      /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/i.test(h) ||
      h.endsWith(".local")
    ) {
      return "your-site.example.dev";
    }
    return h;
  } catch {
    return "your-site.example.dev";
  }
}

export function getAuditFixRecipe(code: string, targetUrl?: string): AuditFixRecipe | null {
  const host = safeOriginHost(targetUrl);
  const slug = host
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || "my_site";

  switch (code) {
    case "S1":
    case "S2":
      return {
        fileName: "deployment-checklist.txt",
        summary: "Serve your site and manifest over a public HTTPS origin.",
        snippet: `# Publish your static folder over HTTPS (GitHub Pages / Cloudflare Pages / Netlify)
# Verify public reachability:
curl -I https://${host}/agent-manifest.json`,
      };

    case "M1":
      return {
        fileName: "agent-manifest.json",
        summary: "Publish a valid JSON agent manifest at your site root.",
        snippet: JSON.stringify(
          {
            version: "0.3",
            name: slug,
            description: "Open Agentic Web MVP Profile 0.3 site manifest.",
            networks: [
              {
                name: slug,
                hocon: `./${slug}.network.json`,
                front_man: "site_coordinator",
              },
            ],
            llm_router: {
              base_url: "https://api.otari.ai/api/v1",
              byok_router: "https://api.otari.ai/api/v1",
            },
            peer_policy: { mode: "closed" },
          },
          null,
          2,
        ),
      };

    case "M2":
    case "N2":
      return {
        fileName: "_headers (Cloudflare Pages / Netlify)",
        summary: "Enable CORS so peer browsers can fetch your manifest and network JSON.",
        snippet: `/*.json
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: GET, HEAD, OPTIONS
  Content-Type: application/json; charset=utf-8

/**/*.json
  Access-Control-Allow-Origin: *`,
      };

    case "M3":
      return {
        fileName: "agent-manifest.json (networks)",
        summary: "Declare at least one valid network object with name, hocon, and front_man.",
        snippet: JSON.stringify(
          {
            networks: [
              {
                name: slug,
                hocon: `./${slug}.network.json`,
                front_man: "site_coordinator",
              },
            ],
          },
          null,
          2,
        ),
      };

    case "M4":
      return {
        fileName: "agent-manifest.json (llm_router)",
        summary: "Replace local placeholder routers (like browser://local) with a public HTTPS endpoint.",
        snippet: JSON.stringify(
          {
            llm_router: {
              base_url: "https://api.otari.ai/api/v1",
              byok_router: "https://api.otari.ai/api/v1",
              mock: false,
              publisher_funded: false,
            },
          },
          null,
          2,
        ),
      };

    case "M5":
      return {
        fileName: "agent-manifest.json (peer_policy)",
        summary: "Declare an explicit peer_policy mode (closed, allowlist, or open).",
        snippet: JSON.stringify(
          {
            peer_policy: {
              mode: "allowlist",
            },
            allowed_peers: ["https://trusted-peer.example.dev"],
          },
          null,
          2,
        ),
      };

    case "L1":
      return {
        fileName: "links.json",
        summary: "Provide a valid JSON links registry mapping partner network names to HTTPS URLs.",
        snippet: JSON.stringify(
          {
            version: 1,
            networks: {
              [slug]: {},
            },
          },
          null,
          2,
        ),
      };

    case "N1":
    case "N3":
    case "N4":
      return {
        fileName: `${slug}.network.json`,
        summary: "Publish a pure resolved JSON network definition with unique tools[] entries.",
        snippet: JSON.stringify(
          {
            llm_config: { model_name: "default" },
            tools: [
              {
                name: "site_coordinator",
                function: {
                  description: "Front-man coordinator agent.",
                  parameters: { type: "object", properties: {} },
                },
                instructions: "Answer visitor questions using your grounded site tools.",
                allow: { to_downstream: { sly_data: ["session_topic"] } },
                tools: ["website_inspect_status"],
              },
              {
                name: "website_inspect_status",
                toolbox: "website_inspect_status",
              },
            ],
          },
          null,
          2,
        ),
      };

    case "N5":
    case "N6":
    case "N7":
    case "N8":
    case "N9":
      return {
        fileName: `${slug}.network.json (tool entry)`,
        summary: "Ensure every referenced agent/tool name resolves uniquely in tools[] or links.json.",
        snippet: JSON.stringify(
          {
            name: "site_coordinator",
            tools: ["specialist_agent", "website_inspect_status"],
            allow: {
              to_downstream: {
                sly_data: ["session_topic", "requested_item_id"],
              },
            },
          },
          null,
          2,
        ),
      };

    case "N10":
      return {
        fileName: "agent-manifest.json & network.json",
        summary: "Attach at least one grounded website_* action module and matching toolbox entry.",
        snippet: `// 1) agent-manifest.json
${JSON.stringify(
  {
    actions: {
      module: "./site-actions.js",
      bridge: "./bridge/action-bridge.html",
      agentTools: ["inspect_status"],
    },
  },
  null,
  2,
)}

// 2) ${slug}.network.json (inside tools[])
${JSON.stringify(
  [
    {
      name: "site_coordinator",
      tools: ["website_inspect_status"],
    },
    {
      name: "website_inspect_status",
      toolbox: "website_inspect_status",
    },
  ],
  null,
  2,
)}`,
      };

    case "N11":
      return {
        fileName: `${slug}.network.json (sly_data)`,
        summary: "Use explicit arrays (never \"*\" or true) in both to_downstream and from_downstream; [] enforces deny-by-default.",
        snippet: JSON.stringify(
          {
            allow: {
              to_downstream: {
                sly_data: ["selected_peer_id", "last_audit_summary"],
              },
              from_downstream: {
                sly_data: ["manifest_verdict", "risk_flags"],
              },
            },
          },
          null,
          2,
        ),
      };

    case "N12":
      return {
        fileName: `${slug}.network.json`,
        summary: "Resolve all ${...} template substitutions to static JSON values before publishing.",
        snippet: JSON.stringify(
          {
            llm_info: { model_name: "default" },
            metadata: { environment: "production" },
          },
          null,
          2,
        ),
      };

    case "F1":
      return {
        fileName: "security-fix.txt",
        summary: "Remove embedded API keys or tokens from public files; collect keys via browser BYOK input.",
        snippet: `# 1. Rotate the exposed key immediately in your provider dashboard.
# 2. Remove it from src/ and public/ and keep .env* in .gitignore.
# 3. Prefer sessionStorage/in-memory storage for visitor BYOK keys on shared origins (e.g. github.io).`,
      };

    default:
      return null;
  }
}
