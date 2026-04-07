import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Stethoscope, AlertTriangle, FileText, Pill, Save, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import type { Patient, TriageResult, PriorityLevel, DoctorOverride } from "@shared/api";

interface DoctorRow extends Patient {
  id: string;
  triage?: TriageResult;
  activePriority?: PriorityLevel;
  latestOverride?: DoctorOverride;
}

export default function DoctorDashboard() {
  const [rows, setRows] = useState<DoctorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [queueFilter, setQueueFilter] = useState<"queue" | "seen">("queue");
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [doctorDiagnosis, setDoctorDiagnosis] = useState("");
  const [doctorPlan, setDoctorPlan] = useState("");
  const [recommendedSpecialists, setRecommendedSpecialists] = useState("");
  const [prescriptions, setPrescriptions] = useState("");
  const [saving, setSaving] = useState(false);
  const [markingSeen, setMarkingSeen] = useState(false);
  const [medicalHistory, setMedicalHistory] = useState("");
  const lastCriticalRepeatAlertAt = useRef<number>(0);

  const playCriticalBeep = () => {
    const audioCtx = new window.AudioContext();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 740;
    gainNode.gain.value = 0.03;
    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.18);
  };

  const fetchRows = async () => {
    setLoading(true);
    try {
      const patientsRes = await fetch("/api/patients");
      const patients = (await patientsRes.json()) as Patient[];

      const withMeta = await Promise.all(
        patients.map(async (p) => {
          const triageRes = await fetch(`/api/triage/${p.id}`);
          const triage = triageRes.ok ? ((await triageRes.json()) as TriageResult) : undefined;
          const overrideRes = await fetch(`/api/overrides/${p.id}`);
          const overrides = overrideRes.ok ? ((await overrideRes.json()) as DoctorOverride[]) : [];
          const latestOverride = overrides[overrides.length - 1];
          return {
            ...p,
            triage,
            latestOverride,
            activePriority: latestOverride?.newPriority || triage?.priority,
          } as DoctorRow;
        })
      );
      const rank = (p?: PriorityLevel) => (p === "Critical" ? 0 : p === "Urgent" ? 1 : p === "Moderate" ? 2 : 3);
      withMeta.sort((a, b) => {
        // Keep queue clinically sorted; seen sorted by most recently admitted
        if (queueFilter === "seen") {
          const at = new Date(a.admittedAt || a.createdAt || 0).getTime();
          const bt = new Date(b.admittedAt || b.createdAt || 0).getTime();
          return bt - at;
        }
        const pr = rank(a.activePriority) - rank(b.activePriority);
        if (pr !== 0) return pr;
        const at = new Date(a.createdAt || 0).getTime();
        const bt = new Date(b.createdAt || 0).getTime();
        return at - bt;
      });
      setRows(withMeta);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRows();
    const timer = setInterval(fetchRows, 7000);
    return () => clearInterval(timer);
  }, [queueFilter]);

  const criticalCount = useMemo(
    () => rows.filter((r) => r.activePriority === "Critical").length,
    [rows]
  );

  const filteredRows = useMemo(() => {
    return rows.filter((r) => (queueFilter === "queue" ? r.status !== "Admitted" : r.status === "Admitted"));
  }, [rows, queueFilter]);

  const selected = useMemo(
    () => filteredRows.find((r) => r.id === selectedPatientId) || null,
    [filteredRows, selectedPatientId]
  );

  useEffect(() => {
    if (!selected) {
      setDoctorDiagnosis("");
      setDoctorPlan("");
      setRecommendedSpecialists("");
      setPrescriptions("");
      setMedicalHistory("");
      return;
    }
    setDoctorDiagnosis(selected.doctorDiagnosis || "");
    setDoctorPlan(selected.doctorPlan || "");
    setRecommendedSpecialists((selected.recommendedSpecialists || []).join(", "));
    setPrescriptions(selected.prescriptions || "");
    setMedicalHistory(selected.medicalHistory || "");
  }, [selected?.id]);

  const saveNotes = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await fetch(`/api/patients/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicalHistory: medicalHistory.trim(),
          doctorDiagnosis: doctorDiagnosis.trim(),
          doctorPlan: doctorPlan.trim(),
          recommendedSpecialists: recommendedSpecialists
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          prescriptions: prescriptions.trim(),
        }),
      });
      await fetchRows();
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    // Repeat buzzer + popup every 5 minutes while any Critical patients exist in queue.
    const timer = window.setInterval(() => {
      const criticalNow = rows.filter((r) => r.status !== "Admitted" && r.activePriority === "Critical").length;
      if (criticalNow === 0) {
        lastCriticalRepeatAlertAt.current = 0;
        return;
      }
      const now = Date.now();
      const last = lastCriticalRepeatAlertAt.current;
      const fiveMinutes = 5 * 60 * 1000;
      if (last === 0 || now - last >= fiveMinutes) {
        playCriticalBeep();
        toast.error("Critical patient(s) waiting", {
          description: `${criticalNow} critical case(s) in queue. Please escalate immediately.`,
          duration: 12000,
        });
        lastCriticalRepeatAlertAt.current = now;
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [rows]);

  const markSeen = async () => {
    if (!selected) return;
    setMarkingSeen(true);
    try {
      await fetch(`/api/patients/${selected.id}/admit`, { method: "POST" });
      setSelectedPatientId(null);
      await fetchRows();
    } finally {
      setMarkingSeen(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-blue-950 to-slate-950 text-white">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <div className="flex items-center justify-between mb-6">
          <Link to="/dashboard" className="inline-flex items-center gap-2 text-blue-300 hover:text-blue-200">
            <ArrowLeft className="w-4 h-4" /> Back to Main Dashboard
          </Link>
          <Link to="/analytics" className="text-sm border border-slate-700 rounded px-3 py-1.5 hover:bg-slate-800">
            Analytics
          </Link>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 mb-6">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Stethoscope className="w-6 h-6 text-cyan-400" />
            Doctor Dashboard
          </h1>
          <p className="text-slate-400 mt-1">Condensed list optimized for clinical decision-making.</p>
          <p className="text-red-400 mt-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" /> Critical cases: {criticalCount}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between gap-3 p-4 border-b border-slate-800 bg-slate-800/40">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setQueueFilter("queue");
                      setSelectedPatientId(null);
                    }}
                    className={`px-3 py-1.5 rounded text-sm border transition ${
                      queueFilter === "queue"
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    In Queue
                  </button>
                  <button
                    onClick={() => {
                      setQueueFilter("seen");
                      setSelectedPatientId(null);
                    }}
                    className={`px-3 py-1.5 rounded text-sm border transition ${
                      queueFilter === "seen"
                        ? "bg-blue-600 border-blue-500 text-white"
                        : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    Seen
                  </button>
                </div>
                <div className="text-xs text-slate-400">Auto-refresh: every 7s</div>
              </div>

              <table className="w-full text-sm">
                <thead className="bg-slate-800/60">
                  <tr>
                    <th className="text-left p-3">Patient</th>
                    <th className="text-left p-3">Symptoms</th>
                    <th className="text-left p-3">Priority</th>
                    <th className="text-left p-3">Score</th>
                    <th className="text-left p-3">Latest Override Note</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td className="p-4 text-slate-400" colSpan={5}>
                        Loading...
                      </td>
                    </tr>
                  ) : filteredRows.length === 0 ? (
                    <tr>
                      <td className="p-4 text-slate-400" colSpan={5}>
                        {queueFilter === "queue" ? "No patients in queue." : "No seen/admitted patients."}
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-t border-slate-800 cursor-pointer hover:bg-slate-800/30 ${
                          selectedPatientId === row.id ? "bg-slate-800/40" : ""
                        }`}
                        onClick={() => setSelectedPatientId(row.id)}
                      >
                        <td className="p-3">
                          <p className="font-semibold">{row.name}</p>
                          <p className="text-slate-400">
                            {row.age}y, {row.gender}
                          </p>
                        </td>
                        <td className="p-3 text-slate-300">{row.symptoms}</td>
                        <td className="p-3">{row.activePriority || "Pending"}</td>
                        <td className="p-3">{row.triage?.score ?? "-"}</td>
                        <td className="p-3 text-slate-400">{row.latestOverride?.doctorNote || "-"}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            {selected ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sticky top-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-bold">{selected.name}</p>
                    <p className="text-sm text-slate-400">
                      {selected.age}y • {selected.gender} • Priority: {selected.activePriority || "Pending"}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">{selected.symptoms}</p>
                  </div>
                  {queueFilter === "queue" && (
                    <button
                      onClick={markSeen}
                      disabled={markingSeen}
                      className="inline-flex items-center gap-2 px-3 py-2 rounded bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {markingSeen ? "Marking..." : "Mark Seen"}
                    </button>
                  )}
                </div>

                <div className="mt-4 space-y-3">
                  <div>
                    <p className="text-xs text-slate-400 mb-1 flex items-center gap-2">
                      <FileText className="w-4 h-4" /> Doctor Notes
                    </p>
                    <textarea
                      value={medicalHistory}
                      onChange={(e) => setMedicalHistory(e.target.value)}
                      placeholder="Medical history (past illnesses, surgeries, allergies, medications, etc.)"
                      rows={3}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                    />
                    <textarea
                      value={doctorDiagnosis}
                      onChange={(e) => setDoctorDiagnosis(e.target.value)}
                      placeholder="Diagnosis / impression..."
                      rows={3}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                    />
                  </div>

                  <div>
                    <textarea
                      value={doctorPlan}
                      onChange={(e) => setDoctorPlan(e.target.value)}
                      placeholder="Plan (tests, treatment, monitoring, follow-up)..."
                      rows={3}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                    />
                  </div>

                  <div>
                    <input
                      value={recommendedSpecialists}
                      onChange={(e) => setRecommendedSpecialists(e.target.value)}
                      placeholder="Recommended specialists (comma separated)"
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                    />
                  </div>

                  <div>
                    <p className="text-xs text-slate-400 mb-1 flex items-center gap-2">
                      <Pill className="w-4 h-4" /> Prescriptions
                    </p>
                    <textarea
                      value={prescriptions}
                      onChange={(e) => setPrescriptions(e.target.value)}
                      placeholder="Rx (free text). Example: Paracetamol 500mg PO q6h PRN fever..."
                      rows={4}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-white"
                    />
                  </div>

                  <button
                    onClick={saveNotes}
                    disabled={saving}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded bg-cyan-700 hover:bg-cyan-800 disabled:opacity-60 text-white"
                  >
                    <Save className="w-4 h-4" />
                    {saving ? "Saving..." : "Save Notes & Prescriptions"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-slate-400">
                Select a patient to add notes and prescriptions.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
