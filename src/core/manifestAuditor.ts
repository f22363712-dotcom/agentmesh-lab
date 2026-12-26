/**
 * Browser-native Open Agentic Web MVP Profile 0.3 conformance auditor.
 * Implements S1-S2, M1-M5, L1, N1-N12, and F1 checks with strict HTTPS +
 * SSRF/private-IP guards, CORS checks, and latency measurements.
 */

import { scanSecrets } from "./secretGuard";

export type CheckStatus = "PASS" | "WARN" | "FAIL" | "SKIP";

export interface AuditCheckResult {
  readonly code: string;
  readonly id: string;
  readonly spec: string;
  readonly status: CheckStatus;
  readonly summary: string;
  readonly evidence: string;
  readonly fixHint?: string;
}

export interface AuditMetrics {
  readonly manifestMs: number | null;
  readonly networkMs: number | null;
  readonly linksMs: number | null;
  readonly manifestCors: string | null;
  readonly networkCors: string | null;
  readonly agentCount: number;
  readonly reachableAgentCount: number;
  readonly toolCount: number;
}

export interface AuditReport {
  readonly target: string;
  readonly auditedAt: string;
  readonly verdict: "PASS" | "FAIL";
  readonly passCount: number;
  readonly warnCount: number;
  readonly failCount: number;
  readonly skipCount: number;
  readonly checks: AuditCheckResult[];
  readonly metrics: AuditMetrics;
}

export interface LocalAuditOptions {
  readonly targetUrl?: string;
  readonly links?: Record<string, unknown> | null;
  readonly allowLoopback?: boolean;
  readonly manifestCors?: string | null;
  readonly networkCors?: string | null;
  readonly manifestMs?: number | null;
  readonly networkMs?: number | null;
  readonly linksMs?: number | null;
  readonly preflightBlockedReason?: string;
  readonly additionalNetworks?: ReadonlyArray<{
    readonly name: string;
    readonly hocon: string;
    readonly data: Record<string, unknown> | null;
    readonly cors?: string | null;
    readonly ms?: number | null;
    readonly error?: string;
  }>;
}

export interface RemoteAuditOptions {
  readonly allowLoopback?: boolean;
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
  readonly signal?: AbortSignal;
}

const KEYED_PROVIDERS = new Set([
  "api.openai.com",
  "api.otari.ai",
  "eu.api.otari.ai",
  "openrouter.ai",
  "generativelanguage.googleapis.com",
  "api.anthropic.com",
  "api.groq.com",
  "api.mistral.ai",
  "api.deepseek.com",
  "api.x.ai",
  "api.together.xyz",
  "api.fireworks.ai",
  "router.huggingface.co",
]);

const ACTION_PREFIXES = ["website_", "action:", "site_action:", "site_action_"];
const LOCAL_PATH_REGEX = /^(file:\/\/|\/Users\/|\/home\/|[A-Za-z]:\\)/;

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function parseValidIpv4(ip: string): [number, number, number, number] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (!m) return null;
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])] as const;
  if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return null;
  return [octets[0], octets[1], octets[2], octets[3]];
}

