import { RequestHandler } from "express";
import { calculateTriageScore } from "../../shared/api";
import type { Vitals, TriageResult } from "../../shared/api";
import { dataStore } from "../data-store";

const getParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? value[0] || "" : value || "";

export const calculateTriage: RequestHandler = (req, res) => {
  try {
    const { patientId, vitals, age, symptoms } = req.body;

    if (!patientId || !vitals || age === undefined || !symptoms) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    // Validate vitals
    const vitalData: Vitals = {
      heartRate: Number(vitals.heartRate),
      systolicBP: Number(vitals.systolicBP),
      diastolicBP: Number(vitals.diastolicBP),
      spo2: Number(vitals.spo2),
      temperature: Number(vitals.temperature),
    };

    if (
      isNaN(vitalData.heartRate) ||
      isNaN(vitalData.systolicBP) ||
      isNaN(vitalData.diastolicBP) ||
      isNaN(vitalData.spo2) ||
      isNaN(vitalData.temperature)
    ) {
      res.status(400).json({ error: "Invalid vital signs" });
      return;
    }

    // Calculate triage score
    const analysis = calculateTriageScore(vitalData, age, symptoms);

    // Save triage result
    const triageResult: TriageResult = {
      patientId,
      priority: analysis.priority,
      score: analysis.score,
      explanation: analysis.explanation,
      redFlags: analysis.redFlags,
    };

    const saved = dataStore.saveTriageResult(triageResult);
    res.json({ ...saved, ...analysis });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to calculate triage" });
  }
};

export const getTriageResult: RequestHandler = (req, res) => {
  try {
    const patientId = getParam(req.params.patientId);
    const result = dataStore.getTriageResult(patientId);
    if (!result) {
      res.status(404).json({ error: "No triage result found" });
      return;
    }
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch triage result" });
  }
};
