/**
 * Shared code between client and server
 * Useful to share types between client and server
 * and/or small pure JS functions that can be used on both client and server
 */

/**
 * Example response type for /api/demo
 */
export interface DemoResponse {
  message: string;
}

// ============ TRIAGE SYSTEM TYPES ============

export type PriorityLevel = "Critical" | "Urgent" | "Moderate";

export interface Vitals {
  heartRate: number;
  systolicBP: number;
  diastolicBP: number;
  spo2: number;
  temperature: number;
}

export interface Patient {
  id?: string;
  name: string;
  age: number;
  gender: string;
  symptoms: string;
  duration: string;
  medicalHistory?: string;
  status?: "Waiting" | "Admitted";
  admittedAt?: Date;
  doctorDiagnosis?: string;
  recommendedSpecialists?: string[];
  doctorPlan?: string;
  prescriptions?: string;
  createdAt?: Date;
}

export interface TriageResult {
  id?: string;
  patientId: string;
  priority: PriorityLevel;
  score: number;
  explanation: string;
  redFlags: string[];
  createdAt?: Date;
}

export interface DoctorOverride {
  id?: string;
  patientId: string;
  originalPriority: PriorityLevel;
  newPriority: PriorityLevel;
  doctorNote: string;
  createdAt?: Date;
}

export type RoutingDestination = "ICU" | "ER" | "OPD";

export interface RoutingSuggestion {
  patientId: string;
  destination: RoutingDestination;
  reason: string;
}

export interface DeteriorationAlert {
  patientId: string;
  severity: "high" | "medium";
  message: string;
}

export interface AnalyticsPoint {
  label: string;
  count: number;
}

export interface AnalyticsSummary {
  totalPatients: number;
  triagedPatients: number;
  averageScore: number;
  byPriority: AnalyticsPoint[];
  byRoute: AnalyticsPoint[];
  doctorOverrides: number;
  criticalWithoutOverride: number;
}

// ============ TRIAGE SCORING LOGIC ============

interface ScoringFactors {
  vitalScore: number;
  symptomScore: number;
  ageScore: number;
  redFlagScore: number;
}

export interface TriageAnalysis {
  score: number;
  priority: PriorityLevel;
  redFlags: string[];
  factors: ScoringFactors;
  explanation: string;
}

/**
 * Calculate triage score based on vitals, age, and symptoms
 * Score range: 0-100+
 * 70+: Critical, 40-69: Urgent, <40: Moderate
 */
