/**
 * Built-in registry of verified Open Agentic Web peer sites probed in Stage S1,
 * plus AgentMesh Lab's companion independent peer (Policy Sentinel).
 */

export interface VerifiedPeerEntry {
  readonly id: string;
  readonly name: string;
  readonly category: "companion" | "community";
  readonly description: string;
  readonly baseUrl: string;
  readonly manifestUrl: string;
  readonly networkName: string;
  readonly frontMan: string;
  readonly networkUrl: string;
  readonly agents: number;
  readonly agentTools: number;
  readonly hasBridge: boolean;
  readonly peerPolicy: string;
  readonly baselineManifestMs: number;
  readonly baselineNetworkMs: number;
  readonly cors: string;
}

export const COMPANION_POLICY_SENTINEL: VerifiedPeerEntry = {
  id: "policy_sentinel",
  name: "Policy Sentinel",
  category: "companion",
  description:
    "Independent compliance & privacy reviewer peer. Screens outbound payloads for secrets, PII, and allowlist violations.",
  baseUrl: "./peers/policy-sentinel/",
  manifestUrl: "./peers/policy-sentinel/agent-manifest.json",
  networkName: "policy_sentinel",
  frontMan: "policy_coordinator",
  networkUrl: "./peers/policy-sentinel/policy_sentinel.network.json",
  agents: 2,
  agentTools: 3,
  hasBridge: true,
  peerPolicy: "peer_policy:closed",
  baselineManifestMs: 12,
  baselineNetworkMs: 8,
  cors: "*",
};

export const VERIFIED_PEERS: readonly VerifiedPeerEntry[] = [
  COMPANION_POLICY_SENTINEL,
  {
    id: "agent_customs",
    name: "Agent Customs",
    category: "community",
    description: "Inspects cross-site agent manifests and enforces customs checks at origin borders.",
    baseUrl: "https://montbaga.github.io/agent-customs/",
    manifestUrl: "https://montbaga.github.io/agent-customs/agent-manifest.json",
    networkName: "agent_customs",
    frontMan: "customs_officer",
    networkUrl: "https://montbaga.github.io/agent-customs/agent_customs.network.json",
    agents: 2,
    agentTools: 6,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 722,
    baselineNetworkMs: 414,
    cors: "*",
  },
  {
    id: "nanda_seal_verifier",
    name: "NandaSeal Trust Studio",
    category: "community",
    description: "Multi-agent trust verification studio evaluating peer seals with an allowlist policy.",
    baseUrl: "https://cocvn157.github.io/nanda-seal/",
    manifestUrl: "https://cocvn157.github.io/nanda-seal/agent-manifest.json",
    networkName: "nanda_seal_verifier",
    frontMan: "trust_coordinator",
    networkUrl: "https://cocvn157.github.io/nanda-seal/nanda_seal_verifier.network.json",
    agents: 4,
    agentTools: 4,
    hasBridge: true,
    peerPolicy: "peer_policy:allowlist",
    baselineManifestMs: 636,
    baselineNetworkMs: 377,
    cors: "*",
  },
  {
    id: "shutdown_clerk",
    name: "Shutdown Clerk",
    category: "community",
    description: "Four-agent civic readiness desk coordinating shutdown continuity checklists.",
    baseUrl: "https://shutdown-clerk.pages.dev/",
    manifestUrl: "https://shutdown-clerk.pages.dev/agent-manifest.json",
    networkName: "shutdown_clerk",
    frontMan: "shutdown_clerk",
    networkUrl: "https://shutdown-clerk.pages.dev/shutdown_clerk.network.json",
    agents: 4,
    agentTools: 4,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 1321,
    baselineNetworkMs: 139,
    cors: "*",
  },
  {
    id: "deadline_desk",
    name: "Deadline Desk",
    category: "community",
    description: "Tracks filing deadlines and milestone schedules with seven grounded site actions.",
    baseUrl: "https://deadline-desk-agent.pages.dev/",
    manifestUrl: "https://deadline-desk-agent.pages.dev/agent-manifest.json",
    networkName: "deadline_desk",
    frontMan: "deadline_desk_assistant",
    networkUrl: "https://deadline-desk-agent.pages.dev/deadline_desk.network.json",
    agents: 2,
    agentTools: 7,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 1607,
    baselineNetworkMs: 151,
    cors: "*",
  },
  {
    id: "pricing_beacon",
    name: "Pricing Beacon",
    category: "community",
    description: "Lightweight pricing catalog hub exposing six read/query tools via action bridge.",
    baseUrl: "https://pricing-beacon-hub.github.io/",
    manifestUrl: "https://pricing-beacon-hub.github.io/agent-manifest.json",
    networkName: "pricing_beacon",
    frontMan: "pricing_librarian",
    networkUrl: "https://pricing-beacon-hub.github.io/pricing_beacon.network.json",
    agents: 1,
    agentTools: 6,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 630,
    baselineNetworkMs: 367,
    cors: "*",
  },
  {
    id: "bounty_desk",
    name: "Bounty Desk",
    category: "community",
    description: "Three-agent bounty triage desk with seven grounded tools and an action bridge.",
    baseUrl: "https://jdz-green.github.io/bounty-desk/",
    manifestUrl: "https://jdz-green.github.io/bounty-desk/agent-manifest.json",
    networkName: "bounty_desk",
    frontMan: "bounty_desk",
    networkUrl: "https://jdz-green.github.io/bounty-desk/bounty_desk.network.json",
    agents: 3,
    agentTools: 7,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 692,
    baselineNetworkMs: 911,
    cors: "*",
  },
  {
    id: "quakeshield_desk",
    name: "QuakeShield Desk",
    category: "community",
    description: "Seismic readiness coordinator exposing eleven grounded tools and an action bridge.",
    baseUrl: "https://ngominhtam1998.github.io/quakeshield-desk/",
    manifestUrl: "https://ngominhtam1998.github.io/quakeshield-desk/agent-manifest.json",
    networkName: "quakeshield_desk",
    frontMan: "readiness_coordinator",
    networkUrl: "https://ngominhtam1998.github.io/quakeshield-desk/quakeshield_desk.network.json",
    agents: 3,
    agentTools: 11,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 723,
    baselineNetworkMs: 379,
    cors: "*",
  },
  {
    id: "recall_check",
    name: "Recalled?",
    category: "community",
    description: "Product recall lookup assistant with four grounded tools and bridge support.",
    baseUrl: "https://chen931222.github.io/recalled/",
    manifestUrl: "https://chen931222.github.io/recalled/agent-manifest.json",
    networkName: "recall_check",
    frontMan: "recall_checker",
    networkUrl: "https://chen931222.github.io/recalled/recall_check.network.json",
    agents: 1,
    agentTools: 4,
    hasBridge: true,
    peerPolicy: "peer_policy:closed",
    baselineManifestMs: 672,
    baselineNetworkMs: 415,
    cors: "*",
  },
];

export function findPeerById(id: string): VerifiedPeerEntry | undefined {
  return VERIFIED_PEERS.find(
    (peer) => peer.id === id || peer.networkName === id || peer.name.toLowerCase() === id.toLowerCase(),
  );
}