function extractIpv4FromTransitionIpv6(clean: string): string | null {
  // IPv4-mapped: ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:127.0.0.1
  const mappedDotted = /^(?:(?:0{1,4}:){5}|::)ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(clean);
  if (mappedDotted && parseValidIpv4(mappedDotted[1])) {
    return mappedDotted[1];
  }
  // WHATWG hex-normalized IPv4-mapped: ::ffff:7f00:1 or ::ffff:a9fe:a9fe
  const mappedHex = /^(?:(?:0{1,4}:){5}|::)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(clean);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    const lo = parseInt(mappedHex[2], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  // NAT64 well-known prefix 64:ff9b::/96 (dotted-quad or hex)
  const nat64Dotted = /^0*64:0*ff9b::(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(clean);
  if (nat64Dotted && parseValidIpv4(nat64Dotted[1])) {
    return nat64Dotted[1];
  }
  const nat64Hex = /^0*64:0*ff9b:(?:0{1,4}:){0,4}:?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(clean);
  if (nat64Hex) {
    const hi = parseInt(nat64Hex[1], 16);
    const lo = parseInt(nat64Hex[2], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  // IPv4-compatible IPv6 ::a.b.c.d or ::7f00:1 (deprecated RFC 4291)
  const compatDotted = /^(?:(?:0{1,4}:){6}|::)(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(clean);
  if (compatDotted && parseValidIpv4(compatDotted[1])) {
    return compatDotted[1];
  }
  const compatHex = /^(?:(?:0{1,4}:){6}|::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(clean);
  if (compatHex) {
    const hi = parseInt(compatHex[1], 16);
    const lo = parseInt(compatHex[2], 16);
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
  }
  return null;
}

/**
 * Checks whether a hostname refers to loopback.
 */
export function isLoopbackHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    clean === "localhost" ||
    clean === "localhost.localdomain" ||
    clean === "ip6-localhost" ||
    clean === "ip6-loopback" ||
    clean.endsWith(".localhost") ||
    clean === "::1" ||
    clean === "0:0:0:0:0:0:0:1"
  ) {
    return true;
  }
  const octets = parseValidIpv4(clean);
  if (octets && octets[0] === 127) return true;
  const embeddedIpv4 = extractIpv4FromTransitionIpv6(clean);
  if (embeddedIpv4) {
    const mappedOctets = parseValidIpv4(embeddedIpv4);
    if (mappedOctets && mappedOctets[0] === 127) return true;
  }
  return false;
}

export function isPrivateOrReservedHost(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (isLoopbackHost(clean)) return true;

  // mDNS / internal service suffixes
  if (
    clean === "local" ||
    clean === "internal" ||
    clean.endsWith(".local") ||
    clean.endsWith(".internal")
  ) {
    return true;
  }

  // IPv4 private / link-local / CGNAT / unspecified / multicast
  const octets = parseValidIpv4(clean);
  if (octets) {
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  // IPv6 private / link-local / unspecified / multicast / NAT64 / IPv4-mapped / IPv4-compatible
  if (clean.includes(":")) {
    const embeddedIpv4 = extractIpv4FromTransitionIpv6(clean);
    if (embeddedIpv4) return isPrivateOrReservedHost(embeddedIpv4);

    if (
      clean === "::" ||
      clean === "0:0:0:0:0:0:0:0" ||
      /^0*64:0*ff9b:/i.test(clean) ||
      /^f[cd][0-9a-f]{0,2}:/i.test(clean) ||
      /^fe[89ab][0-9a-f]:/i.test(clean) ||
      /^ff[0-9a-f]{2}:/i.test(clean)
    ) {
      return true;
    }
  }

  return false;
}

function validateTargetUrl(rawUrl: string, allowLoopback: boolean): {
  ok: boolean;
  url?: URL;
  reason?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: `"${rawUrl}" is not a valid URL.` };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: `Unsupported protocol "${parsed.protocol}". Use HTTPS.` };
  }
  const loopback = isLoopbackHost(parsed.hostname);
  if (isPrivateOrReservedHost(parsed.hostname) && !(allowLoopback && loopback)) {
    return {
      ok: false,
      reason: `Blocked non-public or loopback host "${parsed.hostname}" (SSRF guard).`,
    };
  }
  if (parsed.protocol !== "https:" && !(allowLoopback && loopback)) {
    return {
      ok: false,
      reason: `URL must use https:// (got ${parsed.protocol}).`,
    };
  }
  return { ok: true, url: parsed };
}

function collectManifestActionNames(manifest: Record<string, unknown>): Set<string> {
  const names = new Set<string>();
  const actions = manifest.actions;
  if (isPlainObject(actions)) {
    if (Array.isArray(actions.agentTools)) {
      for (const item of actions.agentTools) {
        if (typeof item === "string" && item.trim()) names.add(item.trim());
        else if (isPlainObject(item) && typeof item.name === "string" && item.name.trim()) {
          names.add(item.name.trim());
        }
      }
    }
    if (Array.isArray(actions.definitions)) {
      for (const item of actions.definitions) {
        if (isPlainObject(item) && typeof item.name === "string" && item.name.trim()) {
          names.add(item.name.trim());
        }
      }
    }
  }
  return names;
}

function isPrefixedAction(ref: string): boolean {
  return ACTION_PREFIXES.some((prefix) => ref.startsWith(prefix) && ref.length > prefix.length);
}

function isMcpUrl(ref: string): boolean {
  return (
    ref.endsWith("/mcp") ||
    ref.includes("/mcp/") ||
    ref.includes("//mcp.") ||
    ref.includes(".mcp.")
  );
}

function hasSubstitution(value: unknown): boolean {
  if (typeof value === "string") return value.includes("${");
  if (Array.isArray(value)) return value.some(hasSubstitution);
  if (isPlainObject(value)) return Object.values(value).some(hasSubstitution);
  return false;
}

function hasLocalPath(value: unknown): string | null {
  if (typeof value === "string" && LOCAL_PATH_REGEX.test(value)) return value;
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = hasLocalPath(item);
      if (hit) return hit;
    }
  } else if (isPlainObject(value)) {
    for (const item of Object.values(value)) {
      const hit = hasLocalPath(item);
      if (hit) return hit;
    }
  }
  return null;
}

function validateSlyRule(rule: unknown): { ok: boolean; reason?: string } {
  if (rule === undefined || rule === null) return { ok: true };
  if (rule === false) return { ok: true };
  if (rule === true) return { ok: false, reason: "Boolean true wildcard sly_data is forbidden." };
  if (typeof rule === "string") {
    return {
      ok: false,
      reason:
        rule === "*"
          ? 'Wildcard "*" is forbidden in sly_data; list explicit field names.'
          : `Expected array/object/false for sly_data, got string "${rule}".`,
    };
  }
  if (Array.isArray(rule)) {
    for (const entry of rule) {
      if (entry === null) continue;
      if (typeof entry !== "string" || !entry.trim()) {
        return { ok: false, reason: "sly_data list entries must be non-empty field name strings." };
      }
      if (entry.trim() === "*") {
        return { ok: false, reason: 'Wildcard "*" is forbidden in sly_data; name each field explicitly.' };
      }
    }
    return { ok: true };
  }
  if (isPlainObject(rule)) {
    for (const [k, v] of Object.entries(rule)) {
      if (k === "*") {
        return { ok: false, reason: 'Wildcard "*" key is forbidden in sly_data.' };
      }
      if (typeof v !== "boolean" && typeof v !== "string") {
        return {
          ok: false,
          reason: `sly_data map value for "${k}" must be boolean or renamed field string.`,
        };
      }
    }
    return { ok: true };
  }
  return { ok: false, reason: "Invalid sly_data rule shape." };
}

function buildReport(
  target: string,
  checks: AuditCheckResult[],
  metrics: AuditMetrics,
): AuditReport {
  let passCount = 0;
  let warnCount = 0;
  let failCount = 0;
  let skipCount = 0;
  for (const c of checks) {
    if (c.status === "PASS") passCount += 1;
    else if (c.status === "WARN") warnCount += 1;
    else if (c.status === "FAIL") failCount += 1;
    else skipCount += 1;
  }
  return {
    target,
    auditedAt: new Date().toISOString(),
    verdict: failCount > 0 ? "FAIL" : "PASS",
    passCount,
    warnCount,
    failCount,
    skipCount,
    checks,
    metrics,
  };
}

/**
 * Synchronous pure auditor for already-loaded manifest + network objects.
 * Reused by unit tests, export bundle self-checks, and the remote auditor.
 */
