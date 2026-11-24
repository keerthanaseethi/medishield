import { seedWeights } from "./data";
import type {
  Asset,
  AttackPathResult,
  ComplianceControl,
  Controls,
  Factor,
  Link,
  Priority,
  RiskBreakdown,
  Role,
  SimResult,
  Weights,
} from "./types";

const clamp = (value: number, min = 0, max = 10) =>
  Math.max(min, Math.min(max, value));

const factorLabels: Record<keyof Weights, string> = {
  severity: "Technical severity",
  exploitability: "Exploitability",
  exposure: "Network exposure",
  careCriticality: "Care criticality",
  dataSensitivity: "Data sensitivity",
  downtime: "Downtime sensitivity",
  redundancy: "Fallback gap",
};

export function normalizeWeights(weights: Weights): Weights {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
  if (total <= 0) return seedWeights;
  return {
    severity: weights.severity / total,
    exploitability: weights.exploitability / total,
    exposure: weights.exposure / total,
    careCriticality: weights.careCriticality / total,
    dataSensitivity: weights.dataSensitivity / total,
    downtime: weights.downtime / total,
    redundancy: weights.redundancy / total,
  };
}

export function priorityFor(score: number): Priority {
  if (score >= 70) return "High";
  if (score >= 40) return "Medium";
  return "Low";
}

export function riskColor(priority: Priority): string {
  if (priority === "High") return "#c43d3d";
  if (priority === "Medium") return "#c78719";
  return "#1c8a72";
}

export function assess(asset: Asset, weights: Weights): RiskBreakdown {
  const normalized = normalizeWeights(weights);
  const raw: Array<[keyof Weights, number]> = [
    ["severity", asset.severity],
    ["exploitability", asset.exploitability],
    ["exposure", asset.exposure],
    ["careCriticality", asset.careCriticality],
    ["dataSensitivity", asset.dataSensitivity],
    ["downtime", 10 - asset.downtimeTolerance],
    ["redundancy", 10 - asset.redundancy],
  ];
  const factors: Factor[] = raw.map(([key, value]) => ({
    key,
    label: factorLabels[key],
    value: clamp(value),
    weight: normalized[key],
    contribution: Math.round(value * normalized[key] * 10),
  }));
  const score = Math.round(
    factors.reduce((sum, factor) => sum + factor.value * factor.weight, 0) * 10,
  );
  return { score, priority: priorityFor(score), factors };
}

function applyControls(asset: Asset, controls: Controls): Asset {
  return {
    ...asset,
    severity: controls.patch
      ? clamp(asset.severity - 5)
      : asset.severity,
    exploitability: clamp(
      asset.exploitability -
        (controls.patch ? 5 : 0) -
        (controls.mfa ? 3 : 0) -
        (controls.monitoring ? 1 : 0) -
        (controls.removeAdmin ? 1 : 0),
    ),
    exposure: clamp(
      asset.exposure -
        (controls.segmentation ? 4 : 0) -
        (controls.removeAdmin ? 2 : 0) -
        (controls.monitoring ? 1 : 0),
    ),
    redundancy: clamp(asset.redundancy + (controls.backup ? 4 : 0)),
    downtimeTolerance: clamp(asset.downtimeTolerance + (controls.backup ? 2 : 0)),
  };
}

export function simulate(
  asset: Asset,
  weights: Weights,
  controls: Controls,
): SimResult {
  const baseline = assess(asset, weights);
  const simulatedAsset = applyControls(asset, controls);
  const simulated = assess(simulatedAsset, weights);
  const effort =
    (controls.patch ? 4 : 0) +
    (controls.segmentation ? 3 : 0) +
    (controls.mfa ? 2 : 0) +
    (controls.backup ? 3 : 0) +
    (controls.monitoring ? 2 : 0) +
    (controls.removeAdmin ? 2 : 0);
  const downtimeMinutes =
    (controls.patch ? 45 : 0) +
    (controls.segmentation ? 15 : 0) +
    (controls.backup ? 20 : 0) +
    (controls.removeAdmin ? 10 : 0);
  return {
    ...simulated,
    controls,
    delta: baseline.score - simulated.score,
    effort,
    downtimeMinutes,
    residualCareImpact: Math.round(
      simulatedAsset.careCriticality * 10 -
        simulatedAsset.redundancy * 3 -
        simulatedAsset.downtimeTolerance * 2,
    ),
  };
}

