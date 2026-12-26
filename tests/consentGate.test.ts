import { describe, expect, it } from "vitest";
import { ConsentGate, scrubPayload } from "../src/core/consentGate";

describe("consentGate", () => {
  it("strips undeclared fields in deny-by-default mode", () => {
    const result = scrubPayload(
      { topic: "audit", hidden_flag: true, session_token: "abc" },
      ["topic"],
    );
    expect(result.passedFields).toEqual(["topic"]);
    expect(result.sanitizedPayload).toEqual({ topic: "audit" });
    expect(result.blockedFields).toEqual([
      { field: "hidden_flag", reason: "not_in_allowlist" },
      { field: "session_token", reason: "not_in_allowlist" },
    ]);
  });

  it("blocks API keys, bearer tokens, card numbers, and unapproved emails", () => {
    const fakeKey = "otk_" + "Z".repeat(24);
    const result = scrubPayload(
      {
        safe_note: "ok",
        api_ref: fakeKey,
        auth_val: "Bearer " + "A".repeat(28),
        card_val: "4532 1234 5678 9010",
        contact: "alice@example.org",
      },
      ["safe_note", "api_ref", "auth_val", "card_val", "contact"],
    );
    expect(result.passedFields).toEqual(["safe_note"]);
    expect(result.blockedFields).toEqual([
      { field: "api_ref", reason: "secret_detected" },
      { field: "auth_val", reason: "secret_detected" },
      { field: "card_val", reason: "payment_number_detected" },
      { field: "contact", reason: "email_redacted" },
    ]);
  });

  it("allows emails only when explicitly whitelisted in allowEmailFields", () => {
    const result = scrubPayload(
      { contact: "alice@example.org" },
      ["contact"],
      { allowEmailFields: ["contact"] },
    );
    expect(result.passedFields).toEqual(["contact"]);
    expect(result.blockedFields).toEqual([]);
  });

  it("queues consent requests, resolves approve/deny, and writes immutable audit ledger", async () => {
    const gate = new ConsentGate();
    const p1 = gate.request({
      actionName: "dispatch_peer_workflow",
      targetOrigin: "https://example.org",
      effect: "irreversible",
      args: { peerId: "policy_sentinel", leaked: "nope" },
      allowedFields: ["peerId"],
    });
    const p2 = gate.request({
      actionName: "delete_cache",
      targetOrigin: "https://example.org",
      effect: "irreversible",
      args: { key: "k1" },
      allowedFields: ["key"],
    });

    const pending = gate.getPending();
    expect(pending).toHaveLength(2);
    expect(pending[0].passedFields).toEqual(["peerId"]);
    expect(pending[0].blockedFields).toEqual([{ field: "leaked", reason: "not_in_allowlist" }]);

    expect(gate.decide(pending[0].id, "approved")).toBe(true);
    expect(gate.decide(pending[1].id, "denied")).toBe(true);
    expect(gate.decide("non-existent", "approved")).toBe(false);

    expect(await p1).toMatchObject({
      decision: "approved",
      sanitizedArgs: { peerId: "policy_sentinel" },
      passedFields: ["peerId"],
    });
    expect(await p2).toMatchObject({
      decision: "denied",
      sanitizedArgs: { key: "k1" },
    });
    expect(gate.getPending()).toHaveLength(0);

    const ledger = gate.getAuditLedger();
    expect(ledger).toHaveLength(2);
    expect(ledger[0].decision).toBe("approved");
    expect(ledger[1].decision).toBe("denied");
    expect(Object.isFrozen(ledger[0])).toBe(true);
  });

  it("denyAll denies every pending request cleanly", async () => {
    const gate = new ConsentGate();
    const p = gate.request({
      actionName: "send_batch",
      targetOrigin: "https://example.org",
      effect: "irreversible",
    });
    expect(gate.denyAll()).toBe(1);
    expect((await p).decision).toBe("denied");
  });

  it("recursively scrubs secrets, emails, cards, and phones inside nested objects and arrays", () => {
    const dynToken = "otk_" + "R".repeat(24);
    const result = scrubPayload(
      {
        safe_meta: {
          note: "summary",
          nested_email: "ops@example.com",
          nested_secret: dynToken,
          items: [
            "clean entry",
            "call 415-555-0199 now",
            { card: "4532 1234 5678 9010" },
          ],
        },
        undeclared_top: "should_drop",
      },
      ["safe_meta"],
    );

    const serialized = JSON.stringify(result.sanitizedPayload);
    expect(serialized).not.toContain("ops@example.com");
    expect(serialized).not.toContain(dynToken);
    expect(serialized).not.toContain("415-555-0199");
    expect(serialized).not.toContain("4532 1234 5678 9010");
    expect(serialized).not.toContain("should_drop");
    expect(result.passedFields).toEqual([]);
    expect(result.partiallyRedactedFields).toEqual(["safe_meta"]);
    expect(result.redactedReasons.length).toBeGreaterThanOrEqual(4);
    expect(result.blockedFields.some((b) => b.field === "undeclared_top" && b.reason === "not_in_allowlist")).toBe(true);
    expect(result.blockedFields.some((b) => b.field === "safe_meta.nested_email" && b.reason === "email_redacted")).toBe(true);
    expect(result.blockedFields.some((b) => b.field === "safe_meta.nested_secret" && b.reason === "secret_detected")).toBe(true);
    expect(result.blockedFields.some((b) => b.field === "safe_meta.items[1]" && b.reason === "phone_redacted")).toBe(true);
    expect(result.blockedFields.some((b) => b.field === "safe_meta.items[2].card" && b.reason === "payment_number_detected")).toBe(true);
  });

  it("returns redactedReasons with preview metadata on top-level redactions", () => {
    const result = scrubPayload(
      { operator_email: "operator@example.org", note: "ok" },
      ["operator_email", "note"],
    );
    expect(result.passedFields).toEqual(["note"]);
    expect(result.redactedReasons).toEqual([
      { field: "operator_email", rule: "PII_EMAIL_MASKED", preview: "op***@example.org" },
    ]);
  });

  it("fails closed when nesting exceeds depth > 24 (P2 S-02)", () => {
    let deep: Record<string, unknown> = { leak: "sensitive_value_deep" };
    for (let i = 0; i < 27; i += 1) {
      deep = { child: deep };
    }
    const result = scrubPayload({ root: deep }, ["root"]);
    const serialized = JSON.stringify(result.sanitizedPayload);
    expect(serialized).toContain("[REDACTED_MAX_DEPTH]");
    expect(serialized).not.toContain("sensitive_value_deep");
    expect(result.passedFields).toEqual([]);
    expect(result.partiallyRedactedFields).toEqual(["root"]);
    expect(result.redactedReasons.some((r) => r.rule === "MAX_DEPTH_BLOCKED")).toBe(true);
  });

  it("denies all fields by default when allowedFields is omitted on ConsentGate.request (P2 S-02)", async () => {
    const gate = new ConsentGate();
    const pendingPromise = gate.request({
      actionName: "unlisted_dispatch",
      targetOrigin: "https://example.org",
      effect: "irreversible",
      args: { secret_field: "must_strip", foo: "bar" },
    });
    const req = gate.getPending()[0];
    expect(req.passedFields).toEqual([]);
    expect(req.argsPreview).toEqual({});
    expect(req.blockedFields).toHaveLength(2);
    gate.decide(req.id, "denied");
    const resolved = await pendingPromise;
    expect(resolved.sanitizedArgs).toEqual({});
  });

  it("scrubs numeric card numbers, unseparated E.164/CN phones, and canary_demo_ tokens (P2 S-02)", () => {
    const result = scrubPayload(
      {
        safe_count: 3,
        card_num: 4111222233334444,
        cn_phone: "+8613800138000",
        us_phone: "+14155552671",
        canary: "canary_demo_token_9x72",
        nested: { num: 4111222233334444, phone: "+8613800138000" },
      },
      ["safe_count", "card_num", "cn_phone", "us_phone", "canary", "nested"],
    );
    expect(result.passedFields).toEqual(["safe_count"]);
    expect(result.partiallyRedactedFields).toEqual(["nested"]);
    expect(result.sanitizedPayload.card_num).toBeUndefined();
    expect(result.sanitizedPayload.cn_phone).toBeUndefined();
    expect(result.sanitizedPayload.us_phone).toBeUndefined();
    expect(result.sanitizedPayload.canary).toBeUndefined();
    expect(JSON.stringify(result.sanitizedPayload.nested)).toBe(
      JSON.stringify({ num: "[REDACTED_CARD]", phone: "[REDACTED_PHONE]" }),
    );
    expect(result.redactedReasons.some((r) => r.rule === "CANARY_SECRET_BLOCKED")).toBe(true);
    expect(result.redactedReasons.some((r) => r.rule === "PII_CARD_BLOCKED")).toBe(true);
    expect(result.redactedReasons.some((r) => r.rule === "PII_PHONE_MASKED")).toBe(true);
  });

  it("records partiallyRedactedFields on immutable ConsentAuditEntry ledger", async () => {
    const gate = new ConsentGate();
    const p = gate.request({
      actionName: "dispatch_nested",
      targetOrigin: "https://example.org",
      effect: "irreversible",
      args: {
        clean_flag: "ok",
        meta: { contact: "ops-demo@example.invalid", note: "safe" },
      },
      allowedFields: ["clean_flag", "meta"],
    });
    const req = gate.getPending()[0];
    expect(req.passedFields).toEqual(["clean_flag"]);
    expect(req.partiallyRedactedFields).toEqual(["meta"]);
    gate.decide(req.id, "approved");
    await p;
    const entry = gate.getAuditLedger()[0];
    expect(entry.passedFields).toEqual(["clean_flag"]);
    expect(entry.partiallyRedactedFields).toEqual(["meta"]);
    expect(Object.isFrozen(entry)).toBe(true);
  });
});