export function auditLocalManifestAndNetwork(
  manifest: Record<string, unknown> | null,
  network: Record<string, unknown> | null,
  options: LocalAuditOptions = {},
): AuditReport {
  const target = options.targetUrl ?? "https://example.com/agent-manifest.json";
  const allowLoopback = options.allowLoopback === true;
  const checks: AuditCheckResult[] = [];

  // S1 / S2 — URL and HTTPS validation
  const urlCheck = validateTargetUrl(target, allowLoopback);
  checks.push({
    code: "S1",
    id: "site.url",
    spec: "§3.2, §3.3",
    status: urlCheck.ok ? "PASS" : "FAIL",
    summary: urlCheck.ok ? "Valid published site URL." : "Invalid or blocked site URL.",
    evidence: urlCheck.ok ? target : (urlCheck.reason ?? "Invalid URL"),
    fixHint: urlCheck.ok ? undefined : "Use a public HTTPS URL without private/loopback hosts.",
  });

  const isHttps = urlCheck.url?.protocol === "https:";
  const isLoop = urlCheck.url ? isLoopbackHost(urlCheck.url.hostname) : false;
  checks.push({
    code: "S2",
    id: "site.https",
    spec: "§3.2, §3.3",
    status: isHttps ? "PASS" : isLoop && allowLoopback ? "WARN" : "FAIL",
    summary: isHttps
      ? "Uses HTTPS."
      : isLoop && allowLoopback
        ? "Loopback HTTP allowed for local dev check."
        : "Site URL does not use HTTPS.",
    evidence: urlCheck.url?.protocol ?? "unknown",
    fixHint: isHttps ? undefined : "Publish over HTTPS (e.g., GitHub Pages or Cloudflare Pages).",
  });

  // M1 — Manifest JSON object
  if (!isPlainObject(manifest) && options.preflightBlockedReason) {
    const blockedMsg = "Skipped: blocked by HTTPS/private-address guard";
    checks.push(
      {
        code: "M1",
        id: "manifest.read",
        spec: "§3.3",
        status: "SKIP",
        summary: blockedMsg,
        evidence: options.preflightBlockedReason,
      },
      {
        code: "L1",
        id: "links.read",
        spec: "§3.3",
        status: "SKIP",
        summary: blockedMsg,
        evidence: options.preflightBlockedReason,
      },
      {
        code: "N1",
        id: "network.read",
        spec: "§3.3",
        status: "SKIP",
        summary: blockedMsg,
        evidence: options.preflightBlockedReason,
      },
    );
    return buildReport(target, checks, {
      manifestMs: null,
      networkMs: null,
      linksMs: null,
      manifestCors: null,
      networkCors: null,
      agentCount: 0,
      reachableAgentCount: 0,
      toolCount: 0,
    });
  }

  const manifestValid = isPlainObject(manifest);
  checks.push({
    code: "M1",
    id: "manifest.read",
    spec: "§3.3",
    status: manifestValid ? "PASS" : "FAIL",
    summary: manifestValid ? "Manifest parsed as a JSON object." : "Manifest is missing or invalid JSON.",
    evidence: manifestValid ? `keys: ${Object.keys(manifest).join(", ")}` : "null/non-object",
  });

  if (!manifestValid) {
    return buildReport(target, checks, {
      manifestMs: options.manifestMs ?? null,
      networkMs: options.networkMs ?? null,
      linksMs: options.linksMs ?? null,
      manifestCors: options.manifestCors ?? null,
      networkCors: options.networkCors ?? null,
      agentCount: 0,
      reachableAgentCount: 0,
      toolCount: 0,
    });
  }

  // M2 — Manifest CORS
  if (options.manifestCors === undefined) {
    checks.push({
      code: "M2",
      id: "manifest.cors",
      spec: "§3.2, §3.3",
      status: "SKIP",
      summary: "CORS check skipped for offline/local audit.",
      evidence: "No HTTP response headers provided.",
    });
  } else {
    const okCors = Boolean(options.manifestCors && options.manifestCors.trim().length > 0);
    checks.push({
      code: "M2",
      id: "manifest.cors",
      spec: "§3.2, §3.3",
      status: okCors ? "PASS" : "FAIL",
      summary: okCors
        ? `Manifest CORS header present (${options.manifestCors}).`
        : "Missing Access-Control-Allow-Origin header on manifest.",
      evidence: options.manifestCors ?? "(missing)",
      fixHint: okCors ? undefined : "Serve agent-manifest.json with Access-Control-Allow-Origin: *.",
    });
  }

  // M3 — networks list
  const rawNetworks = manifest.networks;
  const usableNetworks: Array<{ name: string; front_man: string; hocon: string }> = [];
  const seenNames = new Set<string>();
  let networksError: string | null = null;
  if (!Array.isArray(rawNetworks) || rawNetworks.length === 0) {
    networksError = "manifest.networks must be a non-empty array.";
  } else if (rawNetworks.length > 20) {
    networksError = `manifest.networks has ${rawNetworks.length} entries (max 20).`;
  } else {
    for (let i = 0; i < rawNetworks.length; i += 1) {
      const entry = rawNetworks[i];
      if (!isPlainObject(entry)) {
        networksError = `networks[${i}] must be an object.`;
        break;
      }
      const name = typeof entry.name === "string" ? entry.name.trim() : "";
      const frontMan = typeof entry.front_man === "string" ? entry.front_man.trim() : "";
      const hocon = typeof entry.hocon === "string" ? entry.hocon.trim() : "";
      if (!name || !frontMan || !hocon) {
        networksError = `networks[${i}] requires non-empty name, front_man, and hocon.`;
        break;
      }
      if (seenNames.has(name)) {
        networksError = `Duplicate network name "${name}".`;
        break;
      }
      seenNames.add(name);
      usableNetworks.push({ name, front_man: frontMan, hocon });
    }
  }
  checks.push({
    code: "M3",
    id: "manifest.networks",
    spec: "§3.3",
    status: networksError ? "FAIL" : "PASS",
    summary: networksError
      ? "Invalid networks list in manifest."
      : `Declares ${usableNetworks.length} valid network${usableNetworks.length === 1 ? "" : "s"}.`,
    evidence:
      networksError ??
      usableNetworks.map((n) => `${n.name} (front_man=${n.front_man})`).join("; "),
    fixHint: networksError ? "Provide unique name, front_man, and hocon strings for each network." : undefined,
  });

  // M4 — llm_router
  const router = manifest.llm_router;
  let m4Status: CheckStatus = "WARN";
  let m4Summary = "No llm_router declared (page check must prove model execution).";
  let m4Evidence = "undefined";
  let m4Fix: string | undefined = "Set llm_router.base_url / byok_router to an HTTPS router.";
  if (isPlainObject(router)) {
    const baseUrl = typeof router.base_url === "string" ? router.base_url.trim() : "";
    const byokRouter = typeof router.byok_router === "string" ? router.byok_router.trim() : "";
    const candidate = baseUrl || byokRouter;
    m4Evidence = candidate || "(empty)";
    if (candidate) {
      let host: string | null = null;
      const isSitePath = /^(\/(?!\/)|\.\.?\/)/.test(candidate);
      if (isSitePath) {
        m4Status = "PASS";
        m4Summary = `Uses same-site router path ${candidate}.`;
        m4Fix = undefined;
      } else {
        try {
          const parsed = new URL(candidate);
          host = parsed.hostname.toLowerCase();
          if (parsed.protocol === "https:" && !isPrivateOrReservedHost(host)) {
            if (KEYED_PROVIDERS.has(host) && (router.mock === true || router.publisher_funded === true)) {
              m4Status = "WARN";
              m4Summary = `Keyed provider ${host} must not set mock=true or publisher_funded=true.`;
              m4Fix = "Set mock: false and publisher_funded: false for keyed providers.";
            } else {
              m4Status = "PASS";
              m4Summary = `Valid HTTPS router (${host}).`;
              m4Fix = undefined;
            }
          } else {
            m4Status = "WARN";
            m4Summary = `Router URL "${candidate}" is not a public HTTPS endpoint.`;
          }
        } catch {
          m4Status = "WARN";
          m4Summary = `Router URL "${candidate}" is malformed.`;
        }
      }
    }
  }
  checks.push({
    code: "M4",
    id: "manifest.router",
    spec: "§3.3, §4",
    status: m4Status,
    summary: m4Summary,
    evidence: m4Evidence,
    fixHint: m4Fix,
  });

  // M5 — peer_policy / allowed_peers
  const allowedPeers = manifest.allowed_peers;
  const peerPolicy = manifest.peer_policy ?? manifest.web_policy;
  const hasPeers = Array.isArray(allowedPeers);
  const hasPolicy = isPlainObject(peerPolicy);
  let m5Status: CheckStatus = "WARN";
  let m5Summary = "No allowed_peers or peer_policy declared.";
  let m5Evidence = "missing";
  let m5Fix: string | undefined = "Declare peer_policy: { mode: \"closed\" } and exact HTTPS allowed_peers.";
  if (hasPeers || hasPolicy) {
    const invalidPeers: string[] = [];
    if (hasPeers) {
      for (const peer of allowedPeers) {
        if (typeof peer !== "string") {
          invalidPeers.push(String(peer));
          continue;
        }
        try {
          const u = new URL(peer);
          if ((u.protocol !== "https:" && u.protocol !== "http:") || u.hostname.includes("*")) {
            invalidPeers.push(peer);
          }
        } catch {
          invalidPeers.push(peer);
        }
      }
    }
    if (invalidPeers.length > 0) {
      m5Status = "WARN";
      m5Summary = "allowed_peers contains invalid or wildcard origins.";
      m5Evidence = invalidPeers.join(", ");
      m5Fix = "Use exact origin URLs like https://partner.example without wildcards.";
    } else {
      m5Status = "PASS";
      const mode = hasPolicy && typeof peerPolicy.mode === "string" ? peerPolicy.mode : "allowlist";
      m5Summary = `Peer policy declared (mode=${mode}).`;
      m5Evidence = hasPeers ? `${allowedPeers.length} allowed origin(s)` : `mode=${mode}`;
      m5Fix = undefined;
    }
  }
  checks.push({
    code: "M5",
    id: "manifest.peer_policy",
    spec: "§3.3",
    status: m5Status,
    summary: m5Summary,
    evidence: m5Evidence,
    fixHint: m5Fix,
  });

  // L1 — links.json
  const linksObj = options.links ?? null;
  checks.push({
    code: "L1",
    id: "links.read",
    spec: "§3.3",
    status: linksObj === undefined ? "SKIP" : isPlainObject(linksObj) ? "PASS" : "WARN",
    summary:
      linksObj === undefined
        ? "links.json not checked."
        : isPlainObject(linksObj)
          ? "links.json is valid JSON."
          : "links.json missing or unreadable (treated as empty).",
    evidence: isPlainObject(linksObj) ? `keys: ${Object.keys(linksObj).join(", ")}` : "empty",
  });

  // N1-N3 — network file presence & parsing
  const primaryNet = usableNetworks[0];
  const networkValid = isPlainObject(network);
  checks.push({
    code: "N1",
    id: "network.read",
    spec: "§3.3",
    status: networkValid && primaryNet ? "PASS" : "FAIL",
    summary: networkValid && primaryNet ? "Declared network JSON loaded." : "Network file missing or invalid.",
    evidence: primaryNet?.hocon ?? "(missing)",
  });

  if (options.networkCors === undefined) {
    checks.push({
      code: "N2",
      id: "network.cors",
      spec: "§3.2, §3.3",
      status: "SKIP",
      summary: "Network CORS check skipped for offline/local audit.",
      evidence: "No HTTP response headers provided.",
    });
  } else {
    const okCors = Boolean(options.networkCors && options.networkCors.trim().length > 0);
    checks.push({
      code: "N2",
      id: "network.cors",
      spec: "§3.2, §3.3",
      status: okCors ? "PASS" : "FAIL",
      summary: okCors
        ? `Network CORS header present (${options.networkCors}).`
        : "Missing Access-Control-Allow-Origin header on network file.",
      evidence: options.networkCors ?? "(missing)",
    });
  }

  checks.push({
    code: "N3",
    id: "network.parse",
    spec: "§2, §3.3",
    status: networkValid ? "PASS" : "FAIL",
    summary: networkValid ? "Network parsed as a pure JSON object." : "Network could not be parsed as an object.",
    evidence: networkValid ? `top-level keys: ${Object.keys(network).join(", ")}` : "invalid",
  });

  if (!networkValid || !primaryNet) {
    return buildReport(target, checks, {
      manifestMs: options.manifestMs ?? null,
      networkMs: options.networkMs ?? null,
      linksMs: options.linksMs ?? null,
      manifestCors: options.manifestCors ?? null,
      networkCors: options.networkCors ?? null,
      agentCount: 0,
      reachableAgentCount: 0,
      toolCount: 0,
    });
  }

  // N4 — data-only (no ${...} substitutions, warn on local paths)
  const unresolvedSub = hasSubstitution(network);
  const localPathHit = hasLocalPath(network);
  checks.push({
    code: "N4",
    id: "network.data_only",
    spec: "§2, §2.2",
    status: unresolvedSub ? "FAIL" : localPathHit ? "WARN" : "PASS",
    summary: unresolvedSub
      ? "Unresolved ${...} substitution found in network file."
      : localPathHit
        ? "Local filesystem path found in network file."
        : "Network is pure resolved data (zero substitutions).",
    evidence: unresolvedSub
      ? "Contains ${...} placeholder"
      : localPathHit ?? "clean",
    fixHint: unresolvedSub
      ? "Resolve all ${VAR} placeholders before publishing the network JSON."
      : undefined,
  });

  // N5 — tools & agents
  const toolsArray = Array.isArray(network.tools) ? network.tools : null;
  const agentMap = new Map<string, Record<string, unknown>>();
  const codedTools = new Set<string>();
  const toolboxTools = new Set<string>();
  const duplicateNames = new Set<string>();
  const missingDescriptions: string[] = [];

  if (toolsArray) {
    for (const item of toolsArray) {
      if (!isPlainObject(item) || typeof item.name !== "string" || !item.name.trim()) continue;
      const name = item.name.trim();
      if (agentMap.has(name) || codedTools.has(name) || toolboxTools.has(name)) {
        duplicateNames.add(name);
      }
      if (typeof item.class === "string" && item.class.trim()) {
        codedTools.add(name);
      } else if (typeof item.toolbox === "string" && item.toolbox.trim()) {
        toolboxTools.add(name);
      } else {
        agentMap.set(name, item);
        const fn = isPlainObject(item.function) ? item.function : null;
        const desc =
          (fn && typeof fn.description === "string" ? fn.description.trim() : "") ||
          (typeof item.description === "string" ? item.description.trim() : "");
        if (!desc) missingDescriptions.push(name);
      }
    }
  }

  // Reachability from front_man
  const reachable = new Set<string>();
  if (agentMap.has(primaryNet.front_man)) {
    const queue = [primaryNet.front_man];
    reachable.add(primaryNet.front_man);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const agent = agentMap.get(curr);
      if (!agent || !Array.isArray(agent.tools)) continue;
      for (const ref of agent.tools) {
        if (typeof ref === "string" && agentMap.has(ref) && !reachable.has(ref)) {
          reachable.add(ref);
          queue.push(ref);
        }
      }
    }
  }
  const unreachable = [...agentMap.keys()].filter((a) => !reachable.has(a));
  const n5Fail = !toolsArray || agentMap.size === 0 || duplicateNames.size > 0;
  const n5Warn = !n5Fail && (missingDescriptions.length > 0 || unreachable.length > 0);
  checks.push({
    code: "N5",
    id: "network.agents",
    spec: "§2.1, §6",
    status: n5Fail ? "FAIL" : n5Warn ? "WARN" : "PASS",
    summary: n5Fail
      ? "Network must define unique agent entries in tools[]."
      : n5Warn
        ? `Found ${agentMap.size} agent(s), with description or reachability warnings.`
        : `Found ${agentMap.size} reachable unique agent(s).`,
    evidence: n5Fail
      ? duplicateNames.size > 0
        ? `duplicate: ${[...duplicateNames].join(", ")}`
        : "no agents in tools[]"
      : `agents=${agentMap.size}, reachable=${reachable.size}, unreachable=${unreachable.join(",") || "none"}`,
    fixHint: n5Fail
      ? "Use a \"tools\" array (not \"agents\") containing unique agent definitions."
      : n5Warn
        ? "Add function.description and ensure every agent is reachable from front_man."
        : undefined,
  });

  // N6 — front_man matches an agent (not coded/toolbox)
  const frontIsAgent = agentMap.has(primaryNet.front_man);
  checks.push({
    code: "N6",
    id: "network.front_agent",
    spec: "§1.2, §3.1, §3.3",
    status: frontIsAgent ? "PASS" : "FAIL",
    summary: frontIsAgent
      ? `front_man "${primaryNet.front_man}" resolves to an agent.`
      : `front_man "${primaryNet.front_man}" is missing or not an agent.`,
    evidence: primaryNet.front_man,
    fixHint: frontIsAgent
      ? undefined
      : "Point manifest.networks[0].front_man to an agent object inside tools[].",
  });

  // N7 — at least one agent has non-empty instructions
  const agentsWithInstructions = [...agentMap.values()].filter(
    (a) => typeof a.instructions === "string" && a.instructions.trim().length > 0,
  ).length;
  checks.push({
    code: "N7",
    id: "network.model",
    spec: "§2.1, §6",
    status: agentsWithInstructions > 0 ? "PASS" : "FAIL",
    summary:
      agentsWithInstructions > 0
        ? `${agentsWithInstructions} agent(s) provide non-empty instructions.`
        : "No agent provides non-empty instructions.",
    evidence: `${agentsWithInstructions}/${agentMap.size}`,
    fixHint: agentsWithInstructions > 0 ? undefined : "Add non-empty instructions to at least one agent.",
  });

  // N8, N9, N10 — references, peer URLs, grounded capability
  const manifestActionNames = collectManifestActionNames(manifest);
  const netLinks = isPlainObject(linksObj?.networks) && isPlainObject((linksObj.networks as Record<string, unknown>)[primaryNet.name])
    ? ((linksObj.networks as Record<string, unknown>)[primaryNet.name] as Record<string, unknown>)
    : {};
  const inlineLinks = isPlainObject(network.links) ? network.links : {};
  const knownLinkNames = new Set([...Object.keys(netLinks), ...Object.keys(inlineLinks)]);

  const badRefs: string[] = [];
  const peerWarnings: string[] = [];
  let hasGroundedByAgent = false;

  for (const [agentName, agent] of agentMap.entries()) {
    if (!Array.isArray(agent.tools)) continue;
    for (const ref of agent.tools) {
      if (typeof ref === "string") {
        if (agentMap.has(ref) || codedTools.has(ref)) {
          continue;
        }
        if (toolboxTools.has(ref)) {
          hasGroundedByAgent = true;
          continue;
        }
        if (isPrefixedAction(ref)) {
          const bare = ACTION_PREFIXES.reduce((acc, p) => (acc.startsWith(p) ? acc.slice(p.length) : acc), ref);
          if (manifestActionNames.has(bare) || manifestActionNames.has(ref)) {
            hasGroundedByAgent = true;
            continue;
          }
          // Still accepted as prefixed site action
          hasGroundedByAgent = true;
          continue;
        }
        if (manifestActionNames.has(ref)) {
          hasGroundedByAgent = true;
          continue;
        }
        if (knownLinkNames.has(ref)) {
          const bound = netLinks[ref] ?? inlineLinks[ref];
          if (typeof bound === "string") {
            const pCheck = validatePeerUrl(bound, allowLoopback);
            if (pCheck) peerWarnings.push(`${ref}->${pCheck}`);
          }
          continue;
        }
        if (isMcpUrl(ref)) {
          hasGroundedByAgent = true;
          continue;
        }
        if (/^https?:\/\//i.test(ref) || ref.startsWith("/")) {
          const pCheck = validatePeerUrl(ref, allowLoopback);
          if (pCheck) peerWarnings.push(`${ref}: ${pCheck}`);
          continue;
        }
        badRefs.push(`${agentName}:${ref}`);
      } else if (isPlainObject(ref)) {
        if (typeof ref.url === "string" && ref.url.trim()) {
          hasGroundedByAgent = true;
        } else {
          badRefs.push(`${agentName}:<object without url>`);
        }
      } else {
        badRefs.push(`${agentName}:${String(ref)}`);
      }
    }
  }

  checks.push({
    code: "N8",
    id: "network.references",
    spec: "§2.1, §3.1",
    status: badRefs.length === 0 ? "PASS" : "FAIL",
    summary:
      badRefs.length === 0
        ? "All agent tool references resolve cleanly."
        : `${badRefs.length} unresolved tool reference(s).`,
    evidence: badRefs.length === 0 ? "all resolved" : badRefs.join(", "),
    fixHint:
      badRefs.length === 0
        ? undefined
        : "Ensure every entry in agent.tools resolves to an agent, action, link, MCP URL, or peer URL.",
  });

  checks.push({
    code: "N9",
    id: "network.peers",
    spec: "§3.2",
    status: peerWarnings.length === 0 ? "PASS" : "WARN",
    summary:
      peerWarnings.length === 0
        ? "All peer URLs satisfy HTTPS and naming rules."
        : `${peerWarnings.length} peer URL warning(s).`,
    evidence: peerWarnings.length === 0 ? "clean" : peerWarnings.join("; "),
  });

  checks.push({
    code: "N10",
    id: "network.grounded",
    spec: "§6",
    status: hasGroundedByAgent ? "PASS" : "WARN",
    summary: hasGroundedByAgent
      ? "At least one agent exposes a grounded capability."
      : "No grounded site action or MCP capability attached to an agent.",
    evidence: hasGroundedByAgent
      ? `actions=${manifestActionNames.size}, toolbox=${toolboxTools.size}`
      : "none",
    fixHint: hasGroundedByAgent
      ? undefined
      : "Attach a website_* site action or MCP endpoint to an agent.",
  });

  // N11 — sly_data explicit allowlists
  const slyFailures: string[] = [];
  for (const [agentName, agent] of agentMap.entries()) {
    const allow = agent.allow;
    if (!isPlainObject(allow)) continue;
    const dirs = ["to_downstream", "to_upstream", "from_downstream"] as const;
    for (const dir of dirs) {
      const block = allow[dir];
      if (isPlainObject(block) && "sly_data" in block) {
        const res = validateSlyRule(block.sly_data);
        if (!res.ok) slyFailures.push(`${agentName}.allow.${dir}.sly_data: ${res.reason}`);
      }
    }
    if ("sly_data" in allow) {
      const res = validateSlyRule(allow.sly_data);
      if (!res.ok) slyFailures.push(`${agentName}.allow.sly_data: ${res.reason}`);
    }
  }
  checks.push({
    code: "N11",
    id: "network.private_context",
    spec: "§2.1, §3.2, §5",
    status: slyFailures.length === 0 ? "PASS" : "FAIL",
    summary:
      slyFailures.length === 0
        ? "All sly_data rules use explicit named allowlists."
        : `${slyFailures.length} invalid sly_data rule(s).`,
    evidence: slyFailures.length === 0 ? "explicit lists only" : slyFailures.join("; "),
    fixHint:
      slyFailures.length === 0
        ? undefined
        : "Replace boolean true or \"*\" with explicit arrays of allowed field names.",
  });

  // N12 — coded_tools bundle declaration (WARN only)
  const hasCodedBundle =
    isPlainObject(manifest.coded_tools) &&
    typeof manifest.coded_tools.bundle === "string" &&
    manifest.coded_tools.bundle.trim().length > 0;
  checks.push({
    code: "N12",
    id: "network.coded_tools",
    spec: "§2.2, §5",
    status: codedTools.size === 0 || hasCodedBundle ? "PASS" : "WARN",
    summary:
      codedTools.size === 0
        ? "No coded tools declared (static CSP-safe)."
        : hasCodedBundle
          ? "Coded tools bundle declared."
          : "Coded tools present without coded_tools.bundle in manifest.",
    evidence: `codedTools=${codedTools.size}`,
  });

  // N13 — Additional declared networks (when manifest.networks.length > 1)
  if (usableNetworks.length > 1 || (options.additionalNetworks && options.additionalNetworks.length > 0)) {
    const extras = options.additionalNetworks ?? [];
    const extraFindings: string[] = [];
    const extraSummaries: string[] = [];
    let extraFailed = false;
    let extraWarned = false;

    for (let i = 1; i < usableNetworks.length; i += 1) {
      const decl = usableNetworks[i];
      const loaded = extras.find((e) => e.name === decl.name) ?? extras[i - 1];
      if (!loaded || !isPlainObject(loaded.data)) {
        extraFailed = true;
        extraFindings.push(`${decl.name}: missing/unreadable (${loaded?.error ?? "not fetched"})`);
        continue;
      }
      const extraNet = loaded.data;
      const issues: string[] = [];
      if (hasSubstitution(extraNet)) {
        extraFailed = true;
        issues.push("unresolved ${...}");
      }
      const extraTools = Array.isArray(extraNet.tools) ? extraNet.tools : [];
      const extraAgents = new Map<string, Record<string, unknown>>();
      for (const item of extraTools) {
        if (
          isPlainObject(item) &&
          typeof item.name === "string" &&
          item.name.trim() &&
          typeof item.class !== "string" &&
          typeof item.toolbox !== "string"
        ) {
          extraAgents.set(item.name.trim(), item);
        }
      }
      if (!extraAgents.has(decl.front_man)) {
        extraFailed = true;
        issues.push(`front_man "${decl.front_man}" missing`);
      }
      for (const [agentName, agent] of extraAgents.entries()) {
        const allow = agent.allow;
        if (!isPlainObject(allow)) continue;
        for (const dir of ["to_downstream", "to_upstream", "from_downstream"] as const) {
          const block = allow[dir];
          if (isPlainObject(block) && "sly_data" in block) {
            const res = validateSlyRule(block.sly_data);
            if (!res.ok) {
              extraFailed = true;
              issues.push(`${agentName}.${dir}.sly_data invalid`);
            }
          }
        }
      }
      const extraSecrets = scanSecrets(JSON.stringify(extraNet)).filter((s) => !s.firebase);
      if (extraSecrets.length > 0) {
        extraFailed = true;
        issues.push(`secret_scan=${extraSecrets.length}`);
      }
      if (loaded.cors === null) {
        extraWarned = true;
        issues.push("missing CORS");
      }
      if (issues.length > 0) {
        extraFindings.push(`${decl.name}: ${issues.join(", ")}`);
      } else {
        extraSummaries.push(`${decl.name}: ok (${extraAgents.size} agent(s))`);
      }
    }

    checks.push({
      code: "N13",
      id: "network.additional",
      spec: "§3.3",
      status: extraFailed ? "FAIL" : extraWarned ? "WARN" : "PASS",
      summary: extraFailed
        ? `Additional network check failed (${usableNetworks.length - 1} extra declared).`
        : extraWarned
          ? `Audited ${usableNetworks.length - 1} additional network(s) with warnings.`
          : `All ${usableNetworks.length - 1} additional network(s) passed conformance checks.`,
      evidence: [...extraFindings, ...extraSummaries].join("; ") || "none",
    });
  }

  // F1 — Secret scan across manifest, links, and all loaded network JSON files
  const combinedText = [
    JSON.stringify(manifest),
    JSON.stringify(network),
    ...(options.additionalNetworks ?? []).map((n) => (n.data ? JSON.stringify(n.data) : "")),
    linksObj ? JSON.stringify(linksObj) : "",
  ].join("\n");
  const secretHits = scanSecrets(combinedText);
  const hardSecrets = secretHits.filter((s) => !s.firebase);
  checks.push({
    code: "F1",
    id: "files.secrets",
    spec: "§4",
    status: hardSecrets.length > 0 ? "FAIL" : secretHits.length > 0 ? "WARN" : "PASS",
    summary:
      hardSecrets.length > 0
        ? `Detected ${hardSecrets.length} leaked API key/token pattern(s)!`
        : secretHits.length > 0
          ? "Detected Firebase web key (WARN)."
          : "No leaked API keys or secret tokens found.",
    evidence:
      secretHits.length === 0
        ? "0 matches across 12 SecretScan patterns"
        : secretHits.map((s) => `${s.name}:${s.masked}`).join(", "),
    fixHint:
      hardSecrets.length > 0
        ? "Remove all API keys from public manifests, links, and network files immediately."
        : undefined,
  });

  return buildReport(target, checks, {
    manifestMs: options.manifestMs ?? null,
    networkMs: options.networkMs ?? null,
    linksMs: options.linksMs ?? null,
    manifestCors: options.manifestCors ?? null,
    networkCors: options.networkCors ?? null,
    agentCount: agentMap.size,
    reachableAgentCount: reachable.size,
    toolCount: toolsArray?.length ?? 0,
  });
}