export function calculateTriageScore(
  vitals: Vitals,
  age: number,
  symptoms: string
): TriageAnalysis {
  let score = 0;
  const redFlags: string[] = [];
  const factors = {
    vitalScore: 0,
    symptomScore: 0,
    ageScore: 0,
    redFlagScore: 0,
  };

  // ===== RED FLAG DETECTION =====
  if (vitals.spo2 < 90) {
    score += 40;
    redFlags.push("Low oxygen saturation (SpO2 < 90%)");
    factors.redFlagScore += 40;
  }

  if (vitals.spo2 < 85) {
    score += 20;
    redFlags.push("Critical oxygen saturation (SpO2 < 85%)");
    factors.redFlagScore += 20;
  }

  if (
    symptoms.toLowerCase().includes("chest pain") ||
    symptoms.toLowerCase().includes("chest discomfort")
  ) {
    score += 35;
    redFlags.push("Chest pain reported");
    factors.redFlagScore += 35;
  }

  if (vitals.temperature > 39.4) {
    // > 103°F
    score += 20;
    redFlags.push("High fever (> 103°F)");
    factors.redFlagScore += 20;
  }

  if (
    symptoms.toLowerCase().includes("unconscious") ||
    symptoms.toLowerCase().includes("unresponsive") ||
    symptoms.toLowerCase().includes("altered mental")
  ) {
    score += 50;
    redFlags.push("Unconsciousness or altered mental status");
    factors.redFlagScore += 50;
  }

  if (vitals.heartRate > 130 || vitals.heartRate < 40) {
    score += 25;
    redFlags.push("Abnormal heart rate (HR > 130 or < 40)");
    factors.redFlagScore += 25;
  }

  if (
    vitals.systolicBP > 180 ||
    vitals.systolicBP < 90 ||
    vitals.diastolicBP > 120
  ) {
    score += 20;
    redFlags.push("Abnormal blood pressure");
    factors.redFlagScore += 20;
  }

  // ===== VITAL SIGNS SCORING =====
  // SpO2 scoring (if not already flagged)
  if (vitals.spo2 < 95) {
    score += 15;
    factors.vitalScore += 15;
  }

  // Heart rate scoring
  if ((vitals.heartRate > 110 && vitals.heartRate <= 130) || (vitals.heartRate >= 40 && vitals.heartRate < 60)) {
    score += 10;
    factors.vitalScore += 10;
  }

  // Temperature scoring
  if (vitals.temperature > 38.3 && vitals.temperature <= 39.4) {
    score += 10;
    factors.vitalScore += 10;
  } else if (vitals.temperature > 37.2 && vitals.temperature <= 38.3) {
    score += 5;
    factors.vitalScore += 5;
  }

  // Blood pressure scoring
  if (
    (vitals.systolicBP > 150 && vitals.systolicBP <= 180) ||
    (vitals.systolicBP >= 100 && vitals.systolicBP < 90)
  ) {
    score += 8;
    factors.vitalScore += 8;
  }

  // ===== SYMPTOM SEVERITY SCORING =====
  const severeSymptoms = [
    "severe",
    "difficulty breathing",
    "shortness of breath",
    "severe pain",
    "bleeding",
    "head injury",
    "stroke",
    "seizure",
    "anaphylaxis",
  ];

  const hasSevereSymptom = severeSymptoms.some((symptom) =>
    symptoms.toLowerCase().includes(symptom)
  );

  if (hasSevereSymptom) {
    score += 20;
    factors.symptomScore += 20;
  }

  const moderateSymptoms = [
    "persistent pain",
    "vomiting",
    "abdominal pain",
    "dizziness",
    "confusion",
  ];

  const hasModerateSymptom = moderateSymptoms.some((symptom) =>
    symptoms.toLowerCase().includes(symptom)
  );

  if (hasModerateSymptom) {
    score += 12;
    factors.symptomScore += 12;
  }

  // ===== AGE SCORING =====
  if (age > 75) {
    score += 15;
    factors.ageScore += 15;
  } else if (age > 65) {
    score += 10;
    factors.ageScore += 10;
  } else if (age < 5) {
    score += 15;
    factors.ageScore += 15;
  } else if (age < 18) {
    score += 8;
    factors.ageScore += 8;
  }

  // ===== DETERMINE PRIORITY =====
  let priority: PriorityLevel;
  if (score >= 70) {
    priority = "Critical";
  } else if (score >= 40) {
    priority = "Urgent";
  } else {
    priority = "Moderate";
  }

  // ===== GENERATE EXPLANATION =====
  const explanationParts: string[] = [];

  if (redFlags.length > 0) {
    explanationParts.push(
      `Red flags detected: ${redFlags.join(", ")}.`
    );
  }

  if (factors.vitalScore > 0) {
    explanationParts.push(`Vital signs abnormalities detected.`);
  }

  if (factors.symptomScore > 0) {
    explanationParts.push(`Reported symptoms indicate potential severity.`);
  }

  if (factors.ageScore > 0) {
    explanationParts.push(`Age is a contributing risk factor.`);
  }

  if (explanationParts.length === 0) {
    explanationParts.push("Patient vitals and symptoms are within normal ranges.");
  }

  const explanation = explanationParts.join(" ");

  return {
    score: Math.min(score, 100),
    priority,
    redFlags,
    factors,
    explanation,
  };
}

export function getRoutingSuggestion(
  patientId: string,
  priority: PriorityLevel,
  score: number,
  redFlags: string[]
): RoutingSuggestion {
  if (
    priority === "Critical" ||
    score >= 85 ||
    redFlags.some((flag) => flag.toLowerCase().includes("oxygen"))
  ) {
    return {
      patientId,
      destination: "ICU",
      reason: "Critical severity or oxygen-related red flags need intensive monitoring.",
    };
  }

  if (priority === "Urgent" || score >= 50) {
    return {
      patientId,
      destination: "ER",
      reason: "Urgent risk profile needs rapid physician evaluation.",
    };
  }

  return {
    patientId,
    destination: "OPD",
    reason: "Stable presentation suitable for standard outpatient care.",
  };
}

export function suggestSpecialists(
  symptoms: string,
  redFlags: string[],
  routing?: RoutingDestination
): string[] {
  const text = `${symptoms} ${redFlags.join(" ")}`.toLowerCase();
  const add = (set: Set<string>, specialist: string) => set.add(specialist);
  const out = new Set<string>();

  if (routing === "ICU") add(out, "Critical Care");
  if (routing === "ER") add(out, "Emergency Medicine");

  if (text.includes("chest pain") || text.includes("heart") || text.includes("abnormal heart")) {
    add(out, "Cardiology");
  }
  if (text.includes("oxygen") || text.includes("spo2") || text.includes("shortness of breath") || text.includes("difficulty breathing")) {
    add(out, "Pulmonology");
  }
  if (text.includes("stroke") || text.includes("seizure") || text.includes("altered mental") || text.includes("confusion") || text.includes("head injury")) {
    add(out, "Neurology");
  }
  if (text.includes("abdominal") || text.includes("vomiting")) {
    add(out, "Gastroenterology");
  }
  if (text.includes("high fever") || text.includes("fever") || text.includes("sepsis")) {
    add(out, "Infectious Disease");
  }
  if (text.includes("bleeding")) {
    add(out, "General Surgery");
  }

  if (out.size === 0) {
    add(out, "General Medicine");
  }

  return Array.from(out);
}
