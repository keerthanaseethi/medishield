import type { AssistantContext, ChatSource } from "./types";

export function contextToText(context: AssistantContext): string {
  const top = context.topRisks
    .map(
      (item, index) =>
        `${index + 1}. ${item.name} (${item.id}) | ${item.department} | ${item.finding} | ${item.careService} | score ${item.score} | ${item.priority} | status ${item.status}`,
    )
    .join("\n");
  const controls = Object.entries(context.controls)
    .filter(([, enabled]) => enabled)
    .map(([key]) => key)
    .join(", ");

  return `Role: ${context.role}
Active drill: ${context.activeDrill ?? "none"}
Active controls: ${controls || "none"}
Top risks:
${top || "No assets"}
Blast radius entry: ${context.blastRadius.entry}
Reachable assets: ${context.blastRadius.reachable.join(", ") || "none"}
Departments: ${context.blastRadius.departments.join(", ") || "none"}
Care services: ${context.blastRadius.careServices.join(", ") || "none"}
Active paths: ${context.blastRadius.edges.length}
Blocked paths: ${context.blastRadius.blockedBySegmentation}`;
}

export function systemPrompt(context: AssistantContext): string {
  return `You are MediShield Ask, an assistant inside a healthcare cybersecurity prototype.
Use only the supplied synthetic context. Never invent assets, CVEs, patients, signals, or clinical facts.
Prefer patient-safety impact over raw technical severity. Be concise and operational.
Always state that this is a rules-based prototype with synthetic data and no live scanning.
Answer in no more than 150 words unless the user asks for a report.

CONTEXT:
${contextToText(context)}`;
}

export function localAnswer(context: AssistantContext): {
  answer: string;
  sources: ChatSource[];
} {
  const question = context.question.toLowerCase();
  const top = context.topRisks;
  const first = top[0];
  const sources: ChatSource[] = top.slice(0, 3).map((item) => ({
    label: item.name,
    detail: `${item.finding} · ${item.department} · score ${item.score}/100`,
  }));

  if (question.includes("executive") || question.includes("brief") || question.includes("summary")) {
    return {
      answer: `Executive brief: ${top.length} synthetic assets are tracked, with ${top.filter((item) => item.priority === "High").length} high-priority findings. The leading concern is ${first ? `${first.name} (${first.score}/100, ${first.department})` : "not available"}. The modelled scenario reaches ${context.blastRadius.reachable.length} assets across ${context.blastRadius.departments.length} departments and ${context.blastRadius.careServices.length} care services. Prioritise care-critical assets first, then validate fallback procedures with clinical engineering before any real maintenance. This is a transparent rules-based prototype using synthetic data, not a validated clinical or security assessment.`,
      sources,
    };
  }

  if (question.includes("blast") || question.includes("radius") || question.includes("lateral") || question.includes("spread")) {
    return {
      answer: `From ${context.blastRadius.entry}, the current model reaches ${context.blastRadius.reachable.length} assets: ${context.blastRadius.reachable.join(", ") || "none"}. Affected departments are ${context.blastRadius.departments.join(", ") || "none"}, and care services exposed are ${context.blastRadius.careServices.join(", ") || "none"}. ${context.controls.segmentation ? `Segmentation is active and blocks ${context.blastRadius.blockedBySegmentation} cross-zone path(s).` : "Enable segmentation to see how cross-zone lateral movement is reduced."} This is a synthetic graph simulation, not a live attack.`,
      sources: [
        {
          label: "Blast-radius model",
          detail: `${context.blastRadius.edges.length} active paths · ${context.blastRadius.blockedBySegmentation} blocked`,
        },
      ],
    };
  }

  if (question.includes("segment") || question.includes("control") || question.includes("change")) {
    return {
      answer: `Segmentation reduces network-path exposure, especially for DMZ-to-clinical links. MFA lowers exploitability on network paths. Patching reduces severity and exploitability, while backup improves redundancy and downtime tolerance. The most useful combined scenario for this demo is segmentation plus MFA plus a vendor-approved patch for the highest-ranked care-critical asset. Scores are illustrative and do not verify that a fix is clinically safe.`,
      sources: [
        { label: "Scenario engine", detail: "Controls modify factors before score recalculation" },
      ],
    };
  }

  if (first) {
    return {
      answer: `Start with ${first.name} in ${first.department}. It is ranked first because its care-aware score is ${first.score}/100 (${first.priority}), driven by ${first.finding.toLowerCase()} and a critical ${first.careService.toLowerCase()} dependency. Assign clinical engineering and IT jointly, confirm a fallback procedure, then model a vendor-approved patch or segmentation before scheduling maintenance. Do not treat this as a validated clinical decision: the prototype uses synthetic data and transparent rules only.`,
      sources,
    };
  }

  return {
    answer: "No assets are available in the current synthetic inventory. Add an asset or reset the demo data to continue. This prototype uses synthetic data and does not perform live scanning.",
    sources: [],
  };
}
