export type Role = "analyst" | "clinical" | "admin";

export type Priority = "High" | "Medium" | "Low";

export type AssetStatus =
  | "New"
  | "Assigned"
  | "In progress"
  | "Mitigated"
  | "Accepted risk";

export type LinkKind = "network" | "dependency" | "data";

export interface Asset {
  id: string;
  name: string;
  department: string;
  finding: string;
  deviceType: string;
  owner: string;
  zone: string;
  careService: string;
  severity: number;
  exploitability: number;
  exposure: number;
  careCriticality: number;
  dataSensitivity: number;
  downtimeTolerance: number;
  redundancy: number;
  confidence: number;
  status: AssetStatus;
  evidence: string[];
  createdAt: string;
}

export interface Link {
  from: string;
  to: string;
  kind: LinkKind;
  strength: number;
}

export type AlertStatus = "Open" | "Acknowledged" | "In progress" | "Resolved";

export interface Alert {
  id: string;
  assetId: string;
  title: string;
  detail: string;
  createdAt: string;
  status: AlertStatus;
}

export interface AuditEvent {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface Weights {
  severity: number;
  exploitability: number;
  exposure: number;
  careCriticality: number;
  dataSensitivity: number;
  downtime: number;
  redundancy: number;
}

export interface Controls {
  patch: boolean;
  segmentation: boolean;
  mfa: boolean;
  backup: boolean;
  monitoring: boolean;
  removeAdmin: boolean;
}

export interface Factor {
  key: keyof Weights;
  label: string;
  value: number;
  contribution: number;
  weight: number;
}

export interface RiskBreakdown {
  score: number;
  priority: Priority;
  factors: Factor[];
}

export interface SimResult extends RiskBreakdown {
  controls: Controls;
  delta: number;
  effort: number;
  downtimeMinutes: number;
  residualCareImpact: number;
}

export interface Drill {
  id: string;
  title: string;
  entryAssetId: string;
  summary: string;
  objective: string;
  controls: Controls;
}

export interface AttackPathResult {
  reachable: string[];
  edges: string[];
  departments: string[];
  careServices: string[];
  blockedBySegmentation: number;
}

export interface ComplianceControl {
  framework: string;
  control: string;
  title: string;
  requirement: string;
  covered: boolean;
  evidence: string;
}

export interface ChatSource {
  label: string;
  detail: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: ChatSource[];
  mode?: "llm" | "local";
  at: string;
}

export interface AssistantContext {
  question: string;
  role: Role;
  topRisks: Array<{
    id: string;
    name: string;
    department: string;
    finding: string;
    careService: string;
    score: number;
    priority: Priority;
    status: AssetStatus;
  }>;
  blastRadius: {
    entry: string;
    reachable: string[];
    edges: string[];
    departments: string[];
    careServices: string[];
    blockedBySegmentation: number;
  };
  controls: Controls;
  activeDrill: string | null;
}
