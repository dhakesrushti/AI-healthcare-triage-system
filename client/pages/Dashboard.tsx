import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertTriangle,
  Activity,
  Clock,
  User,
  Heart,
  TrendingUp,
  AlertCircle,
  RefreshCw,
  Zap,
  FileText,
  Stethoscope,
  Route,
  Siren,
  Play,
} from "lucide-react";
import type {
  Patient,
  TriageResult,
  DoctorOverride,
  RoutingSuggestion,
  DeteriorationAlert,
  PriorityLevel,
} from "@shared/api";
import { getRoutingSuggestion, suggestSpecialists } from "@shared/api";

interface PatientWithTriage extends Patient {
  id: string;
  triage?: TriageResult;
  waitingTime: string;
  overrides?: DoctorOverride[];
  activePriority?: PriorityLevel;
  routing?: RoutingSuggestion;
  deterioration?: DeteriorationAlert;
}

export default function Dashboard() {
  const [searchParams] = useSearchParams();
  const [patients, setPatients] = useState<PatientWithTriage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPatient, setSelectedPatient] = useState<string | null>(
    searchParams.get("patientId")
  );
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [queueFilter, setQueueFilter] = useState<"queue" | "seen">("queue");
  const [overridePriority, setOverridePriority] = useState<PriorityLevel>("Urgent");
  const [overrideNote, setOverrideNote] = useState("");
  const [submittingOverride, setSubmittingOverride] = useState(false);
  const [doctorDiagnosis, setDoctorDiagnosis] = useState("");
  const [doctorPlan, setDoctorPlan] = useState("");
  const [recommendedSpecialists, setRecommendedSpecialists] = useState("");
  const [savingClinical, setSavingClinical] = useState(false);
  const [simulationCount, setSimulationCount] = useState(3);
  const [simulationRunning, setSimulationRunning] = useState(false);
  const [showCriticalPopup, setShowCriticalPopup] = useState(false);
  const [criticalPopupCount, setCriticalPopupCount] = useState(0);
  const lastCriticalCount = useRef(0);
  const lastCriticalRepeatAlertAt = useRef<number>(0);
  const hasRequestedNotificationPermission = useRef(false);

  const playCriticalBeep = () => {
    try {
      const AudioContextCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextCtor) return;
      const audioCtx = new AudioContextCtor();
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 740;
      gainNode.gain.value = 0.03;
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start();
      oscillator.stop(audioCtx.currentTime + 0.18);
    } catch {
      // Ignore audio failures (autoplay policy / browser limitations)
    }
  };

  const showWindowCriticalPopup = (criticalCount: number) => {
    const title = "Critical Patient Alert";
    const message = `${criticalCount} critical patient${criticalCount === 1 ? "" : "s"} in queue. Please escalate immediately.`;

    if (typeof window !== "undefined" && "Notification" in window) {
      if (Notification.permission === "granted") {
        const notification = new Notification(title, {
          body: message,
          requireInteraction: true,
        });
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
        return;
      }
    }

    // Fallback to blocking window popup when notifications are unavailable/denied.
    window.alert(`${title}\n\n${message}`);
  };

  const getDeteriorationAlert = (
    patient: Patient,
    triage?: TriageResult
  ): DeteriorationAlert | undefined => {
    if (!triage) return undefined;
    const createdAt = new Date(patient.createdAt || Date.now());
    const waitingMinutes = Math.floor(
      (Date.now() - createdAt.getTime()) / 60000
    );

    if (triage.priority === "Critical" && waitingMinutes > 20) {
      return {
        patientId: patient.id!,
        severity: "high",
        message: "Critical patient waiting > 20 minutes. Escalate immediately.",
      };
    }
    if (triage.priority === "Urgent" && waitingMinutes > 45) {
      return {
        patientId: patient.id!,
        severity: "medium",
        message: "Urgent patient waiting > 45 minutes. Reassessment suggested.",
      };
    }
    return undefined;
  };

  const fetchPatients = async () => {
    try {
      const res = await fetch("/api/patients");
      if (!res.ok) throw new Error("Failed to fetch patients");

      const patientsData = (await res.json()) as Patient[];

      // Fetch triage results for all patients
      const patientsWithTriage = await Promise.all(
        patientsData.map(async (patient) => {
          try {
            const triageRes = await fetch(`/api/triage/${patient.id}`);
            const triage = triageRes.ok ? await triageRes.json() : undefined;
            const overrideRes = await fetch(`/api/overrides/${patient.id}`);
            const overrides = overrideRes.ok
              ? ((await overrideRes.json()) as DoctorOverride[])
              : [];

            const createdAt = new Date(patient.createdAt || Date.now());
            const now = new Date();
            const diffMinutes = Math.floor(
              (now.getTime() - createdAt.getTime()) / 60000
            );
            const waitingTime =
              diffMinutes < 1 ? "Just now" : `${diffMinutes}m ago`;

            const latestOverride = overrides[overrides.length - 1];
            const activePriority = latestOverride?.newPriority || triage?.priority;
            const routing =
              triage && activePriority
                ? getRoutingSuggestion(
                    patient.id || "",
                    activePriority,
                    triage.score,
                    triage.redFlags
                  )
                : undefined;
            const deterioration = getDeteriorationAlert(patient, triage);

            return {
              ...patient,
              triage,
              overrides,
              activePriority,
              routing,
              deterioration,
              waitingTime,
            } as PatientWithTriage;
          } catch {
            return {
              ...patient,
              waitingTime: "Unknown",
            } as PatientWithTriage;
          }
        })
      );

      setPatients(patientsWithTriage);
      const critical = patientsWithTriage.filter(
        (p) => p.activePriority === "Critical"
      ).length;
      if (critical > lastCriticalCount.current) playCriticalBeep();
      lastCriticalCount.current = critical;
    } catch (error) {
      console.error("Error fetching patients:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients();
    const interval = autoRefresh ? setInterval(fetchPatients, 5000) : undefined;
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [autoRefresh]);

  useEffect(() => {
    // Ask once so alerts can appear as browser/window notifications.
    if (
      !hasRequestedNotificationPermission.current &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      hasRequestedNotificationPermission.current = true;
      void Notification.requestPermission();
    }
  }, []);

  const getPriorityColor = (priority?: string) => {
    switch (priority) {
      case "Critical":
        return {
          bg: "bg-red-900/30",
          border: "border-red-700/50",
          text: "text-red-300",
          icon: "text-red-400",
          dot: "bg-red-500",
        };
      case "Urgent":
        return {
          bg: "bg-orange-900/30",
          border: "border-orange-700/50",
          text: "text-orange-300",
          icon: "text-orange-400",
          dot: "bg-orange-500",
        };
      case "Moderate":
        return {
          bg: "bg-green-900/30",
          border: "border-green-700/50",
          text: "text-green-300",
          icon: "text-green-400",
          dot: "bg-green-500",
        };
      default:
        return {
          bg: "bg-slate-800",
          border: "border-slate-700",
          text: "text-slate-300",
          icon: "text-slate-400",
          dot: "bg-slate-500",
        };
    }
  };

  const priorityRank = (p?: PriorityLevel) => {
    switch (p) {
      case "Critical":
        return 0;
      case "Urgent":
        return 1;
      case "Moderate":
        return 2;
      default:
        return 3; // Pending/unknown
    }
  };

  const sortByPriorityThenTime = (a: PatientWithTriage, b: PatientWithTriage) => {
    const pr = priorityRank(a.activePriority) - priorityRank(b.activePriority);
    if (pr !== 0) return pr;
    const at = new Date(a.createdAt || 0).getTime();
    const bt = new Date(b.createdAt || 0).getTime();
    return at - bt; // older first within same priority
  };

  const livePatients = useMemo(() => {
    return patients
      .filter((p) => p.status !== "Admitted")
      .slice()
      .sort(sortByPriorityThenTime);
  }, [patients]);

  const admittedPatients = useMemo(() => {
    return patients
      .filter((p) => p.status === "Admitted")
      .slice()
      .sort((a, b) => {
        const at = new Date(a.admittedAt || a.createdAt || 0).getTime();
        const bt = new Date(b.admittedAt || b.createdAt || 0).getTime();
        return bt - at;
      });
  }, [patients]);
  const filteredPatients = queueFilter === "queue" ? livePatients : admittedPatients;
  const criticalPatients = livePatients.filter((p) => p.activePriority === "Critical").length;
  const urgentPatients = livePatients.filter((p) => p.activePriority === "Urgent").length;
  const moderatePatients = livePatients.filter((p) => p.activePriority === "Moderate").length;
  const deteriorationAlerts = useMemo(
    () => livePatients.filter((p) => p.deterioration),
    [livePatients]
  );

  useEffect(() => {
    // Repeat buzzer + popup every 5 minutes while any Critical patients exist in queue.
    const timer = window.setInterval(() => {
      const criticalNow = livePatients.filter((p) => p.activePriority === "Critical").length;
      if (criticalNow === 0) {
        lastCriticalRepeatAlertAt.current = 0;
        return;
      }

      const now = Date.now();
      const last = lastCriticalRepeatAlertAt.current;
      const fiveMinutes = 5 * 60 * 1000;

      if (last === 0 || now - last >= fiveMinutes) {
        playCriticalBeep();
        setCriticalPopupCount(criticalNow);
        setShowCriticalPopup(true);
        showWindowCriticalPopup(criticalNow);
        toast.error("Critical patient(s) waiting", {
          description: `${criticalNow} critical case(s) in queue. Please escalate immediately.`,
          duration: 12000,
        });
        lastCriticalRepeatAlertAt.current = now;
      }
    }, 30_000);

    return () => window.clearInterval(timer);
  }, [livePatients]);

  const selectedPatientData = patients.find((p) => p.id === selectedPatient);

  useEffect(() => {
    const list = queueFilter === "queue" ? livePatients : admittedPatients;
    if (selectedPatient && !list.some((p) => p.id === selectedPatient)) {
      setSelectedPatient(null);
    }
  }, [queueFilter, livePatients, admittedPatients, selectedPatient]);

  useEffect(() => {
    if (selectedPatientData?.activePriority) {
      setOverridePriority(selectedPatientData.activePriority);
    }
    setDoctorDiagnosis(selectedPatientData?.doctorDiagnosis || "");
    setDoctorPlan(selectedPatientData?.doctorPlan || "");
    setRecommendedSpecialists(
      selectedPatientData?.recommendedSpecialists?.join(", ") || ""
    );
  }, [selectedPatientData?.id, selectedPatientData?.activePriority]);

  const submitOverride = async () => {
    if (!selectedPatientData?.triage) return;
    setSubmittingOverride(true);
    try {
      await fetch("/api/overrides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: selectedPatientData.id,
          originalPriority: selectedPatientData.activePriority || selectedPatientData.triage.priority,
          newPriority: overridePriority,
          doctorNote: overrideNote.trim(),
        }),
      });
      setOverrideNote("");
      await fetchPatients();
    } finally {
      setSubmittingOverride(false);
    }
  };

  const runSimulation = async () => {
    setSimulationRunning(true);
    try {
      await fetch("/api/simulation/inflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: simulationCount }),
      });
      await fetchPatients();
    } finally {
      setSimulationRunning(false);
    }
  };

  const markAsAdmitted = async () => {
    if (!selectedPatientData) return;
    await fetch(`/api/patients/${selectedPatientData.id}/admit`, {
      method: "POST",
    });
    setSelectedPatient(null);
    await fetchPatients();
  };

  const exportPatientReport = (patient: PatientWithTriage) => {
    const reportWindow = window.open("", "_blank", "width=900,height=700");
    if (!reportWindow) return;
    const latestOverride = patient.overrides?.[patient.overrides.length - 1];
    const note = latestOverride?.doctorNote || "None";
    const autoSpecialists = suggestSpecialists(
      patient.symptoms,
      patient.triage?.redFlags || [],
      patient.routing?.destination
    );
    const doctorSpecialists = patient.recommendedSpecialists || [];
    const mergedSpecialists = Array.from(
      new Set([...doctorSpecialists, ...autoSpecialists])
    );
    const score = patient.triage?.score ?? null;
    const riskBand =
      score === null
        ? "N/A"
        : score >= 85
          ? "Very High"
          : score >= 70
            ? "High"
            : score >= 40
              ? "Moderate"
              : "Lower";
    const timeline = [
      patient.createdAt ? `Checked-in: ${new Date(patient.createdAt).toLocaleString()}` : null,
      patient.admittedAt ? `Admitted/Seen: ${new Date(patient.admittedAt).toLocaleString()}` : null,
    ].filter(Boolean);
    reportWindow.document.write(`
      <html>
        <head>
          <title>Triage Report - ${patient.name}</title>
          <meta charset="utf-8" />
        </head>
        <body style="font-family: Arial; padding: 24px; color: #0f172a;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap: 16px;">
            <div>
              <h1 style="margin:0;">Patient Triage Summary</h1>
              <div style="margin-top:6px; color:#475569;">
                Generated: ${new Date().toLocaleString()}
              </div>
            </div>
            <div style="padding:10px 12px; border:1px solid #cbd5e1; border-radius:10px;">
              <div style="font-size:12px; color:#64748b;">Active Priority</div>
              <div style="font-size:18px; font-weight:700;">${patient.activePriority || "Pending"}</div>
              <div style="font-size:12px; color:#64748b; margin-top:4px;">Risk Band: ${riskBand}</div>
            </div>
          </div>

          <hr style="margin:18px 0; border:none; border-top:1px solid #e2e8f0;" />

          <h2 style="margin:0 0 8px 0;">Patient Details</h2>
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            <div><strong>Name:</strong> ${patient.name}</div>
            <div><strong>Age/Gender:</strong> ${patient.age} / ${patient.gender}</div>
            <div style="grid-column: 1 / -1;"><strong>Symptoms:</strong> ${patient.symptoms}</div>
            <div><strong>Duration:</strong> ${patient.duration}</div>
            <div><strong>Status:</strong> ${patient.status || "Waiting"}</div>
            <div style="grid-column: 1 / -1;"><strong>Medical history:</strong> ${
              (patient.medicalHistory || "").trim() ? patient.medicalHistory : "Not provided"
            }</div>
          </div>

          <h2 style="margin:18px 0 8px 0;">Clinical Insights</h2>
          <ul style="margin: 0; padding-left: 18px;">
            <li><strong>Risk score:</strong> ${score ?? "N/A"} / 100</li>
            <li><strong>Routing suggestion:</strong> ${patient.routing?.destination || "N/A"} — ${patient.routing?.reason || ""}</li>
            <li><strong>AI explanation:</strong> ${patient.triage?.explanation || "No triage explanation available."}</li>
          </ul>

          <h3 style="margin:14px 0 8px 0;">Red Flags</h3>
          ${
            (patient.triage?.redFlags?.length || 0) > 0
              ? `<ul style="margin:0; padding-left: 18px;">${patient.triage!.redFlags
                  .map((f) => `<li>${f}</li>`)
                  .join("")}</ul>`
              : `<div style="color:#475569;">No red flags recorded.</div>`
          }

          <h2 style="margin:18px 0 8px 0;">Doctor Assessment</h2>
          <div style="border:1px solid #e2e8f0; border-radius:10px; padding:12px;">
            <div><strong>Diagnosis:</strong> ${patient.doctorDiagnosis || "Not documented"}</div>
            <div style="margin-top:6px;"><strong>Plan:</strong> ${patient.doctorPlan || "Not documented"}</div>
            <div style="margin-top:6px;">
              <strong>Recommended specialists:</strong>
              ${mergedSpecialists.length ? mergedSpecialists.join(", ") : "None"}
            </div>
          </div>

          <h2 style="margin:18px 0 8px 0;">Audit / Timeline</h2>
          ${
            timeline.length
              ? `<ul style="margin:0; padding-left:18px;">${timeline
                  .map((t) => `<li>${t}</li>`)
                  .join("")}</ul>`
              : `<div style="color:#475569;">No timestamps available.</div>`
          }

          <h2 style="margin:18px 0 8px 0;">Overrides</h2>
          ${
            (patient.overrides?.length || 0) > 0
              ? `<div style="color:#0f172a;"><strong>Latest override:</strong> ${latestOverride?.originalPriority} → ${latestOverride?.newPriority} | ${note}</div>`
              : `<div style="color:#475569;">No overrides applied.</div>`
          }

          <div style="margin-top:18px; font-size:12px; color:#64748b;">
            This report is for triage support and does not replace clinical judgment.
          </div>
        </body>
      </html>
    `);
    reportWindow.document.close();
    reportWindow.focus();
    reportWindow.print();
  };

  const saveClinicalNotes = async () => {
    if (!selectedPatientData) return;
    setSavingClinical(true);
    try {
      await fetch(`/api/patients/${selectedPatientData.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorDiagnosis: doctorDiagnosis.trim(),
          doctorPlan: doctorPlan.trim(),
          recommendedSpecialists: recommendedSpecialists
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      await fetchPatients();
    } finally {
      setSavingClinical(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-blue-950 to-slate-950">
      {showCriticalPopup && (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm flex items-center justify-center px-4">
          <div className="w-full max-w-md rounded-xl border border-red-700/60 bg-slate-900 shadow-2xl p-6">
            <div className="flex items-start gap-3">
              <div className="bg-red-600/20 p-2 rounded-lg">
                <AlertTriangle className="w-6 h-6 text-red-400" />
              </div>
              <div className="flex-1">
                <h2 className="text-xl font-bold text-white">Critical Patient Alert</h2>
                <p className="text-sm text-red-200 mt-2">
                  {criticalPopupCount} critical patient
                  {criticalPopupCount === 1 ? "" : "s"} currently in queue.
                </p>
                <p className="text-xs text-slate-300 mt-2">
                  Please prioritize immediate clinical review and escalation.
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                onClick={() => setShowCriticalPopup(false)}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium"
              >
                Acknowledge
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-sm sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-blue-600 p-2 rounded-lg">
                <Heart className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">
                  MediFlow Triage
                </h1>
                <p className="text-sm text-slate-400">
                  Live Patient Queue & Priority Dashboard
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Link
                to="/"
                className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition"
              >
                Add New Patient
              </Link>
              <Link
                to="/doctor"
                className="px-3 py-2 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition flex items-center gap-2"
              >
                <Stethoscope className="w-4 h-4" />
                Doctor Dashboard
              </Link>
              <Link
                to="/analytics"
                className="px-3 py-2 rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition"
              >
                Analytics
              </Link>
              <button
                onClick={() => {
                  setLoading(true);
                  fetchPatients();
                }}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition"
              >
                <RefreshCw className="w-4 h-4" />
                Refresh
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-400 text-sm">Total Patients</p>
                <p className="text-3xl font-bold text-white mt-2">
                  {livePatients.length}
                </p>
              </div>
              <User className="w-8 h-8 text-blue-400" />
            </div>
          </div>

          <div className="bg-slate-900 border border-red-700/30 rounded-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-red-400 text-sm">Critical</p>
                <p className="text-3xl font-bold text-red-400 mt-2">
                  {criticalPatients}
                </p>
              </div>
              <AlertTriangle className="w-8 h-8 text-red-500" />
            </div>
          </div>

          <div className="bg-slate-900 border border-orange-700/30 rounded-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-orange-400 text-sm">Urgent</p>
                <p className="text-3xl font-bold text-orange-400 mt-2">
                  {urgentPatients}
                </p>
              </div>
              <AlertCircle className="w-8 h-8 text-orange-500" />
            </div>
          </div>

          <div className="bg-slate-900 border border-green-700/30 rounded-lg p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-green-400 text-sm">Moderate</p>
                <p className="text-3xl font-bold text-green-400 mt-2">
                  {moderatePatients}
                </p>
              </div>
              <Activity className="w-8 h-8 text-green-500" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
            <p className="text-sm text-slate-300 mb-2 flex items-center gap-2">
              <Play className="w-4 h-4 text-cyan-400" />
              Real-time Inflow Simulation
            </p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={20}
                value={simulationCount}
                onChange={(e) => setSimulationCount(Number(e.target.value))}
                className="w-20 px-2 py-1 rounded bg-slate-800 border border-slate-700 text-white"
              />
              <button
                onClick={runSimulation}
                disabled={simulationRunning}
                className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 disabled:opacity-60 text-white rounded"
              >
                {simulationRunning ? "Generating..." : "Generate Demo Patients"}
              </button>
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
            <p className="text-sm text-slate-300 mb-2 flex items-center gap-2">
              <Siren className="w-4 h-4 text-red-400" />
              Deterioration Alerts
            </p>
            <p className="text-2xl font-bold text-red-400">{deteriorationAlerts.length}</p>
            <p className="text-xs text-slate-500">Auto-updated every 5s with sound escalation.</p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-lg p-4">
            <p className="text-sm text-slate-300 mb-2">Auto Refresh</p>
            <button
              onClick={() => setAutoRefresh((v) => !v)}
              className={`px-3 py-1.5 rounded text-white ${autoRefresh ? "bg-green-600" : "bg-slate-700"}`}
            >
              {autoRefresh ? "Enabled" : "Disabled"}
            </button>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Patient Queue */}
          <div className="lg:col-span-2">
            <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden">
              <div className="border-b border-slate-800 px-6 py-4 bg-slate-800/50">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-xl font-bold text-white flex items-center gap-2">
                    <Zap className="w-5 h-5 text-yellow-400" />
                    {queueFilter === "queue" ? "Patient Queue" : "Seen by Doctor"}
                    <span className="text-sm text-slate-400 font-medium">
                      ({filteredPatients.length})
                    </span>
                  </h2>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setQueueFilter("queue")}
                      className={`px-3 py-1.5 rounded text-sm border transition ${
                        queueFilter === "queue"
                          ? "bg-blue-600 border-blue-500 text-white"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      In Queue
                    </button>
                    <button
                      onClick={() => setQueueFilter("seen")}
                      className={`px-3 py-1.5 rounded text-sm border transition ${
                        queueFilter === "seen"
                          ? "bg-blue-600 border-blue-500 text-white"
                          : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                      }`}
                    >
                      Seen
                    </button>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-800 max-h-[600px] overflow-y-auto">
                {loading ? (
                  <div className="p-8 text-center">
                    <div className="w-8 h-8 border-2 border-blue-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-slate-400">Loading patients...</p>
                  </div>
                ) : filteredPatients.length === 0 ? (
                  <div className="p-8 text-center">
                    <p className="text-slate-400">
                      {queueFilter === "queue"
                        ? "No patients in queue. Start by checking in a patient."
                        : "No admitted patients yet."}
                    </p>
                  </div>
                ) : (
                  filteredPatients.map((patient) => {
                    const colors = getPriorityColor(patient.activePriority);
                    return (
                      <button
                        key={patient.id}
                        onClick={() => setSelectedPatient(patient.id)}
                        className={`w-full px-6 py-4 hover:bg-slate-800/50 transition text-left border-l-4 ${
                          selectedPatient === patient.id
                            ? `border-l-blue-500 bg-slate-800/30 ${colors.bg}`
                            : "border-l-slate-700"
                        }`}
                      >
                        <div className="flex items-start justify-between mb-2">
                          <div className="flex-1">
                            <h3 className="font-semibold text-white">
                              {patient.name}
                            </h3>
                            <p className="text-sm text-slate-400">
                              {patient.age} years old • {patient.gender}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold border ${colors.bg} ${colors.border} ${colors.text}`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${colors.dot}`}
                              />
                              {patient.activePriority || "Pending"}
                            </span>
                          </div>
                        </div>

                        <p className="text-sm text-slate-400 mb-2">
                          {patient.symptoms.substring(0, 60)}
                          {patient.symptoms.length > 60 ? "..." : ""}
                        </p>

                        <div className="flex items-center gap-4 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {patient.waitingTime}
                          </span>
                          {patient.triage && (
                            <span className="flex items-center gap-1">
                              <TrendingUp className="w-3 h-3" />
                              Score: {patient.triage.score}
                            </span>
                          )}
                          {patient.routing && (
                            <span className="flex items-center gap-1">
                              <Route className="w-3 h-3" />
                              {patient.routing.destination}
                            </span>
                          )}
                        </div>
                        {patient.deterioration && (
                          <div className="mt-2 text-xs text-red-300 bg-red-900/30 border border-red-700/40 rounded p-2">
                            {patient.deterioration.message}
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Patient Details */}
          <div>
            {selectedPatientData ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden sticky top-24">
                <div className="border-b border-slate-800 px-6 py-4 bg-slate-800/50">
                  <h2 className="text-xl font-bold text-white">
                    Patient Details
                  </h2>
                </div>

                <div className="p-6 space-y-6">
                  {/* Patient Info */}
                  <div>
                    <h3 className="text-lg font-semibold text-white mb-3">
                      {selectedPatientData.name}
                    </h3>
                    <div className="space-y-2 text-sm text-slate-400">
                      <p>
                        <span className="text-slate-300">Age:</span>{" "}
                        {selectedPatientData.age} years
                      </p>
                      <p>
                        <span className="text-slate-300">Gender:</span>{" "}
                        {selectedPatientData.gender}
                      </p>
                      <p>
                        <span className="text-slate-300">Waiting:</span>{" "}
                        {selectedPatientData.waitingTime}
                      </p>
                    </div>
                  </div>

                  {/* Symptoms */}
                  <div className="border-t border-slate-800 pt-4">
                    <h4 className="font-semibold text-white mb-2 text-sm">
                      Symptoms
                    </h4>
                    <p className="text-sm text-slate-400">
                      {selectedPatientData.symptoms}
                    </p>
                    <p className="text-xs text-slate-500 mt-2">
                      Duration: {selectedPatientData.duration}
                    </p>
                  </div>

                  {/* Medical History */}
                  <div className="border-t border-slate-800 pt-4">
                    <h4 className="font-semibold text-white mb-2 text-sm">
                      Medical History
                    </h4>
                    <p className="text-sm text-slate-400 whitespace-pre-wrap">
                      {selectedPatientData.medicalHistory?.trim()
                        ? selectedPatientData.medicalHistory
                        : "Not provided"}
                    </p>
                  </div>

                  {/* Triage Result */}
                  {selectedPatientData.triage && (
                    <>
                      <div className="border-t border-slate-800 pt-4">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="font-semibold text-white text-sm">
                            Triage Result
                          </h4>
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${getPriorityColor(selectedPatientData.activePriority).bg} ${getPriorityColor(selectedPatientData.activePriority).border} ${getPriorityColor(selectedPatientData.activePriority).text}`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full ${getPriorityColor(selectedPatientData.activePriority).dot}`}
                            />
                            {selectedPatientData.activePriority}
                          </span>
                        </div>

                        <div className="bg-slate-800/50 rounded-lg p-3 mb-3">
                          <p className="text-xs text-slate-400 uppercase font-semibold mb-1">
                            Risk Score
                          </p>
                          <p className="text-2xl font-bold text-white">
                            {selectedPatientData.triage.score}
                            <span className="text-sm text-slate-400 ml-1">
                              /100
                            </span>
                          </p>
                        </div>

                        <p className="text-sm text-slate-400">
                          {selectedPatientData.triage.explanation}
                        </p>
                        {selectedPatientData.routing && (
                          <div className="mt-3 bg-blue-900/20 border border-blue-700/40 rounded p-3">
                            <p className="text-xs text-blue-300 uppercase mb-1">
                              Smart Routing Suggestion
                            </p>
                            <p className="text-sm text-blue-200 font-semibold">
                              {selectedPatientData.routing.destination}
                            </p>
                            <p className="text-xs text-slate-300 mt-1">
                              {selectedPatientData.routing.reason}
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Red Flags */}
                      {selectedPatientData.triage.redFlags &&
                        selectedPatientData.triage.redFlags.length > 0 && (
                          <div className="border-t border-slate-800 pt-4">
                            <h4 className="font-semibold text-red-400 text-sm mb-2 flex items-center gap-2">
                              <AlertTriangle className="w-4 h-4" />
                              Red Flags Detected
                            </h4>
                            <ul className="space-y-2">
                              {selectedPatientData.triage.redFlags.map(
                                (flag, idx) => (
                                  <li
                                    key={idx}
                                    className="text-sm text-red-300 flex items-start gap-2"
                                  >
                                    <span className="text-red-500 mt-1">•</span>
                                    {flag}
                                  </li>
                                )
                              )}
                            </ul>
                          </div>
                        )}
                      <div className="border-t border-slate-800 pt-4 space-y-3">
                        <h4 className="font-semibold text-white text-sm">
                          Doctor Override UI
                        </h4>
                        <select
                          value={overridePriority}
                          onChange={(e) => setOverridePriority(e.target.value as PriorityLevel)}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                        >
                          <option value="Critical">Critical</option>
                          <option value="Urgent">Urgent</option>
                          <option value="Moderate">Moderate</option>
                        </select>
                        <textarea
                          value={overrideNote}
                          onChange={(e) => setOverrideNote(e.target.value)}
                          placeholder="Doctor note for override..."
                          rows={3}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                        />
                        <button
                          onClick={submitOverride}
                          disabled={submittingOverride}
                          className="w-full px-3 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white rounded"
                        >
                          {submittingOverride ? "Submitting..." : "Apply Override"}
                        </button>
                        <button
                          onClick={() => exportPatientReport(selectedPatientData)}
                          className="w-full px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white rounded flex items-center justify-center gap-2"
                        >
                          <FileText className="w-4 h-4" />
                          Export PDF Report
                        </button>
                        <button
                          onClick={markAsAdmitted}
                          className="w-full px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded"
                        >
                          Mark Admitted / Seen by Doctor
                        </button>
                      </div>

                      <div className="border-t border-slate-800 pt-4 space-y-3">
                        <h4 className="font-semibold text-white text-sm">
                          Doctor Diagnosis & Referrals
                        </h4>
                        <textarea
                          value={doctorDiagnosis}
                          onChange={(e) => setDoctorDiagnosis(e.target.value)}
                          placeholder="Doctor diagnosis / impression..."
                          rows={3}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                        />
                        <textarea
                          value={doctorPlan}
                          onChange={(e) => setDoctorPlan(e.target.value)}
                          placeholder="Plan (tests, treatment, monitoring, follow-up)..."
                          rows={3}
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                        />
                        <input
                          value={recommendedSpecialists}
                          onChange={(e) => setRecommendedSpecialists(e.target.value)}
                          placeholder="Recommended specialists (comma separated)"
                          className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                        />
                        <button
                          onClick={saveClinicalNotes}
                          disabled={savingClinical}
                          className="w-full px-3 py-2 bg-cyan-700 hover:bg-cyan-800 disabled:opacity-60 text-white rounded"
                        >
                          {savingClinical ? "Saving..." : "Save Doctor Notes"}
                        </button>
                      </div>

                      {selectedPatientData.overrides &&
                        selectedPatientData.overrides.length > 0 && (
                          <div className="border-t border-slate-800 pt-4">
                            <h4 className="font-semibold text-white text-sm mb-2">
                              Override History
                            </h4>
                            <div className="space-y-2">
                              {selectedPatientData.overrides
                                .slice()
                                .reverse()
                                .slice(0, 3)
                                .map((ov) => (
                                  <div
                                    key={ov.id}
                                    className="text-xs bg-slate-800/50 border border-slate-700 rounded p-2 text-slate-300"
                                  >
                                    {ov.originalPriority} {"->"} {ov.newPriority}
                                    {ov.doctorNote ? ` | ${ov.doctorNote}` : ""}
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center">
                <User className="w-12 h-12 text-slate-600 mx-auto mb-4" />
                <p className="text-slate-400">
                  Select a patient to view details
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
