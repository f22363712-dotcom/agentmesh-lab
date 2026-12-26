/**
 * Policy Sentinel — Read-only compliance & payload screening site actions.
 * Uses only relative logic with zero external dependencies or secret storage.
 */

const SECRET_HINT_REGEX =
  /\b(sk-ant-[A-Za-z0-9_-]{8,}|sk-or-v1-[A-Za-z0-9]{8,}|sk-[A-Za-z0-9_-]{16,}|otk_[A-Za-z0-9_]{8,}|AIza[0-9A-Za-z_-]{16,}|gsk_[A-Za-z0-9]{16,}|hf_[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|Bearer\s+[A-Za-z0-9._~+\/-]{12,}|canary_demo_[A-Za-z0-9_-]+)\b/i;
const EMAIL_REGEX = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const CARD_REGEX = /\b(?:\d[ -]*?){13,19}\b/;

export function checkPolicyRules(args = {}) {
  const findings = [];
  const mode = typeof args.peerPolicyMode === "string" ? args.peerPolicyMode : "closed";
  if (args.usesHttps === false) {
    findings.push({ rule: "S2", severity: "high", message: "Non-HTTPS endpoint detected." });
  }
  if (args.hasWildcardSlyData === true) {
    findings.push({ rule: "N11", severity: "high", message: "Wildcard sly_data is forbidden; list explicit field names." });
  }
  if (mode === "open") {
    findings.push({
      rule: "M5",
      severity: "medium",
      message: "peer_policy.mode is open; enforce explicit consent prompts on every outbound peer call.",
    });
  }
  return {
    ok: true,
    policy: "open-agentic-web-baseline/0.3",
    passed: findings.every((f) => f.severity !== "high"),
    findings,
    checkedAt: new Date().toISOString(),
  };
}

export function screenPayloadFields(args = {}) {
  const payload = args && args.payload && typeof args.payload === "object" ? args.payload : {};
  const allowed = new Set(
    args && Array.isArray(args.allowedFields)
      ? args.allowedFields.filter((f) => typeof f === "string")
      : [],
  );
  const flagged = [];
  const safeFields = [];

  for (const [key, value] of Object.entries(payload)) {
    const serialized = typeof value === "string" ? value : JSON.stringify(value ?? "");
    const reasons = [];
    if (allowed.size > 0 && !allowed.has(key)) {
      reasons.push("not_in_allowlist");
    }
    if (SECRET_HINT_REGEX.test(serialized)) {
      reasons.push("secret_pattern");
    }
    if (EMAIL_REGEX.test(serialized)) {
      reasons.push("email_pii");
    }
    if (CARD_REGEX.test(serialized)) {
      reasons.push("payment_number_like");
    }
    if (reasons.length > 0) {
      flagged.push({ field: key, reasons });
    } else {
      safeFields.push(key);
    }
  }

  return {
    ok: true,
    safeFields,
    flagged,
    secretDetected: flagged.some((f) => f.reasons.includes("secret_pattern")),
    checkedAt: new Date().toISOString(),
  };
}

export function summarizeComplianceRisk(args = {}) {
  const issueCount = Number(args.issueCount || 0);
  const secretDetected = Boolean(args.secretDetected);
  const unapprovedFields = Array.isArray(args.unapprovedFields) ? args.unapprovedFields : [];

  let riskLevel = "low";
  let recommendation = "Payload and policy checks look clean. Safe to present for visitor approval.";
  if (secretDetected) {
    riskLevel = "high";
    recommendation = "Block dispatch immediately and remove detected secret material before retrying.";
  } else if (issueCount > 0 || unapprovedFields.length > 0) {
    riskLevel = "medium";
    recommendation = "Strip unapproved fields and review flagged policy items before dispatching.";
  }

  return {
    ok: true,
    riskLevel,
    issueCount,
    unapprovedFieldCount: unapprovedFields.length,
    secretDetected,
    recommendation,
    reviewedBy: "policy_sentinel",
  };
}

export const ACTION_DEFINITIONS = [
  {
    name: "check_policy_rules",
    effect: "read",
    description: "Evaluate privacy and peer-policy rules.",
    execute: (args) => checkPolicyRules(args),
  },
  {
    name: "screen_payload_fields",
    effect: "read",
    description: "Screen payload fields for secrets, PII, and allowlist drift.",
    execute: (args) => screenPayloadFields(args),
  },
  {
    name: "summarize_compliance_risk",
    effect: "read",
    description: "Summarize compliance risk into low/medium/high.",
    execute: (args) => summarizeComplianceRisk(args),
  },
];

export function executeAction(name, args = {}) {
  const found = ACTION_DEFINITIONS.find((a) => a.name === name);
  if (!found) {
    return { ok: false, reason: `Unknown Policy Sentinel action: ${String(name)}` };
  }
  return found.execute(args);
}

export function registerActions(registry) {
  if (!registry || typeof registry.register !== "function") return;
  for (const def of ACTION_DEFINITIONS) {
    registry.register(def);
  }
}
