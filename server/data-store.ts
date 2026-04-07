// Lightweight persistent data store (JSON file on disk)

import type {
  Patient,
  TriageResult,
  DoctorOverride,
  AnalyticsSummary,
  AnalyticsPoint,
} from "../shared/api";
import { getRoutingSuggestion } from "../shared/api";
import fs from "fs";
import path from "path";

interface StoredPatient extends Patient {
  id: string;
  createdAt: Date;
}

interface StoredTriageResult extends TriageResult {
  createdAt: Date;
}

interface StoredOverride extends DoctorOverride {
  createdAt: Date;
}

export class DataStore {
  private patients: Map<string, StoredPatient> = new Map();
  private triageResults: Map<string, StoredTriageResult> = new Map();
  private overrides: Map<string, StoredOverride[]> = new Map();
  private patientCounter = 0;
  private storagePath = path.join(process.cwd(), ".data", "store.json");

  constructor() {
    this.loadFromDisk();
  }

  private ensureStorageDir() {
    const dir = path.dirname(this.storagePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  private loadFromDisk() {
    try {
      if (!fs.existsSync(this.storagePath)) return;
      const raw = fs.readFileSync(this.storagePath, "utf-8");
      const parsed = JSON.parse(raw) as {
        patientCounter: number;
        patients: StoredPatient[];
        triageResults: StoredTriageResult[];
        overrides: Array<[string, StoredOverride[]]>;
      };

      this.patientCounter = parsed.patientCounter || 0;
      this.patients = new Map(
        (parsed.patients || []).map((p) => [
          p.id,
          {
            ...p,
            createdAt: new Date(p.createdAt),
            admittedAt: p.admittedAt ? new Date(p.admittedAt) : undefined,
          },
        ])
      );
      this.triageResults = new Map(
        (parsed.triageResults || []).map((t) => [
          t.patientId,
          { ...t, createdAt: new Date(t.createdAt) },
        ])
      );
      this.overrides = new Map(
        (parsed.overrides || []).map(([key, list]) => [
          key,
          list.map((o) => ({ ...o, createdAt: new Date(o.createdAt) })),
        ])
      );
    } catch (error) {
      console.error("Failed to load data store from disk:", error);
    }
  }

  private saveToDisk() {
    try {
      this.ensureStorageDir();
      const payload = {
        patientCounter: this.patientCounter,
        patients: Array.from(this.patients.values()),
        triageResults: Array.from(this.triageResults.values()),
        overrides: Array.from(this.overrides.entries()),
      };
      fs.writeFileSync(this.storagePath, JSON.stringify(payload, null, 2), "utf-8");
    } catch (error) {
      console.error("Failed to persist data store:", error);
    }
  }

  // Patient operations
  createPatient(patient: Patient): StoredPatient {
    const id = `patient_${++this.patientCounter}`;
    const storedPatient: StoredPatient = {
      ...patient,
      id,
      status: "Waiting",
      createdAt: new Date(),
    };
    this.patients.set(id, storedPatient);
    this.saveToDisk();
    return storedPatient;
  }

  getPatient(id: string): StoredPatient | undefined {
    return this.patients.get(id);
  }

  getAllPatients(): StoredPatient[] {
    return Array.from(this.patients.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    );
  }

  updatePatient(id: string, updates: Partial<Patient>): StoredPatient | undefined {
    const patient = this.patients.get(id);
    if (!patient) return undefined;
    const updated = { ...patient, ...updates };
    this.patients.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  admitPatient(id: string): StoredPatient | undefined {
    const patient = this.patients.get(id);
    if (!patient) return undefined;
    const updated: StoredPatient = {
      ...patient,
      status: "Admitted",
      admittedAt: new Date(),
    };
    this.patients.set(id, updated);
    this.saveToDisk();
    return updated;
  }

  // Triage operations
  saveTriageResult(result: TriageResult): StoredTriageResult {
    const storedResult: StoredTriageResult = {
      ...result,
      id: result.id || `triage_${result.patientId}_${Date.now()}`,
      createdAt: new Date(),
    };
    this.triageResults.set(result.patientId, storedResult);
    this.saveToDisk();
    return storedResult;
  }

  getTriageResult(patientId: string): StoredTriageResult | undefined {
    return this.triageResults.get(patientId);
  }

  // Override operations
  createOverride(override: DoctorOverride): StoredOverride {
    const storedOverride: StoredOverride = {
      ...override,
      id: `override_${override.patientId}_${Date.now()}`,
      createdAt: new Date(),
    };

    const overrideList = this.overrides.get(override.patientId) || [];
    overrideList.push(storedOverride);
    this.overrides.set(override.patientId, overrideList);
    this.saveToDisk();

    return storedOverride;
  }

  getOverrides(patientId: string): StoredOverride[] {
    return this.overrides.get(patientId) || [];
  }

  getAllOverrides(): StoredOverride[] {
    return Array.from(this.overrides.values()).flat();
  }

  getAnalyticsSummary(): AnalyticsSummary {
    const patients = this.getAllPatients();
    const triageResults = Array.from(this.triageResults.values());
    const overrides = this.getAllOverrides();

    const byPriorityMap = new Map<string, number>();
    const byRouteMap = new Map<string, number>();
    let scoreSum = 0;

    for (const triage of triageResults) {
      byPriorityMap.set(
        triage.priority,
        (byPriorityMap.get(triage.priority) || 0) + 1
      );
      scoreSum += triage.score;

      const route = getRoutingSuggestion(
        triage.patientId,
        triage.priority,
        triage.score,
        triage.redFlags
      ).destination;
      byRouteMap.set(route, (byRouteMap.get(route) || 0) + 1);
    }

    const criticalWithoutOverride = triageResults.filter((t) => {
      if (t.priority !== "Critical") return false;
      const patientOverrides = this.overrides.get(t.patientId) || [];
      return patientOverrides.length === 0;
    }).length;

    const toPoints = (source: Map<string, number>): AnalyticsPoint[] =>
      Array.from(source.entries()).map(([label, count]) => ({ label, count }));

    return {
      totalPatients: patients.length,
      triagedPatients: triageResults.length,
      averageScore:
        triageResults.length === 0
          ? 0
          : Number((scoreSum / triageResults.length).toFixed(1)),
      byPriority: toPoints(byPriorityMap),
      byRoute: toPoints(byRouteMap),
      doctorOverrides: overrides.length,
      criticalWithoutOverride,
    };
  }
}

// Global instance
export const dataStore = new DataStore();
