import { Link } from "react-router-dom";
import { ArrowLeft, AlertCircle } from "lucide-react";

export default function PatientDetails() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-blue-950 to-slate-950">
      <div className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <Link
            to="/dashboard"
            className="flex items-center gap-2 text-blue-400 hover:text-blue-300 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-12 sm:px-6 lg:px-8">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center">
          <AlertCircle className="w-16 h-16 text-slate-600 mx-auto mb-6" />
          <h1 className="text-2xl font-bold text-white mb-2">
            Patient Details Page
          </h1>
          <p className="text-slate-400 mb-6">
            This page is a placeholder for detailed patient information, medical
            history, and treatment notes.
          </p>
          <p className="text-slate-500 text-sm">
            Continue prompting to have us implement specific features like:
            <br />
            <br />
            • Detailed patient medical history
            <br />
            • Treatment notes and follow-ups
            <br />
            • Medication information
            <br />
            • Lab results and imaging reports
            <br />
            • PDF report generation
          </p>

          <Link
            to="/dashboard"
            className="mt-8 inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