export function commitControls(asset: Asset, controls: Controls): Asset {
  return {
    ...applyControls(asset, controls),
    status: "Mitigated",
  };
}

export function attackPath(
  assets: Asset[],
  links: Link[],
  entryId: string,
  controls: Controls,
): AttackPathResult {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const entry = byId.get(entryId);
  const reachable = entry ? [entryId] : [];
  const edges: string[] = [];
  const queue = entry ? [entryId] : [];
  let blockedBySegmentation = 0;

  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const link of links) {
      if (link.from !== current || reachable.includes(link.to)) continue;
      const source = byId.get(link.from);
      const target = byId.get(link.to);
      if (!source || !target) continue;
      const crossesZone = source.zone !== target.zone;
      if (controls.segmentation && link.kind === "network" && crossesZone) {
        blockedBySegmentation += 1;
        continue;
      }
      if (controls.mfa && link.kind === "network" && link.strength < 0.75) {
        blockedBySegmentation += 1;
        continue;
      }
      reachable.push(link.to);
      edges.push(`${link.from}->${link.to}`);
      queue.push(link.to);
    }
  }

  const reachedAssets = reachable
    .map((id) => byId.get(id))
    .filter((asset): asset is Asset => Boolean(asset));

  return {
    reachable,
    edges,
    departments: Array.from(new Set(reachedAssets.map((asset) => asset.department))),
    careServices: Array.from(new Set(reachedAssets.map((asset) => asset.careService))),
    blockedBySegmentation,
  };
}

export function complianceControls(
  assets: Asset[],
  auditCount: number,
): ComplianceControl[] {
  const mitigated = assets.filter((asset) => asset.status === "Mitigated").length;
  const assigned = assets.filter((asset) => asset.status !== "New").length;
  const redundant = assets.filter((asset) => asset.redundancy >= 6).length;
  const tolerant = assets.filter((asset) => asset.downtimeTolerance >= 5).length;
  const evidenceRich = assets.filter((asset) => asset.evidence.length >= 3).length;
  const monitored = assets.filter((asset) => asset.confidence >= 85).length;
  const total = Math.max(assets.length, 1);
  const pct = (count: number) => Math.round((count / total) * 100);

  return [
    {
      framework: "NIST CSF",
      control: "ID.AM-1",
      title: "Inventory of assets",
      requirement: "Maintain an inventory of clinical and administrative assets.",
      covered: true,
      evidence: `${assets.length} assets in the current inventory`,
    },
    {
      framework: "NIST CSF",
      control: "PR.AC-4",
      title: "Least privilege access",
      requirement: "Restrict privileged access to authorised roles.",
      covered: pct(mitigated) >= 40,
      evidence: `${pct(mitigated)}% of assets have a simulated mitigation applied`,
    },
    {
      framework: "NIST CSF",
      control: "DE.CM-1",
      title: "Continuous monitoring",
      requirement: "Monitor networks and clinical systems for anomalies.",
      covered: pct(monitored) >= 50,
      evidence: `${pct(monitored)}% of assets have high-confidence telemetry`,
    },
    {
      framework: "NIST CSF",
      control: "RS.MA-1",
      title: "Triage and assignment",
      requirement: "Triage detected events and assign an owner.",
      covered: pct(assigned) >= 40,
      evidence: `${pct(assigned)}% of findings are assigned or in progress`,
    },
    {
      framework: "ISO 27001",
      control: "A.8.9",
      title: "Configuration management",
      requirement: "Define and enforce approved configurations.",
      covered: pct(mitigated) >= 30,
      evidence: `${pct(mitigated)}% of assets have an approved simulated baseline`,
    },
    {
      framework: "ISO 27001",
      control: "A.5.29",
      title: "Business continuity",
      requirement: "Maintain continuity of critical services.",
      covered: pct(redundant) >= 50 && pct(tolerant) >= 50,
      evidence: `${pct(redundant)}% redundant, ${pct(tolerant)}% tolerate downtime`,
    },
    {
      framework: "NABH-style",
      control: "IT-04",
      title: "Patient-care continuity",
      requirement: "Protect clinical services essential to patient safety.",
      covered: pct(tolerant) >= 60,
      evidence: `${pct(tolerant)}% of services have acceptable downtime tolerance`,
    },
    {
      framework: "HIPAA",
      control: "164.312(a)(1)",
      title: "Access control",
      requirement: "Limit access to electronic protected health information.",
      covered: pct(mitigated) >= 50,
      evidence: `${pct(mitigated)}% of sensitive assets have mitigated access paths`,
    },
    {
      framework: "Evidence",
      control: "EV-01",
      title: "Evidence quality",
      requirement: "Support each finding with inspectable evidence.",
      covered: pct(evidenceRich) >= 70,
      evidence: `${pct(evidenceRich)}% of assets have three or more evidence items`,
    },
    {
      framework: "Audit",
      control: "AU-01",
      title: "Decision audit trail",
      requirement: "Record actions and rationale for risk decisions.",
      covered: auditCount > 0,
      evidence: `${auditCount} recorded decisions in this session`,
    },
  ];
}

