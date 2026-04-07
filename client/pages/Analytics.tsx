import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BarChart3 } from "lucide-react";
import type { AnalyticsSummary } from "@shared/api";

export default function Analytics() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/analytics/summary");
      if (res.ok) setSummary((await res.json()) as AnalyticsSummary);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
    const timer = setInterval(loadSummary, 10000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-blue-950 to-slate-950 text-white">
      <div className="max-w-7xl mx-auto px-4 py-6">
        <Link to="/dashboard" className="inline-flex items-center gap-2 text-blue-300 hover:text-blue-200">
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div className="mt-4 bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-cyan-400" />
            Analytics & Statistics
          </h1>
          <p className="text-slate-400">Operational metrics and trend snapshots.</p>
        </div>

        {loading || !summary ? (
          <div className="mt-6 text-slate-400">Loading analytics...</div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded p-4">
                <p className="text-slate-400 text-xs">Total Patients</p>
                <p className="text-2xl font-bold">{summary.totalPatients}</p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded p-4">
                <p className="text-slate-400 text-xs">Triaged</p>
                <p className="text-2xl font-bold">{summary.triagedPatients}</p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded p-4">
                <p className="text-slate-400 text-xs">Avg Risk Score</p>
                <p className="text-2xl font-bold">{summary.averageScore}</p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded p-4">
                <p className="text-slate-400 text-xs">Doctor Overrides</p>
                <p className="text-2xl font-bold">{summary.doctorOverrides}</p>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded p-4">
                <h2 className="font-semibold mb-3">Priority Distribution</h2>
                <div className="space-y-2">
                  {summary.byPriority.map((item) => (
                    <div key={item.label} className="flex justify-between text-sm">
                      <span className="text-slate-300">{item.label}</span>
                      <span>{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded p-4">
                <h2 className="font-semibold mb-3">Smart Route Distribution</h2>
                <div className="space-y-2">
                  {summary.byRoute.map((item) => (
                    <div key={item.label} className="flex justify-between text-sm">
                      <span className="text-slate-300">{item.label}</span>
                      <span>{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
