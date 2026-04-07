import { RequestHandler } from "express";
import { calculateTriageScore } from "../../shared/api";
import type { Patient, Vitals } from "../../shared/api";
import { dataStore } from "../data-store";

const firstNames = ["Ravi", "Anita", "Farah", "Kabir", "Nisha", "Arjun"];
const lastNames = ["Singh", "Khan", "Das", "Sharma", "Patel", "Roy"];
const symptomTemplates = [
  "chest pain and shortness of breath",
  "persistent abdominal pain with vomiting",
  "high fever and dizziness",
  "head injury after a fall",
  "severe cough and low oxygen",
  "moderate weakness and confusion",
];

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function createMockVitals(): Vitals {
  return {
    heartRate: randomInt(55, 140),
    systolicBP: randomInt(85, 185),
    diastolicBP: randomInt(55, 125),
    spo2: randomInt(82, 100),
    temperature: Number((Math.random() * 5 + 97).toFixed(1)),
  };
}

export const generateInflow: RequestHandler = (req, res) => {
  try {
    const count = Math.max(1, Math.min(20, Number(req.body.count || 3)));
    const generatedPatients: Array<{ id: string; priority: string }> = [];

    for (let i = 0; i < count; i++) {
      const age = randomInt(1, 90);
      const patient: Patient = {
        name: `${firstNames[randomInt(0, firstNames.length - 1)]} ${lastNames[randomInt(0, lastNames.length - 1)]}`,
        age,
        gender: ["Male", "Female", "Other"][randomInt(0, 2)],
        symptoms: symptomTemplates[randomInt(0, symptomTemplates.length - 1)],
        duration: `${randomInt(1, 12)} hours`,
      };

      const savedPatient = dataStore.createPatient(patient);
      const vitals = createMockVitals();
      const analysis = calculateTriageScore(vitals, age, patient.symptoms);

      dataStore.saveTriageResult({
        patientId: savedPatient.id,
        priority: analysis.priority,
        score: analysis.score,
        explanation: analysis.explanation,
        redFlags: analysis.redFlags,
      });

      generatedPatients.push({
        id: savedPatient.id,
        priority: analysis.priority,
      });
    }

    res.json({
      created: generatedPatients.length,
      patients: generatedPatients,
    });
  } catch {
    res.status(500).json({ error: "Failed to generate inflow simulation data" });
  }
};
