"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Check,
  ChevronRight,
  ClipboardCheck,
  Database,
  Download,
  FileText,
  HeartPulse,
  History,
  LayoutDashboard,
  Menu,
  Network,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  Send,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  Upload,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  assistantPrompts,
  roleCopy,
  seedAlerts,
  seedAssets,
  seedControls,
  seedDrills,
  seedLinks,
  seedWeights,
} from "../../lib/medishield/data";
import { localAnswer } from "../../lib/medishield/assistant";
import {
  assess,
  attackPath,
  commitControls,
  complianceControls,
  csvEscape,
  downloadText,
  executiveBrief,
  formatTime,
  riskColor,
  simulate,
} from "../../lib/medishield/risk";
import type {
  Alert,
  Asset,
  AssetStatus,
  AuditEvent,
  ChatMessage,
  Controls,
  Link,
  Priority,
  Role,
  Weights,
} from "../../lib/medishield/types";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Meter,
  Modal,
  StatCard,
  Toggle,
} from "./ui";

type Section =
  | "overview"
  | "assets"
  | "queue"
  | "simulator"
  | "twin"
  | "drills"
  | "assistant"
  | "compliance"
  | "reports"
  | "guardrails";

interface PersistedState {
  assets: Asset[];
  links: Link[];
  alerts: Alert[];
  audit: AuditEvent[];
  weights: Weights;
  role: Role;
  apiKey: string;
  model: string;
}

const STORAGE_KEY = "medishield-prototype-v3";

const navItems: Array<{ id: Section; label: string; icon: LucideIcon }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "assets", label: "Asset inventory", icon: Server },
  { id: "queue", label: "Risk queue", icon: AlertTriangle },
  { id: "simulator", label: "Scenario lab", icon: SlidersHorizontal },
  { id: "twin", label: "Digital twin", icon: Network },
  { id: "drills", label: "Drill library", icon: PlayCircle },
  { id: "assistant", label: "MediShield Ask", icon: Bot },
  { id: "compliance", label: "Compliance", icon: ClipboardCheck },
  { id: "reports", label: "Reports & audit", icon: FileText },
  { id: "guardrails", label: "Guardrails", icon: ShieldCheck },
];

const initialAudit: AuditEvent[] = [
  {
    id: "AUD-01",
    at: "2026-11-23T06:00:00.000Z",
    actor: "System",
    action: "Loaded synthetic inventory",
    detail: "10 demo assets across 10 departments were loaded into the prototype.",
  },
];

const welcomeMessage: ChatMessage = {
  id: "MSG-WELCOME",
  role: "assistant",
  content:
    "I am MediShield Ask. I can explain the current risk queue, model blast radius, and draft an executive brief using only this synthetic demo context. Try one of the suggested questions.",
  mode: "local",
  at: "2026-11-23T06:00:00.000Z",
};

const sampleImport = `name,department,finding,deviceType,owner,zone,careService,severity,exploitability,exposure,careCriticality,dataSensitivity,downtimeTolerance,redundancy,confidence
Infusion pump cluster,ICU,Outdated firmware,Medical device,Clinical Engineering,Clinical Network,Medication delivery,7,6,6,9,7,3,4,84`;

