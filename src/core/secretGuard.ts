/**
 * Secret scanning and redaction helpers aligned with Open Agentic Web conformance
 * (conformance/secret_scan.mjs PATTERNS). Ensures keys never leak into traces,
 * exports, logs, prompts, or peer payloads.
 */

export interface SecretPatternDef {
  readonly name: string;
  readonly noun: "key" | "token";
  readonly pattern: RegExp;
  readonly firebase?: boolean;
}

export interface SecretFinding {
  readonly name: string;
  readonly noun: "key" | "token";
  readonly masked: string;
  readonly firebase: boolean;
}

const SECRET_PATTERNS: readonly SecretPatternDef[] = [
  { name: "Anthropic", noun: "key", pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: "OpenRouter", noun: "key", pattern: /\bsk-or-v1-[A-Za-z0-9]{32,}/g },
  { name: "OpenAI", noun: "key", pattern: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,}/g },
  { name: "OpenAI (older format)", noun: "key", pattern: /\bsk-[A-Za-z0-9]{32,}\b/g },
  { name: "Google", noun: "key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g, firebase: true },
  { name: "Google (AQ. format)", noun: "key", pattern: /\bAQ\.[A-Za-z0-9_-]{30,}/g },
  { name: "Groq", noun: "key", pattern: /\bgsk_[A-Za-z0-9]{40,}/g },
  { name: "Otari", noun: "key", pattern: /\botk_[A-Za-z0-9_]{20,}/g },
  { name: "Hugging Face", noun: "key", pattern: /\bhf_[A-Za-z0-9]{30,}/g },
  { name: "xAI", noun: "key", pattern: /\bxai-[A-Za-z0-9]{40,}/g },
  { name: "GitHub", noun: "key", pattern: /\bgh[pousr]_[A-Za-z0-9]{36,}/g },
  {
    name: "Bearer",
    noun: "token",
    pattern: /(?<="authorization"\s*:\s*"Bearer )[A-Za-z0-9._~+/-]{20,}=*(?=")/gi,
  },
];

const BEARER_HEADER_REGEX = /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/gi;
const GENERIC_KEY_PREFIX_REGEX = /\b(?:sk-[A-Za-z0-9_-]{12,}|otk_[A-Za-z0-9_]{12,}|gsk_[A-Za-z0-9]{12,}|hf_[A-Za-z0-9]{12,}|xai-[A-Za-z0-9]{12,}|AIza[0-9A-Za-z_-]{16,})\b/g;

function maskToken(value: string): string {
  const visible = Math.min(8, value.length);
  return `${value.slice(0, visible)}…`;
}

function cloneRegex(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

/**
 * Scan text for known API key/token patterns matching conformance/secret_scan.mjs.
 */
export function scanSecrets(text: string): SecretFinding[] {
  const source = String(text ?? "");
  const findings: SecretFinding[] = [];
  const seenIndices = new Set<number>();

  for (const def of SECRET_PATTERNS) {
    const regex = cloneRegex(def.pattern);
    for (const match of source.matchAll(regex)) {
      const idx = match.index ?? -1;
      if (idx !== -1 && seenIndices.has(idx)) {
        continue;
      }
      if (idx !== -1) {
        seenIndices.add(idx);
      }
      const isFirebase =
        def.firebase === true &&
        /\bauthDomain\b/.test(
          source.slice(Math.max(0, idx - 300), idx + match[0].length + 300),
        );
      findings.push({
        name: def.name,
        noun: def.noun,
        masked: maskToken(match[0]),
        firebase: isFirebase,
      });
    }
  }

  return findings;
}

/**
 * Quick boolean check whether text contains any known secret pattern or explicit rawKey.
 */
export function containsSecret(text: string, knownSecrets: readonly string[] = []): boolean {
  const source = String(text ?? "");
  if (scanSecrets(source).length > 0) return true;
  if (BEARER_HEADER_REGEX.test(source)) {
    BEARER_HEADER_REGEX.lastIndex = 0;
    return true;
  }
  BEARER_HEADER_REGEX.lastIndex = 0;
  for (const secret of knownSecrets) {
    if (secret && secret.length >= 6 && source.includes(secret)) {
      return true;
    }
  }
  return false;
}

/**
 * Replace any known secret pattern (plus any runtime-supplied API keys) in text.
 */
export function maskSecretsInText(text: string, knownSecrets: readonly string[] = []): string {
  let out = String(text ?? "");
  for (const secret of knownSecrets) {
    if (secret && secret.length >= 4) {
      out = out.split(secret).join("[REDACTED_KEY]");
    }
  }
  for (const def of SECRET_PATTERNS) {
    const regex = cloneRegex(def.pattern);
    out = out.replace(regex, (m) => maskToken(m));
  }
  out = out.replace(cloneRegex(BEARER_HEADER_REGEX), "Bearer [REDACTED]");
  out = out.replace(cloneRegex(GENERIC_KEY_PREFIX_REGEX), "[REDACTED_KEY]");
  return out;
}

/**
 * Recursively redact secrets from plain JSON-like values without mutating input.
 */
export function scrubObjectSecrets<T>(
  value: T,
  knownSecrets: readonly string[] = [],
  depth = 0,
): T {
  if (depth > 32 || value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return maskSecretsInText(value, knownSecrets) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubObjectSecrets(item, knownSecrets, depth + 1)) as T;
  }
  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      result[key] = scrubObjectSecrets(val, knownSecrets, depth + 1);
    }
    return result as T;
  }
  return value;
}