function validatePeerUrl(raw: string, allowLoopback: boolean): string | null {
  if (raw.startsWith("/")) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return "malformed URL";
  }
  const loopback = isLoopbackHost(parsed.hostname);
  if (isPrivateOrReservedHost(parsed.hostname) && !(allowLoopback && loopback)) {
    return "blocked private or reserved host";
  }
  if (parsed.protocol !== "https:" && !(allowLoopback && loopback)) {
    return "must use https://";
  }
  if (parsed.pathname.endsWith("/")) return "trailing slash";
  if (/\.(json|hocon)$/i.test(parsed.pathname)) return "should end in network name, not .json/.hocon";
  return null;
}

function resolveManifestCandidate(inputUrl: string): string {
  const parsed = new URL(inputUrl.trim());
  if (!parsed.pathname.endsWith(".json")) {
    parsed.pathname = parsed.pathname.replace(/\/?$/, "/") + "agent-manifest.json";
  }
  return parsed.href;
}

/**
 * Live browser/Node remote auditor that fetches manifest, links.json, and network JSON,
 * measures latency (ms), inspects CORS headers, and runs all MVP Profile 0.3 checks.
 */
export async function auditSiteUrl(
  rawUrl: string,
  options: RemoteAuditOptions = {},
): Promise<AuditReport> {
  const allowLoopback = options.allowLoopback === true;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const fetchFn = options.fetchImpl ?? fetch;

  const urlCheck = validateTargetUrl(rawUrl, allowLoopback);
  if (!urlCheck.ok) {
    return auditLocalManifestAndNetwork(null, null, {
      targetUrl: rawUrl,
      allowLoopback,
      preflightBlockedReason: urlCheck.reason ?? "Blocked by HTTPS/private-address guard.",
    });
  }

  const manifestUrl = resolveManifestCandidate(urlCheck.url!.href);
  const baseFolder = new URL("./", manifestUrl).href;

  const fetchJsonTimed = async (url: string): Promise<{
    data: Record<string, unknown> | null;
    cors: string | null;
    ms: number;
    error?: string;
  }> => {
    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    if (options.signal?.aborted) {
      return { data: null, cors: null, ms: 0, error: "Aborted" };
    }
    options.signal?.addEventListener("abort", onParentAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, { mode: "cors", signal: controller.signal });
      const ms = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - start);
      const corsHeader = res.headers.get("access-control-allow-origin");
      const cors = corsHeader ?? (res.type === "cors" ? "Allowed" : null);
      if (!res.ok) {
        return { data: null, cors, ms, error: `HTTP ${res.status}` };
      }
      const parsed: unknown = await res.json();
      return {
        data: isPlainObject(parsed) ? parsed : null,
        cors,
        ms,
      };
    } catch (err) {
      const ms = Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - start);
      return {
        data: null,
        cors: null,
        ms,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onParentAbort);
    }
  };

  const manifestRes = await fetchJsonTimed(manifestUrl);
  let linksRes: { data: Record<string, unknown> | null; ms: number } = { data: null, ms: 0 };
  let networkRes: { data: Record<string, unknown> | null; cors: string | null; ms: number } = {
    data: null,
    cors: null,
    ms: 0,
  };
  const additionalNetworks: Array<{
    name: string;
    hocon: string;
    data: Record<string, unknown> | null;
    cors: string | null;
    ms: number;
    error?: string;
  }> = [];

  if (manifestRes.data && !options.signal?.aborted) {
    const linksUrl = new URL("links.json", baseFolder).href;
    const linksCheck = validateTargetUrl(linksUrl, allowLoopback);
    if (linksCheck.ok) {
      linksRes = await fetchJsonTimed(linksCheck.url!.href);
    } else {
      linksRes = { data: null, ms: 0 };
    }
    const nets = manifestRes.data.networks;
    if (Array.isArray(nets)) {
      if (isPlainObject(nets[0]) && typeof nets[0].hocon === "string" && !options.signal?.aborted) {
        let netUrl: string | null = null;
        try {
          netUrl = new URL(nets[0].hocon, baseFolder).href;
        } catch {
          netUrl = null;
        }
        if (netUrl) {
          const netCheck = validateTargetUrl(netUrl, allowLoopback);
          if (netCheck.ok) {
            networkRes = await fetchJsonTimed(netCheck.url!.href);
          } else {
            networkRes = { data: null, cors: null, ms: 0 };
            additionalNetworks.push({
              name: typeof nets[0].name === "string" ? nets[0].name : "network_0",
              hocon: nets[0].hocon,
              data: null,
              cors: null,
              ms: 0,
              error: `SSRF guard blocked sub-resource: ${netCheck.reason ?? "blocked"}`,
            });
          }
        }
      }
      for (let i = 1; i < Math.min(nets.length, 20); i += 1) {
        if (options.signal?.aborted) break;
        const entry = nets[i];
        if (!isPlainObject(entry) || typeof entry.hocon !== "string") continue;
        const name = typeof entry.name === "string" ? entry.name.trim() : `network_${i}`;
        const hocon = entry.hocon.trim();
        let netUrl: string;
        try {
          netUrl = new URL(hocon, baseFolder).href;
        } catch {
          additionalNetworks.push({ name, hocon, data: null, cors: null, ms: 0, error: "malformed hocon URL" });
          continue;
        }
        const subCheck = validateTargetUrl(netUrl, allowLoopback);
        if (!subCheck.ok) {
          additionalNetworks.push({
            name,
            hocon,
            data: null,
            cors: null,
            ms: 0,
            error: `SSRF guard blocked sub-resource: ${subCheck.reason ?? "blocked"}`,
          });
          continue;
        }
        const extraRes = await fetchJsonTimed(subCheck.url!.href);
        additionalNetworks.push({
          name,
          hocon,
          data: extraRes.data,
          cors: extraRes.cors,
          ms: extraRes.ms,
          error: extraRes.error,
        });
      }
    }
  }

  return auditLocalManifestAndNetwork(manifestRes.data, networkRes.data, {
    targetUrl: manifestUrl,
    allowLoopback,
    links: linksRes.data,
    manifestCors: manifestRes.cors,
    networkCors: networkRes.cors,
    manifestMs: manifestRes.ms,
    networkMs: networkRes.ms,
    linksMs: linksRes.ms,
    additionalNetworks,
  });
}