const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 9).toUpperCase()}`;

const asNumber = (value: FormDataEntryValue | null, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.min(10, parsed)) : fallback;
};

const asText = (value: FormDataEntryValue | null, fallback = "") =>
  typeof value === "string" && value.trim() ? value.trim() : fallback;

export default function MediShieldApp() {
  const [assets, setAssets] = useState<Asset[]>(seedAssets);
  const [links, setLinks] = useState<Link[]>(seedLinks);
  const [alerts, setAlerts] = useState<Alert[]>(seedAlerts);
  const [audit, setAudit] = useState<AuditEvent[]>(initialAudit);
  const [weights, setWeights] = useState<Weights>(seedWeights);
  const [controls, setControls] = useState<Controls>(seedControls);
  const [role, setRole] = useState<Role>("analyst");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("gpt-4o-mini");
  const [activeSection, setActiveSection] = useState<Section>("overview");
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "all">("all");
  const [statusFilter, setStatusFilter] = useState<AssetStatus | "all">("all");
  const [sortKey, setSortKey] = useState<"score" | "name" | "department">("score");
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>("A-101");
  const [evidenceAssetId, setEvidenceAssetId] = useState<string | null>(null);
  const [graphEntry, setGraphEntry] = useState("A-105");
  const [graphNodeId, setGraphNodeId] = useState("A-105");
  const [activeDrill, setActiveDrill] = useState<string | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([welcomeMessage]);
  const [question, setQuestion] = useState("");
  const [thinking, setThinking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [serverLlm, setServerLlm] = useState<{ configured: boolean; model: string } | null>(null);

  useEffect(() => {
    let saved: Partial<PersistedState> | null = null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) saved = JSON.parse(raw) as Partial<PersistedState>;
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    queueMicrotask(() => {
      if (saved) {
        if (Array.isArray(saved.assets)) setAssets(saved.assets);
        if (Array.isArray(saved.links)) setLinks(saved.links);
        if (Array.isArray(saved.alerts)) setAlerts(saved.alerts);
        if (Array.isArray(saved.audit)) setAudit(saved.audit);
        if (saved.weights) setWeights(saved.weights);
        if (saved.role) setRole(saved.role);
        if (typeof saved.apiKey === "string") setApiKey(saved.apiKey);
        if (typeof saved.model === "string") setModel(saved.model);
      }
      setHydrated(true);
    });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const state: PersistedState = {
      assets,
      links,
      alerts,
      audit,
      weights,
      role,
      apiKey,
      model,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [assets, links, alerts, audit, weights, role, apiKey, model, hydrated]);

  useEffect(() => {
    fetch("/api/ask")
      .then((response) => response.json() as Promise<{ configured?: boolean; model?: string }>)
      .then((data) => {
        setServerLlm({
          configured: Boolean(data.configured),
          model: data.model || "gpt-4o-mini",
        });
      })
      .catch(() => setServerLlm({ configured: false, model: "gpt-4o-mini" }));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const addAudit = useCallback(
    (action: string, detail: string) => {
      setAudit((previous) => [
        {
          id: uid("AUD"),
          at: new Date().toISOString(),
          actor: roleCopy[role].label,
          action,
          detail,
        },
        ...previous,
      ]);
    },
    [role],
  );

  const assessed = useMemo(
    () => assets.map((asset) => ({ asset, ...assess(asset, weights) })),
    [assets, weights],
  );

  const ranked = useMemo(
    () => [...assessed].sort((a, b) => b.score - a.score),
    [assessed],
  );

  const queue = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = assessed.filter(({ asset, priority }) => {
      const matchesTerm =
        !term ||
        [asset.name, asset.department, asset.finding, asset.owner, asset.careService]
          .join(" ")
          .toLowerCase()
          .includes(term);
      return (
        matchesTerm &&
        (priorityFilter === "all" || priority === priorityFilter) &&
        (statusFilter === "all" || asset.status === statusFilter)
      );
    });
    return filtered.sort((a, b) => {
      if (sortKey === "name") return a.asset.name.localeCompare(b.asset.name);
      if (sortKey === "department") return a.asset.department.localeCompare(b.asset.department);
      return b.score - a.score;
    });
  }, [assessed, search, priorityFilter, statusFilter, sortKey]);

  const selectedAsset =
    assets.find((asset) => asset.id === selectedAssetId) ?? ranked[0]?.asset ?? null;
  const selectedAssessment = selectedAsset
    ? assess(selectedAsset, weights)
    : null;
  const simResult = selectedAsset ? simulate(selectedAsset, weights, controls) : null;
  const blast = useMemo(
    () => attackPath(assets, links, graphEntry || ranked[0]?.asset.id || "", controls),
    [assets, links, graphEntry, controls, ranked],
  );
  const compliance = useMemo(
    () => complianceControls(assets, audit.length),
    [assets, audit.length],
  );
  const brief = useMemo(
    () => executiveBrief(assets, weights, controls, blast, role),
    [assets, weights, controls, blast, role],
  );

  const departmentStats = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const item of assessed) {
      const current = map.get(item.asset.department) ?? { count: 0, total: 0 };
      current.count += 1;
      current.total += item.score;
      map.set(item.asset.department, current);
    }
    return Array.from(map, ([department, value]) => ({
      department,
      count: value.count,
      average: Math.round(value.total / value.count),
    })).sort((a, b) => b.average - a.average);
  }, [assessed]);

  const highCount = assessed.filter((item) => item.priority === "High").length;
  const criticalCount = assets.filter((asset) => asset.careCriticality >= 9).length;
  const averageScore = assessed.length
    ? Math.round(assessed.reduce((sum, item) => sum + item.score, 0) / assessed.length)
    : 0;
  const llmEnabled = Boolean(apiKey || serverLlm?.configured);
  const activeControlLabels = Object.entries(controls)
    .filter(([, enabled]) => enabled)
    .map(([key]) => key.replace(/([A-Z])/g, " $1").toLowerCase());

  const buildContext = (text: string) => ({
    question: text,
    role,
    topRisks: ranked.slice(0, 5).map(({ asset, score, priority }) => ({
      id: asset.id,
      name: asset.name,
      department: asset.department,
      finding: asset.finding,
      careService: asset.careService,
      score,
      priority,
      status: asset.status,
    })),
    blastRadius: {
      entry: assets.find((asset) => asset.id === graphEntry)?.name || "none",
      reachable: blast.reachable
        .map((id) => assets.find((asset) => asset.id === id)?.name || id)
        .slice(0, 12),
      edges: blast.edges,
      departments: blast.departments,
      careServices: blast.careServices,
      blockedBySegmentation: blast.blockedBySegmentation,
    },
    controls,
    activeDrill,
  });

  const sendQuestion = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || thinking) return;
    const context = buildContext(trimmed);
    const userMessage: ChatMessage = {
      id: uid("MSG"),
      role: "user",
      content: trimmed,
      at: new Date().toISOString(),
    };
    const history = chat
      .slice(-6)
      .map(({ role: messageRole, content }) => ({ role: messageRole, content }));
    setChat((previous) => [...previous, userMessage]);
    setQuestion("");
    setThinking(true);

    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context,
          apiKey: apiKey || undefined,
          model: model || undefined,
          history,
        }),
      });
      const data = (await response.json()) as {
        answer?: string;
        sources?: Array<{ label: string; detail: string }>;
        mode?: "llm" | "local";
        notice?: string;
        model?: string;
      };
      setChat((previous) => [
        ...previous,
        {
          id: uid("MSG"),
          role: "assistant",
          content:
            data.answer ||
            "I could not produce an answer. The prototype remains in local reasoning mode.",
          sources: data.sources,
          mode: data.mode || "local",
          at: new Date().toISOString(),
        },
      ]);
      if (data.notice) setNotice(data.notice);
      if (data.mode === "llm" && data.model) setModel(data.model);
    } catch {
      const fallback = localAnswer(context);
      setChat((previous) => [
        ...previous,
        {
          id: uid("MSG"),
          role: "assistant",
          content: fallback.answer,
          sources: fallback.sources,
          mode: "local",
          at: new Date().toISOString(),
        },
      ]);
      setNotice("Assistant endpoint unavailable. Used local reasoning fallback.");
    } finally {
      setThinking(false);
    }
  };

  const updateStatus = (assetId: string, status: AssetStatus) => {
    const asset = assets.find((item) => item.id === assetId);
    if (!asset) return;
    setAssets((previous) =>
      previous.map((item) => (item.id === assetId ? { ...item, status } : item)),
    );
    addAudit("Updated triage status", `${asset.name} moved to ${status}.`);
  };

  const applyScenario = () => {
    if (!selectedAsset || !simResult) return;
    setAssets((previous) =>
      previous.map((asset) =>
        asset.id === selectedAsset.id ? commitControls(asset, controls) : asset,
      ),
    );
    setAlerts((previous) => [
      {
        id: uid("EVT"),
        assetId: selectedAsset.id,
        title: "Simulated mitigation applied",
        detail: `${activeControlLabels.join(", ") || "No controls"} reduced modelled risk by ${simResult.delta} points.`,
        createdAt: new Date().toISOString(),
        status: "Resolved",
      },
      ...previous,
    ]);
    addAudit(
      "Applied simulated controls",
      `${selectedAsset.name}: ${activeControlLabels.join(", ") || "no controls"}; score ${selectedAssessment?.score ?? 0} to ${simResult.score}.`,
    );
    setNotice(
      `Scenario applied to ${selectedAsset.name} in the synthetic model. No real device was changed.`,
    );
  };

  const runDrill = (drillId: string) => {
    const drill = seedDrills.find((item) => item.id === drillId);
    if (!drill) return;
    setControls({ ...drill.controls });
    setGraphEntry(drill.entryAssetId);
    setGraphNodeId(drill.entryAssetId);
    setSelectedAssetId(drill.entryAssetId);
    setActiveDrill(drill.id);
    setActiveSection("simulator");
    addAudit("Started drill", `${drill.title} from ${drill.entryAssetId}.`);
    setNotice(`${drill.title} loaded. Review the blast radius and residual risk.`);
  };

  const resetScenario = () => {
    setControls({ ...seedControls });
    setActiveDrill(null);
    setGraphEntry(ranked[0]?.asset.id || "A-105");
    setGraphNodeId(ranked[0]?.asset.id || "A-105");
    setNotice("Scenario reset to baseline.");
  };

  const resetDemo = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setAssets(seedAssets);
    setLinks(seedLinks);
    setAlerts(seedAlerts);
    setAudit(initialAudit);
    setWeights(seedWeights);
    setControls(seedControls);
    setRole("analyst");
    setApiKey("");
    setActiveDrill(null);
    setSelectedAssetId("A-101");
    setEvidenceAssetId(null);
    setGraphEntry("A-105");
    setGraphNodeId("A-105");
    setChat([welcomeMessage]);
    setNotice("Demo reset to the original synthetic dataset.");
  };

  const addAsset = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const asset: Asset = {
      id: uid("A"),
      name: asText(form.get("name"), "New asset"),
      department: asText(form.get("department"), "General"),
      finding: asText(form.get("finding"), "New synthetic finding"),
      deviceType: asText(form.get("deviceType"), "Workstation"),
      owner: asText(form.get("owner"), "IT Operations"),
      zone: asText(form.get("zone"), "Clinical Network"),
      careService: asText(form.get("careService"), "General operations"),
      severity: asNumber(form.get("severity"), 5),
      exploitability: asNumber(form.get("exploitability"), 5),
      exposure: asNumber(form.get("exposure"), 5),
      careCriticality: asNumber(form.get("careCriticality"), 5),
      dataSensitivity: asNumber(form.get("dataSensitivity"), 5),
      downtimeTolerance: asNumber(form.get("downtimeTolerance"), 5),
      redundancy: asNumber(form.get("redundancy"), 5),
      confidence: asNumber(form.get("confidence"), 80),
      status: "New",
      evidence: [
        asText(form.get("evidence"), "Synthetic evidence supplied by demo operator."),
      ],
      createdAt: new Date().toISOString(),
    };
    setAssets((previous) => [asset, ...previous]);
    addAudit("Added asset", `${asset.name} added to the synthetic inventory.`);
    setShowAdd(false);
    setSelectedAssetId(asset.id);
    setNotice(`${asset.name} added to the inventory.`);
  };

  const importAssets = () => {
    try {
      const text = importText.trim();
      if (!text) throw new Error("Paste JSON or CSV data first.");
      let rows: Record<string, unknown>[];
      if (text.startsWith("[")) {
        const parsed = JSON.parse(text) as Record<string, unknown>[];
        if (!Array.isArray(parsed)) throw new Error("JSON must be an array.");
        rows = parsed;
      } else {
        const lines = text.split(/\r?\n/).filter((line) => line.trim());
        if (lines.length < 2) throw new Error("CSV needs a header and at least one row.");
        const headers = lines[0].split(",").map((value) => value.trim().toLowerCase());
        rows = lines.slice(1).map((line) => {
          const values = line.split(",").map((value) => value.trim());
          return Object.fromEntries(headers.map((header, index) => [header, values[index]]));
        });
      }
      const value = (row: Record<string, unknown>, key: string, fallback = "") =>
        String(row[key] ?? fallback).trim() || fallback;
      const number = (row: Record<string, unknown>, key: string, fallback: number) =>
        asNumber(row[key] == null ? null : String(row[key]), fallback);
      const imported: Asset[] = rows.map((row) => ({
        id: uid("A"),
        name: value(row, "name", "Imported asset"),
        department: value(row, "department", "General"),
        finding: value(row, "finding", "Imported synthetic finding"),
        deviceType: value(row, "deviceType", "Workstation"),
        owner: value(row, "owner", "IT Operations"),
        zone: value(row, "zone", "Clinical Network"),
        careService: value(row, "careService", "General operations"),
        severity: number(row, "severity", 5),
        exploitability: number(row, "exploitability", 5),
        exposure: number(row, "exposure", 5),
        careCriticality: number(row, "careCriticality", 5),
        dataSensitivity: number(row, "dataSensitivity", 5),
        downtimeTolerance: number(row, "downtimeTolerance", 5),
        redundancy: number(row, "redundancy", 5),
        confidence: number(row, "confidence", 80),
        status: "New",
        evidence: value(row, "evidence", "Imported synthetic evidence.")
          .split("|")
          .map((item) => item.trim())
          .filter(Boolean),
        createdAt: new Date().toISOString(),
      }));
      setAssets((previous) => [...imported, ...previous]);
      addAudit("Imported assets", `${imported.length} synthetic assets imported.`);
      setShowImport(false);
      setImportText("");
      setNotice(`${imported.length} assets imported and scored.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Import failed.");
    }
  };

  const exportCSV = () => {
    const header = [
      "ID",
      "Asset",
      "Department",
      "Finding",
      "Care service",
      "Status",
      "Risk score",
      "Priority",
      "Owner",
      "Confidence",
    ];
    const rows = ranked.map(({ asset, score, priority }) => [
      asset.id,
      asset.name,
      asset.department,
      asset.finding,
      asset.careService,
      asset.status,
      score,
      priority,
      asset.owner,
      asset.confidence,
    ]);
    const content = [header, ...rows]
      .map((row) => row.map(csvEscape).join(","))
      .join("\r\n");
    downloadText("medishield-risk-report.csv", content, "text/csv;charset=utf-8");
    addAudit("Exported report", "CSV risk report downloaded.");
  };

  const exportJSON = () => {
    downloadText(
      "medishield-snapshot.json",
      JSON.stringify({ assets, links, alerts, audit, weights, controls, role, brief }, null, 2),
      "application/json",
    );
    addAudit("Exported snapshot", "Full prototype snapshot downloaded.");
  };

  const copyBrief = async () => {
    try {
      await navigator.clipboard.writeText(brief);
      setNotice("Executive brief copied to clipboard.");
    } catch {
      setNotice("Clipboard unavailable. Select and copy the brief manually.");
    }
  };

  const updateWeight = (key: keyof Weights, value: number) => {
    setWeights((previous) => ({ ...previous, [key]: value / 100 }));
  };

  const renderSectionHead = (
    eyebrow: string,
    title: string,
    description: string,
    action?: React.ReactNode,
  ) => (
    <div className="ms-section-head">
      <div>
        <p className="ms-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="ms-section-desc">{description}</p>
      </div>
      {action}
    </div>
  );

  const renderOverview = () => (
    <>
      <div className="ms-hero">
        <div>
          <p className="ms-eyebrow">Care-first cybersecurity</p>
          <h1>Protect systems. Prioritize care.</h1>
          <p>
            See which synthetic clinical assets matter most to patient safety, model safer
            scenarios, and turn security signals into care-aware decisions.
          </p>
          <div className="ms-hero-actions">
            <Button icon={Download} onClick={exportCSV}>
              Export risk report
            </Button>
            <Button variant="primary" icon={Sparkles} onClick={() => setActiveSection("assistant")}>
              Ask MediShield
            </Button>
          </div>
        </div>
        <div className="ms-hero-card">
          <div className="ms-hero-card-top">
            <ShieldCheck size={20} />
            <span>Live demo posture</span>
          </div>
          <strong>{averageScore}<small>/100</small></strong>
          <p>Average care-aware risk across {assets.length} synthetic assets</p>
          <Meter value={averageScore} color={averageScore >= 70 ? "#c43d3d" : "#c78719"} />
          <div className="ms-hero-card-foot">
            <span>{highCount} high priority</span>
            <span>{criticalCount} critical care</span>
          </div>
        </div>
      </div>

      <div className="ms-banner">
        <ShieldCheck size={16} />
        <span>
          Synthetic hospital environment only. No live scanning, no patient data, and no
          clinical validation. Findings and evidence are fictional.
        </span>
      </div>

      <div className="ms-stat-grid">
        <StatCard icon={Server} label="Monitored demo assets" value={assets.length} detail={`Across ${departmentStats.length} departments`} accent="#104e64" />
        <StatCard icon={AlertTriangle} label="Priority findings" value={highCount} detail="Risk score of 70 or higher" accent="#c43d3d" />
        <StatCard icon={HeartPulse} label="Critical care assets" value={criticalCount} detail="Care criticality of 9 or 10" accent="#c43d3d" />
        <StatCard icon={Activity} label="Average risk" value={averageScore} detail="Transparent rules-based score" accent="#087f78" />
      </div>

      <div className="ms-grid-2">
        <Card
          eyebrow="Patient-care risk queue"
          title="Highest priority findings"
          action={
            <Button variant="ghost" compact onClick={() => setActiveSection("queue")}>
              View all <ChevronRight size={14} />
            </Button>
          }
        >
          <div className="ms-table-wrap">
            <table className="ms-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Department</th>
                  <th>Priority</th>
                  <th>Risk</th>
                </tr>
              </thead>
              <tbody>
                {ranked.slice(0, 5).map(({ asset, score, priority }) => (
                  <tr key={asset.id} onClick={() => { setSelectedAssetId(asset.id); setEvidenceAssetId(asset.id); setActiveSection("queue"); }}>
                    <td>
                      <strong>{asset.name}</strong>
                      <small>{asset.finding}</small>
                    </td>
                    <td>{asset.department}</td>
                    <td><Badge tone={priority.toLowerCase() as "high" | "medium" | "low"}>{priority}</Badge></td>
                    <td>
                      <div className="ms-inline-meter">
                        <span>{score}</span>
                        <Meter value={score} color={riskColor(priority)} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card eyebrow="Department signal" title="Risk heatmap">
          <div className="ms-heat-list">
            {departmentStats.map((item) => (
              <div className="ms-heat-row" key={item.department}>
                <span>{item.department}</span>
                <div className="ms-heat-bar">
                  <div style={{ width: `${item.average}%`, background: riskColor(item.average >= 70 ? "High" : item.average >= 40 ? "Medium" : "Low") }} />
                </div>
                <strong>{item.average}</strong>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="ms-grid-2">
        <Card eyebrow="Signal stream" title="Synthetic events">
          <div className="ms-event-list">
            {alerts.slice(0, 5).map((alert) => {
              const asset = assets.find((item) => item.id === alert.assetId);
              return (
                <div className="ms-event" key={alert.id}>
                  <span className={`ms-event-dot ms-event-${alert.status.toLowerCase().replace(" ", "-")}`} />
                  <div>
                    <strong>{alert.title}</strong>
                    <small>{asset?.name || alert.assetId} · {formatTime(alert.createdAt)}</small>
                  </div>
                  <Badge tone={alert.status === "Open" ? "high" : alert.status === "Resolved" ? "low" : "medium"}>
                    {alert.status}
                  </Badge>
                </div>
              );
            })}
          </div>
        </Card>

        <Card eyebrow="From signal to action" title="Care-aware workflow">
          <div className="ms-workflow">
            {[
              { icon: Database, title: "Ingest", text: "Synthetic asset and signal records" },
              { icon: Stethoscope, title: "Context", text: "Care service and downtime impact" },
              { icon: SlidersHorizontal, title: "Prioritize", text: "Explainable weighted scoring" },
              { icon: Check, title: "Act & verify", text: "Simulate, apply, and audit decisions" },
            ].map((step, index) => (
              <div className="ms-workflow-step" key={step.title}>
                <div className="ms-workflow-icon"><step.icon size={17} /></div>
                <div>
                  <strong>{index + 1}. {step.title}</strong>
                  <small>{step.text}</small>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );

  const renderAssets = () => (
    <>
      {renderSectionHead(
        "Synthetic inventory",
        "Asset inventory",
        "Manage the hospital assets used by the care-aware scoring model.",
        <div className="ms-actions">
          <Button icon={Upload} onClick={() => setShowImport(true)}>Import</Button>
          <Button variant="primary" icon={Plus} onClick={() => setShowAdd(true)}>Add asset</Button>
        </div>,
      )}
      <Card title={`${assets.length} assets`} eyebrow="Inventory">
        <div className="ms-table-wrap">
          <table className="ms-table">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Department</th>
                <th>Zone</th>
                <th>Owner</th>
                <th>Care service</th>
                <th>Status</th>
                <th>Risk</th>
              </tr>
            </thead>
            <tbody>
              {assessed.map(({ asset, score, priority }) => (
                <tr key={asset.id} onClick={() => { setSelectedAssetId(asset.id); setActiveSection("queue"); }}>
                  <td>
                    <strong>{asset.name}</strong>
                    <small>{asset.id} · {asset.deviceType}</small>
                  </td>
                  <td>{asset.department}</td>
                  <td>{asset.zone}</td>
                  <td>{asset.owner}</td>
                  <td>{asset.careService}</td>
                  <td><Badge tone="neutral">{asset.status}</Badge></td>
                  <td><strong style={{ color: riskColor(priority) }}>{score}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );

  const renderQueue = () => (
    <>
      {renderSectionHead(
        "Triage workspace",
        "Patient-care risk queue",
        "Search, filter, assign, and inspect every synthetic finding.",
        <Button icon={Download} onClick={exportCSV}>Export CSV</Button>,
      )}
      <Card>
        <div className="ms-toolbar">
          <div className="ms-search">
            <Search size={16} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search assets, findings, departments..."
              aria-label="Search risk queue"
            />
          </div>
          <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as Priority | "all")} aria-label="Filter by priority">
            <option value="all">All priorities</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AssetStatus | "all")} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="New">New</option>
            <option value="Assigned">Assigned</option>
            <option value="In progress">In progress</option>
            <option value="Mitigated">Mitigated</option>
            <option value="Accepted risk">Accepted risk</option>
          </select>
          <select value={sortKey} onChange={(event) => setSortKey(event.target.value as typeof sortKey)} aria-label="Sort">
            <option value="score">Sort: risk</option>
            <option value="name">Sort: asset</option>
            <option value="department">Sort: department</option>
          </select>
        </div>
        {queue.length === 0 ? (
          <EmptyState title="No matching assets" detail="Adjust the filters or search terms." />
        ) : (
          <div className="ms-table-wrap">
            <table className="ms-table">
              <thead>
                <tr>
                  <th>Asset / finding</th>
                  <th>Department</th>
                  <th>Care service</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Risk</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {queue.map(({ asset, score, priority }) => (
                  <tr
                    key={asset.id}
                    className="ms-clickable"
                    onClick={() => { setSelectedAssetId(asset.id); setEvidenceAssetId(asset.id); }}
                    tabIndex={0}
                    onKeyDown={(event) => { if (event.key === "Enter") { setSelectedAssetId(asset.id); setEvidenceAssetId(asset.id); } }}
                  >
                    <td>
                      <strong>{asset.name}</strong>
                      <small>{asset.finding}</small>
                    </td>
                    <td>{asset.department}</td>
                    <td>{asset.careService}</td>
                    <td><Badge tone={priority.toLowerCase() as "high" | "medium" | "low"}>{priority}</Badge></td>
                    <td>
                      <select
                        value={asset.status}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => updateStatus(asset.id, event.target.value as AssetStatus)}
                        aria-label={`Status for ${asset.name}`}
                      >
                        <option>New</option>
                        <option>Assigned</option>
                        <option>In progress</option>
                        <option>Mitigated</option>
                        <option>Accepted risk</option>
                      </select>
                    </td>
                    <td>
                      <div className="ms-inline-meter">
                        <span>{score}</span>
                        <Meter value={score} color={riskColor(priority)} />
                      </div>
                    </td>
                    <td><Button variant="ghost" compact onClick={(event) => { event.stopPropagation(); setSelectedAssetId(asset.id); setEvidenceAssetId(asset.id); }}>Evidence</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );

  const renderSimulator = () => (
    <>
      {renderSectionHead(
        "Scenario lab",
        "Test a safer scenario",
        "Model mitigations, compare residual risk, then apply changes only to the synthetic state.",
        <Button variant="secondary" icon={RotateCcw} onClick={resetScenario}>Reset baseline</Button>,
      )}
      {!selectedAsset || !simResult || !selectedAssessment ? (
        <EmptyState title="No asset selected" detail="Choose an asset from the risk queue." />
      ) : (
        <div className="ms-grid-sim">
          <Card eyebrow="Scenario controls" title={`Model ${selectedAsset.name}`}>
            <div className="ms-control-list">
              <Toggle label="Model validated vulnerability patch" detail="Reduces severity and exploitability" checked={controls.patch} onChange={(value) => setControls((previous) => ({ ...previous, patch: value }))} />
              <Toggle label="Micro-segmentation" detail="Blocks cross-zone network paths" checked={controls.segmentation} onChange={(value) => setControls((previous) => ({ ...previous, segmentation: value }))} />
              <Toggle label="Enforce MFA" detail="Reduces exploitability on network paths" checked={controls.mfa} onChange={(value) => setControls((previous) => ({ ...previous, mfa: value }))} />
              <Toggle label="Backup and redundancy" detail="Improves fallback and downtime tolerance" checked={controls.backup} onChange={(value) => setControls((previous) => ({ ...previous, backup: value }))} />
              <Toggle label="Increase monitoring" detail="Improves confidence and reduces exposure" checked={controls.monitoring} onChange={(value) => setControls((previous) => ({ ...previous, monitoring: value }))} />
              <Toggle label="Remove exposed admin interface" detail="Reduces exposure and exploitability" checked={controls.removeAdmin} onChange={(value) => setControls((previous) => ({ ...previous, removeAdmin: value }))} />
            </div>
            <div className="ms-sim-actions">
              <Button variant="primary" icon={Check} onClick={applyScenario} disabled={simResult.delta === 0}>
                Apply to demo state
              </Button>
              <span>Modelled only · no real device change</span>
            </div>
          </Card>

          <div className="ms-sim-stack">
            <Card eyebrow="Score comparison" title="Baseline vs simulated">
              <div className="ms-score-compare">
                <div className="ms-score-box">
                  <span>Baseline</span>
                  <strong style={{ color: riskColor(selectedAssessment.priority) }}>{selectedAssessment.score}</strong>
                  <small>{selectedAssessment.priority} priority</small>
                </div>
                <ArrowRight size={20} />
                <div className="ms-score-box ms-score-box-sim">
                  <span>Simulated</span>
                  <strong style={{ color: riskColor(simResult.priority) }}>{simResult.score}</strong>
                  <small>{simResult.priority} priority</small>
                </div>
                <div className="ms-delta">
                  <strong>-{simResult.delta}</strong>
                  <span>points lower</span>
                </div>
              </div>
              <Meter value={simResult.score} color={riskColor(simResult.priority)} label="Residual risk" />
              <div className="ms-mini-stats">
                <div><span>Effort</span><strong>{simResult.effort}/18</strong></div>
                <div><span>Downtime</span><strong>{simResult.downtimeMinutes} min</strong></div>
                <div><span>Care impact</span><strong>{simResult.residualCareImpact}</strong></div>
              </div>
            </Card>

            <Card eyebrow="Factor movement" title="Why the score changed">
              <div className="ms-factor-list">
                {selectedAssessment.factors.map((factor, index) => {
                  const after = simResult.factors[index];
                  return (
                    <div className="ms-factor-row" key={factor.key}>
                      <span>{factor.label}</span>
                      <div className="ms-factor-bars">
                        <div className="ms-factor-before"><div style={{ width: `${factor.value * 10}%` }} /></div>
                        <div className="ms-factor-after"><div style={{ width: `${after.value * 10}%` }} /></div>
                      </div>
                      <strong>{factor.value} → {after.value}</strong>
                    </div>
                  );
                })}
              </div>
              <div className="ms-legend"><span><i className="ms-legend-before" /> Baseline</span><span><i className="ms-legend-after" /> Simulated</span></div>
            </Card>

            <Card eyebrow="Blast radius" title="Current scenario impact">
              <div className="ms-blast-summary">
                <div><strong>{blast.reachable.length}</strong><span>assets reached</span></div>
                <div><strong>{blast.departments.length}</strong><span>departments</span></div>
                <div><strong>{blast.careServices.length}</strong><span>care services</span></div>
                <div><strong>{blast.blockedBySegmentation}</strong><span>paths blocked</span></div>
              </div>
              <p className="ms-muted">
                Entry point: {assets.find((asset) => asset.id === graphEntry)?.name || "none"}.
                {controls.segmentation ? " Segmentation is active in this model." : " Enable segmentation to see lateral paths blocked."}
              </p>
              <Button variant="ghost" compact onClick={() => setActiveSection("twin")}>Open digital twin <ArrowRight size={14} /></Button>
            </Card>
          </div>
        </div>
      )}
      <p className="ms-disclaimer">
        Illustrative estimate only. Simulation does not patch a device, verify a fix, or
        establish clinical safety.
      </p>
    </>
  );

  const renderTwin = () => {
    const centerX = 450;
    const centerY = 260;
    const positions = new Map<string, { x: number; y: number }>();
    assets.forEach((asset, index) => {
      const angle = (index / Math.max(assets.length, 1)) * Math.PI * 2 - Math.PI / 2;
      positions.set(asset.id, {
        x: centerX + Math.cos(angle) * 345,
        y: centerY + Math.sin(angle) * 195,
      });
    });
    const node = assets.find((asset) => asset.id === graphNodeId) ?? assets[0];
    const nodeAssessment = node ? assess(node, weights) : null;

    return (
      <>
        {renderSectionHead(
          "Hospital digital twin",
          "Care dependency graph",
          "Explore how synthetic assets, data flows, and clinical services connect.",
          <div className="ms-toolbar-inline">
            <select value={graphEntry} onChange={(event) => { setGraphEntry(event.target.value); setGraphNodeId(event.target.value); }} aria-label="Attack path entry">
              {assets.map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
            </select>
            <Badge tone="teal">Entry point</Badge>
          </div>,
        )}
        <div className="ms-grid-twin">
          <Card eyebrow="Topology" title="Network and care-service dependencies">
            <svg className="ms-graph" viewBox="0 0 900 520" role="img" aria-label="Hospital asset dependency graph">
              <defs>
                <marker id="ms-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L7,3 z" fill="#94a9b8" />
                </marker>
              </defs>
              {links.map((link) => {
                const from = positions.get(link.from);
                const to = positions.get(link.to);
                if (!from || !to) return null;
                const active = blast.edges.includes(`${link.from}->${link.to}`);
                const isEntryEdge = link.from === graphEntry;
                return (
                  <line
                    key={`${link.from}-${link.to}`}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={isEntryEdge ? "#087f78" : active ? "#6c93a6" : "#cbd5dc"}
                    strokeWidth={isEntryEdge ? 2.6 : 1.5}
                    strokeDasharray={active ? undefined : "5 5"}
                    markerEnd="url(#ms-arrow)"
                    opacity={active || isEntryEdge ? 0.9 : 0.45}
                  />
                );
              })}
              {assets.map((asset) => {
                const point = positions.get(asset.id);
                if (!point) return null;
                const assessment = assess(asset, weights);
                const reachable = blast.reachable.includes(asset.id);
                return (
                  <g
                    key={asset.id}
                    className="ms-graph-node"
                    onClick={() => setGraphNodeId(asset.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(event) => { if (event.key === "Enter") setGraphNodeId(asset.id); }}
                  >
                    <circle
                      cx={point.x}
                      cy={point.y}
                      r={asset.id === graphNodeId ? 21 : 16}
                      fill={riskColor(assessment.priority)}
                      stroke={asset.id === graphNodeId ? "#102c40" : reachable ? "#ffffff" : "#ffffffaa"}
                      strokeWidth={asset.id === graphNodeId ? 4 : 2}
                      opacity={reachable || asset.id === graphEntry ? 1 : 0.7}
                    />
                    <text x={point.x} y={point.y + 4} textAnchor="middle" fontSize="10" fontWeight="700" fill="#ffffff">
                      {assessment.score}
                    </text>
                    <text
                      x={point.x}
                      y={point.y + 32}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#3f5b6d"
                    >
                      {asset.department}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="ms-graph-legend">
              <span><i style={{ background: "#c43d3d" }} /> High</span>
              <span><i style={{ background: "#c78719" }} /> Medium</span>
              <span><i style={{ background: "#1c8a72" }} /> Low</span>
              <span><i className="ms-legend-line" /> Active path</span>
              <span><i className="ms-legend-line dashed" /> Blocked / inactive</span>
            </div>
          </Card>

          <div className="ms-sim-stack">
            <Card eyebrow="Selected node" title={node?.name || "No asset"}>
              {node && nodeAssessment ? (
                <>
                  <div className="ms-detail-grid">
                    <div><span>Department</span><strong>{node.department}</strong></div>
                    <div><span>Zone</span><strong>{node.zone}</strong></div>
                    <div><span>Care service</span><strong>{node.careService}</strong></div>
                    <div><span>Risk score</span><strong style={{ color: riskColor(nodeAssessment.priority) }}>{nodeAssessment.score}</strong></div>
                  </div>
                  <p className="ms-muted">{node.finding}</p>
                  <Button variant="primary" compact onClick={() => { setSelectedAssetId(node.id); setActiveSection("simulator"); }}>
                    Model in scenario lab <ArrowRight size={14} />
                  </Button>
                </>
              ) : <EmptyState title="No node selected" detail="Click a node in the graph." />}
            </Card>
            <Card eyebrow="Reach analysis" title="Blast radius">
              <div className="ms-blast-summary">
                <div><strong>{blast.reachable.length}</strong><span>assets</span></div>
                <div><strong>{blast.departments.length}</strong><span>departments</span></div>
                <div><strong>{blast.blockedBySegmentation}</strong><span>paths blocked</span></div>
              </div>
              <div className="ms-tag-list">
                {blast.careServices.map((service) => <Badge key={service} tone="blue">{service}</Badge>)}
              </div>
            </Card>
          </div>
        </div>
      </>
    );
  };

  const renderDrills = () => (
    <>
      {renderSectionHead(
        "Guided scenarios",
        "Drill library",
        "Run a complete demo story: entry point, blast radius, controls, and residual risk.",
      )}
      <div className="ms-drill-grid">
        {seedDrills.map((drill) => {
          const entry = assets.find((asset) => asset.id === drill.entryAssetId);
          return (
            <Card key={drill.id} eyebrow={drill.id} title={drill.title}>
              <p className="ms-muted">{drill.summary}</p>
              <div className="ms-detail-grid">
                <div><span>Entry point</span><strong>{entry?.name || drill.entryAssetId}</strong></div>
                <div><span>Objective</span><strong>{drill.objective}</strong></div>
              </div>
              <div className="ms-tag-list">
                {Object.entries(drill.controls).filter(([, value]) => value).map(([key]) => (
                  <Badge key={key} tone="teal">{key.replace(/([A-Z])/g, " $1")}</Badge>
                ))}
              </div>
              <Button variant={activeDrill === drill.id ? "primary" : "secondary"} icon={PlayCircle} onClick={() => runDrill(drill.id)}>
                {activeDrill === drill.id ? "Reload drill" : "Run drill"}
              </Button>
            </Card>
          );
        })}
      </div>
    </>
  );

  const renderAssistant = () => (
    <>
      {renderSectionHead(
        "MediShield Ask",
        "Grounded AI assistant",
        "Ask questions answered from the current synthetic risk model, with source labels and safe fallback.",
      )}
      <div className="ms-grid-assistant">
        <Card eyebrow="Conversation" title="Ask about this demo">
          <div className="ms-chat">
            {chat.map((message) => (
              <div key={message.id} className={`ms-chat-msg ms-chat-${message.role}`}>
                <div className="ms-chat-avatar">{message.role === "assistant" ? <Bot size={16} /> : <Users size={16} />}</div>
                <div className="ms-chat-body">
                  <p>{message.content}</p>
                  {message.sources && message.sources.length > 0 && (
                    <div className="ms-source-list">
                      {message.sources.map((source) => (
                        <span key={`${source.label}-${source.detail}`} title={source.detail}>
                          <FileText size={12} /> {source.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="ms-chat-meta">
                    {message.mode === "llm" ? <Badge tone="teal">LLM</Badge> : <Badge tone="neutral">Local reasoning</Badge>}
                    <span>{formatTime(message.at)}</span>
                  </div>
                </div>
              </div>
            ))}
            {thinking && (
              <div className="ms-chat-msg ms-chat-assistant">
                <div className="ms-chat-avatar"><Bot size={16} /></div>
                <div className="ms-chat-body"><p className="ms-typing">Thinking with current context...</p></div>
              </div>
            )}
          </div>
          <div className="ms-chat-suggestions">
            {assistantPrompts.map((prompt) => (
              <button key={prompt} onClick={() => sendQuestion(prompt)} disabled={thinking}>{prompt}</button>
            ))}
          </div>
          <form
            className="ms-chat-input"
            onSubmit={(event) => { event.preventDefault(); void sendQuestion(question); }}
          >
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="Ask about risks, blast radius, or the executive brief..."
              aria-label="Ask MediShield"
            />
            <Button variant="primary" compact type="submit" disabled={thinking || !question.trim()}>
              <Send size={16} /> Ask
            </Button>
          </form>
        </Card>

        <div className="ms-sim-stack">
          <Card eyebrow="LLM configuration" title="Model connection">
            <div className="ms-llm-status">
              <span className={`ms-status-dot ${llmEnabled ? "on" : "off"}`} />
              <div>
                <strong>{llmEnabled ? "LLM path available" : "Local fallback active"}</strong>
                <small>
                  {serverLlm?.configured
                    ? `Server key detected · ${serverLlm.model}`
                    : "Add a key below or set OPENAI_API_KEY on the server."}
                </small>
              </div>
            </div>
            <Field label="OpenAI API key (optional)" hint="Stored only in this browser and sent to /api/ask for this demo.">
              <input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder="sk-..." autoComplete="off" />
            </Field>
            <Field label="Model" hint="Override with MEDISHIELD_MODEL on the server if needed.">
              <input value={model} onChange={(event) => setModel(event.target.value)} placeholder="gpt-4o-mini" />
            </Field>
            <Button variant="primary" icon={Sparkles} onClick={() => void sendQuestion("Give me a one-paragraph executive brief.")} disabled={thinking}>
              Test with executive brief
            </Button>
          </Card>
          <Card eyebrow="Grounding rules" title="What the assistant can use">
            <ul className="ms-rule-list">
              <li><Check size={14} /> Current asset inventory and scores</li>
              <li><Check size={14} /> Active scenario controls and drill</li>
              <li><Check size={14} /> Blast-radius graph results</li>
              <li><X size={14} /> No live scanning or patient data</li>
              <li><X size={14} /> No invented CVEs or clinical claims</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );

  const renderCompliance = () => {
    const covered = compliance.filter((control) => control.covered).length;
    const coverage = compliance.length ? Math.round((covered / compliance.length) * 100) : 0;
    return (
      <>
        {renderSectionHead(
          "Evidence and assurance",
          "Compliance coverage",
          "Map prototype findings and decisions to common healthcare security control themes.",
          <Badge tone={coverage >= 70 ? "low" : "medium"}>{coverage}% coverage</Badge>,
        )}
        <div className="ms-stat-grid ms-stat-grid-3">
          <StatCard icon={ClipboardCheck} label="Controls mapped" value={compliance.length} detail="Across six frameworks and themes" accent="#104e64" />
          <StatCard icon={Check} label="Covered" value={covered} detail="Supported by current demo evidence" accent="#087f78" />
          <StatCard icon={AlertTriangle} label="Gaps" value={compliance.length - covered} detail="Need more simulated evidence or controls" accent="#c78719" />
        </div>
        <Card eyebrow="Control map" title="Framework coverage">
          <div className="ms-table-wrap">
            <table className="ms-table">
              <thead>
                <tr><th>Framework</th><th>Control</th><th>Title</th><th>Status</th><th>Evidence</th></tr>
              </thead>
              <tbody>
                {compliance.map((control) => (
                  <tr key={`${control.framework}-${control.control}`}>
                    <td><strong>{control.framework}</strong></td>
                    <td>{control.control}</td>
                    <td>
                      <strong>{control.title}</strong>
                      <small>{control.requirement}</small>
                    </td>
                    <td><Badge tone={control.covered ? "low" : "medium"}>{control.covered ? "Covered" : "Gap"}</Badge></td>
                    <td>{control.evidence}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <p className="ms-disclaimer">
          Mapping is illustrative and for demo storytelling only. It is not legal, regulatory,
          accreditation, or audit advice.
        </p>
      </>
    );
  };

  const renderReports = () => (
    <>
      {renderSectionHead(
        "Executive output",
        "Reports & audit",
        "Generate a shareable one-page brief and review the decision trail.",
        <div className="ms-actions">
          <Button icon={FileText} onClick={copyBrief}>Copy brief</Button>
          <Button icon={Download} onClick={exportCSV}>CSV</Button>
          <Button variant="primary" icon={Download} onClick={exportJSON}>Full snapshot</Button>
        </div>,
      )}
      <div className="ms-grid-2">
        <Card eyebrow="Auto-generated" title="Executive brief">
          <div className="ms-brief">{brief}</div>
          <div className="ms-actions">
            <Button variant="ghost" compact onClick={() => void sendQuestion("Give me a one-paragraph executive brief.")}>
              <Sparkles size={14} /> Refine with LLM
            </Button>
            <Button variant="ghost" compact onClick={() => window.print()}><FileText size={14} /> Print view</Button>
          </div>
        </Card>
        <Card eyebrow="Decision trail" title="Audit events">
          <div className="ms-audit-list">
            {audit.slice(0, 12).map((event) => (
              <div className="ms-audit" key={event.id}>
                <div className="ms-audit-icon"><History size={15} /></div>
                <div>
                  <strong>{event.action}</strong>
                  <small>{event.detail}</small>
                  <span>{event.actor} · {formatTime(event.at)}</span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );

  const renderGuardrails = () => (
    <>
      {renderSectionHead(
        "Transparency by design",
        "Guardrails & scoring model",
        "Show exactly how the prototype reasons, and keep its limits visible.",
        <Button icon={RotateCcw} onClick={resetDemo}>Reset demo data</Button>,
      )}
      <div className="ms-grid-2">
        <Card eyebrow="Scoring method" title="Care-aware risk formula">
          <div className="ms-formula">
            risk = 10 × Σ (normalised weight × factor value)
          </div>
          <p className="ms-muted">
            Factor values are 0–10. Weights are normalised to 1.0. Downtime sensitivity is
            calculated as 10 − downtime tolerance, and fallback gap as 10 − redundancy.
          </p>
          <div className="ms-weight-list">
            {(Object.keys(weights) as Array<keyof Weights>).map((key) => (
              <div className="ms-weight-row" key={key}>
                <div>
                  <span>{key.replace(/([A-Z])/g, " $1")}</span>
                  <strong>{Math.round(weights[key] * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min="0"
                  max="50"
                  value={Math.round(weights[key] * 100)}
                  onChange={(event) => updateWeight(key, Number(event.target.value))}
                  aria-label={`${key} weight`}
                />
              </div>
            ))}
          </div>
          <Button variant="ghost" compact onClick={() => setWeights(seedWeights)}><RotateCcw size={14} /> Restore default weights</Button>
        </Card>

        <div className="ms-sim-stack">
          <Card eyebrow="Safety statement" title="What this prototype is">
            <ul className="ms-rule-list">
              <li><Check size={14} /> A transparent rules-based decision-support demo</li>
              <li><Check size={14} /> Built with synthetic assets and fictional evidence</li>
              <li><Check size={14} /> Designed to prioritise patient-care continuity</li>
              <li><Check size={14} /> LLM answers are grounded in current demo context</li>
            </ul>
          </Card>
          <Card eyebrow="Safety statement" title="What this prototype is not">
            <ul className="ms-rule-list ms-rule-list-negative">
              <li><X size={14} /> Not a live vulnerability scanner</li>
              <li><X size={14} /> Not a trained clinical risk model</li>
              <li><X size={14} /> Not connected to patient records</li>
              <li><X size={14} /> Not a validation of any device fix</li>
              <li><X size={14} /> Not regulatory or clinical advice</li>
            </ul>
          </Card>
          <Card eyebrow="Data provenance" title="Team Trio demo">
            <p className="ms-muted">
              Team Trio · Rithvik, Seethi Keerthana and Pasuluri Swathi · GITAM University,
              Bengaluru. The concept is based on the MediShield AI care-first security
              discussion. All findings are fictional.
            </p>
          </Card>
        </div>
      </div>
    </>
  );

  const renderSection = () => {
    switch (activeSection) {
      case "assets": return renderAssets();
      case "queue": return renderQueue();
      case "simulator": return renderSimulator();
      case "twin": return renderTwin();
      case "drills": return renderDrills();
      case "assistant": return renderAssistant();
      case "compliance": return renderCompliance();
      case "reports": return renderReports();
      case "guardrails": return renderGuardrails();
      default: return renderOverview();
    }
  };

  const evidenceAsset = assets.find((asset) => asset.id === evidenceAssetId);
  const evidenceAssessment = evidenceAsset ? assess(evidenceAsset, weights) : null;

  return (
    <div className="ms-app">
      <aside className={`ms-sidebar ${mobileNav ? "ms-sidebar-open" : ""}`}>
        <div className="ms-brand">
          <div className="ms-brand-mark"><ShieldCheck size={20} /></div>
          <div>
            <strong>MediShield AI</strong>
            <span>Care-first security</span>
          </div>
          <button className="ms-mobile-close" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>
        <nav className="ms-nav" aria-label="Main navigation">
          <p className="ms-nav-label">Workspace</p>
          {navItems.slice(0, 6).map((item) => (
            <button
              key={item.id}
              className={activeSection === item.id ? "active" : ""}
              onClick={() => { setActiveSection(item.id); setMobileNav(false); }}
            >
              <item.icon size={17} />
              {item.label}
            </button>
          ))}
          <p className="ms-nav-label">Intelligence</p>
          {navItems.slice(6).map((item) => (
            <button
              key={item.id}
              className={activeSection === item.id ? "active" : ""}
              onClick={() => { setActiveSection(item.id); setMobileNav(false); }}
            >
              <item.icon size={17} />
              {item.label}
            </button>
          ))}
        </nav>
        <div className="ms-sidebar-foot">
          <div className="ms-team-mark">TT</div>
          <div>
            <strong>Team Trio</strong>
            <span>GITAM University, Bengaluru</span>
            <small>Round 2 prototype · Synthetic data</small>
          </div>
        </div>
      </aside>

      <main className="ms-main">
        <header className="ms-topbar">
          <button className="ms-menu" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={19} /></button>
          <div className="ms-topbar-title">
            <span>MediShield / {navItems.find((item) => item.id === activeSection)?.label}</span>
            <strong>{roleCopy[role].focus}</strong>
          </div>
          <div className="ms-topbar-actions">
            <div className="ms-role-switch" role="group" aria-label="Role view">
              {(Object.keys(roleCopy) as Role[]).map((item) => (
                <button key={item} className={role === item ? "active" : ""} onClick={() => setRole(item)}>
                  {roleCopy[item].label.split(" ")[0]}
                </button>
              ))}
            </div>
            <div className={`ms-llm-chip ${llmEnabled ? "on" : ""}`}>
              <span /> {llmEnabled ? "LLM ready" : "Local fallback"}
            </div>
            <Button variant="primary" compact icon={Download} onClick={exportCSV}>Report</Button>
          </div>
        </header>
        <div className="ms-content">{renderSection()}</div>
      </main>

      <Modal
        open={Boolean(evidenceAsset)}
        onClose={() => setEvidenceAssetId(null)}
        title={evidenceAsset?.name || "Evidence"}
        eyebrow="Synthetic evidence · transparent scoring"
        width="860px"
      >
        {evidenceAsset && evidenceAssessment ? (
          <>
            <div className="ms-evidence-head">
              <div>
                <p>{evidenceAsset.finding}</p>
                <div className="ms-tag-list">
                  <Badge tone="blue">{evidenceAsset.department}</Badge>
                  <Badge tone="neutral">{evidenceAsset.careService}</Badge>
                  <Badge tone={evidenceAssessment.priority.toLowerCase() as "high" | "medium" | "low"}>
                    {evidenceAssessment.priority}
                  </Badge>
                </div>
              </div>
              <div className="ms-evidence-score" style={{ color: riskColor(evidenceAssessment.priority) }}>
                <strong>{evidenceAssessment.score}</strong>
                <span>/100</span>
              </div>
            </div>
            <div className="ms-evidence-grid">
              <div>
                <h3>Risk factors</h3>
                {evidenceAssessment.factors.map((factor) => (
                  <Meter key={factor.key} value={factor.value * 10} color="#087f78" label={`${factor.label} · ${Math.round(factor.weight * 100)}%`} />
                ))}
              </div>
              <div>
                <h3>Evidence items</h3>
                <ul className="ms-evidence-list">
                  {evidenceAsset.evidence.map((item) => <li key={item}>{item}</li>)}
                </ul>
                <div className="ms-detail-grid">
                  <div><span>Owner</span><strong>{evidenceAsset.owner}</strong></div>
                  <div><span>Zone</span><strong>{evidenceAsset.zone}</strong></div>
                  <div><span>Confidence</span><strong>{evidenceAsset.confidence}%</strong></div>
                  <div><span>Status</span><strong>{evidenceAsset.status}</strong></div>
                </div>
              </div>
            </div>
            <p className="ms-disclaimer">
              Suggested review: involve clinical engineering and the asset owner, confirm a
              fallback procedure, validate vendor-approved changes, and verify after the
              maintenance window. This evidence is fictional.
            </p>
            <div className="ms-actions">
              <Button variant="ghost" onClick={() => setEvidenceAssetId(null)}>Close</Button>
              <Button variant="primary" icon={SlidersHorizontal} onClick={() => { setActiveSection("simulator"); setSelectedAssetId(evidenceAsset.id); setEvidenceAssetId(null); }}>
                Open in scenario lab
              </Button>
            </div>
          </>
        ) : null}
      </Modal>

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add synthetic asset" eyebrow="Inventory" width="780px">
        <form className="ms-form-grid" onSubmit={addAsset}>
          <Field label="Asset name"><input name="name" required placeholder="e.g. Infusion pump cluster" /></Field>
          <Field label="Department"><input name="department" required placeholder="e.g. ICU" /></Field>
          <Field label="Finding"><input name="finding" required placeholder="e.g. Outdated firmware" /></Field>
          <Field label="Device type"><input name="deviceType" placeholder="e.g. Medical device" /></Field>
          <Field label="Owner"><input name="owner" placeholder="e.g. Clinical Engineering" /></Field>
          <Field label="Network zone"><input name="zone" placeholder="e.g. Clinical Network" /></Field>
          <Field label="Care service"><input name="careService" placeholder="e.g. Medication delivery" /></Field>
          <Field label="Confidence (0-10)"><input name="confidence" type="number" min="0" max="10" defaultValue="80" /></Field>
          {[
            ["severity", "Technical severity"],
            ["exploitability", "Exploitability"],
            ["exposure", "Network exposure"],
            ["careCriticality", "Care criticality"],
            ["dataSensitivity", "Data sensitivity"],
            ["downtimeTolerance", "Downtime tolerance"],
            ["redundancy", "Redundancy"],
          ].map(([name, label]) => (
            <Field key={name} label={`${label} (0-10)`}>
              <input name={name} type="number" min="0" max="10" defaultValue="5" required />
            </Field>
          ))}
          <Field label="Evidence"><input name="evidence" placeholder="Synthetic evidence note" /></Field>
          <div className="ms-form-actions">
            <Button variant="ghost" type="button" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button variant="primary" type="submit" icon={Plus}>Add asset</Button>
          </div>
        </form>
      </Modal>

      <Modal open={showImport} onClose={() => setShowImport(false)} title="Import synthetic assets" eyebrow="CSV or JSON" width="760px">
        <p className="ms-muted">
          Paste a JSON array or CSV with headers. Values are clamped to 0–10 and scored with
          the current weights. No external data is contacted.
        </p>
        <textarea
          className="ms-textarea"
          value={importText}
          onChange={(event) => setImportText(event.target.value)}
          placeholder={sampleImport}
          rows={10}
        />
        <div className="ms-actions">
          <Button variant="ghost" onClick={() => setImportText(sampleImport)}>Load sample</Button>
          <Button variant="primary" icon={Upload} onClick={importAssets}>Import assets</Button>
        </div>
      </Modal>

      {notice && (
        <div className="ms-toast" role="status">
          <Check size={16} />
          <span>{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss"><X size={14} /></button>
        </div>
      )}
    </div>
  );
}