export function executiveBrief(
  assets: Asset[],
  weights: Weights,
  controls: Controls,
  blast: AttackPathResult,
  role: Role,
): string {
  const ranked = assets
    .map((asset) => ({ asset, ...assess(asset, weights) }))
    .sort((a, b) => b.score - a.score);
  const top = ranked.slice(0, 3);
  const high = ranked.filter((item) => item.priority === "High").length;
  const avg = ranked.length
    ? Math.round(ranked.reduce((sum, item) => sum + item.score, 0) / ranked.length)
    : 0;
  const activeControls = Object.entries(controls)
    .filter(([, value]) => value)
    .map(([key]) => key.replace(/([A-Z])/g, " $1").toLowerCase());
  const controlText = activeControls.length > 0 ? activeControls.join(", ") : "no controls";

  return `${role === "clinical" ? "Clinical engineering" : role === "admin" ? "Hospital administration" : "Security operations"} summary: ${assets.length} synthetic assets are monitored, with ${high} high-priority findings and an average care-aware risk score of ${avg}/100. The top three priorities are ${top.map((item) => `${item.asset.name} (${item.score}, ${item.asset.department})`).join("; ")}. The current scenario applies ${controlText}. The modelled blast radius reaches ${blast.reachable.length} assets across ${blast.departments.length} departments and ${blast.careServices.length} care services${controls.segmentation ? `, with ${blast.blockedBySegmentation} lateral paths blocked by segmentation` : ""}. Recommended next step: approve a clinical-engineering-reviewed maintenance window for the highest-scoring care-critical asset, then verify fallback readiness before applying any real change. This is a transparent rules-based prototype using synthetic data, not a validated clinical or security assessment.`;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const hours = date.getUTCHours();
  const hour12 = hours % 12 || 12;
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  const meridiem = hours >= 12 ? "PM" : "AM";
  return `${months[date.getUTCMonth()]} ${date.getUTCDate()}, ${String(hour12).padStart(2, "0")}:${minutes} ${meridiem}`;
}

export function downloadText(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function csvEscape(value: string | number): string {
  return `"${String(value).replace(/"/g, '""')}"`;
}
