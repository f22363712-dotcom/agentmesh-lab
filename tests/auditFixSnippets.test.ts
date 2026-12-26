import { describe, expect, it } from "vitest";
import { getAuditFixRecipe } from "../src/core/auditFixSnippets";
import { scanSecrets } from "../src/core/secretGuard";

describe("auditFixSnippets", () => {
  const requiredCodes = [
    "S1",
    "S2",
    "M1",
    "M2",
    "M3",
    "M4",
    "M5",
    "L1",
    "N1",
    "N2",
    "N3",
    "N4",
    "N5",
    "N10",
    "N11",
    "N12",
    "F1",
  ];

  it("provides copyable, secret-free remediation snippets for every core check code", () => {
    for (const code of requiredCodes) {
      const recipe = getAuditFixRecipe(code, "https://shutdown-clerk.pages.dev/agent-manifest.json");
      expect(recipe, `Missing recipe for ${code}`).not.toBeNull();
      expect(recipe!.fileName.length).toBeGreaterThan(0);
      expect(recipe!.snippet.length).toBeGreaterThan(10);
      expect(scanSecrets(recipe!.snippet), `Secret hit in recipe ${code}`).toHaveLength(0);
    }
  });

  it("returns targeted M4 HTTPS router fix and N10 grounded actions fix", () => {
    const m4 = getAuditFixRecipe("M4", "https://shutdown-clerk.pages.dev/");
    expect(m4?.snippet).toContain("https://api.otari.ai/api/v1");
    expect(m4?.snippet).not.toContain("browser://local");

    const n10 = getAuditFixRecipe("N10", "https://shutdown-clerk.pages.dev/");
    expect(n10?.snippet).toContain("website_inspect_status");
    expect(n10?.snippet).toContain("./site-actions.js");
    expect(n10?.snippet).toContain('"toolbox": "website_inspect_status"');
    expect(n10?.snippet).not.toContain("network_agent_tools");

    const s2 = getAuditFixRecipe("S2", "http://127.0.0.1:4173/");
    expect(s2?.snippet).toContain("your-site.example.dev");
    expect(s2?.snippet).not.toContain("127.0.0.1");
  });

  it("returns null for unknown check codes", () => {
    expect(getAuditFixRecipe("Z99")).toBeNull();
  });
});
