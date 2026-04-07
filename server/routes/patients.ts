import { RequestHandler } from "express";
import type { Patient } from "../../shared/api";
import { dataStore } from "../data-store";

const getParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? value[0] || "" : value || "";

export const createPatient: RequestHandler = (req, res) => {
  try {
    const patientData: Patient = {
      name: req.body.name,
      age: req.body.age,
      gender: req.body.gender,
      symptoms: req.body.symptoms,
      duration: req.body.duration,
      medicalHistory:
        typeof req.body.medicalHistory === "string" ? req.body.medicalHistory : undefined,
    };

    if (!patientData.name || !patientData.age || !patientData.symptoms) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    const patient = dataStore.createPatient(patientData);
    res.json(patient);
  } catch (error) {
    res.status(500).json({ error: "Failed to create patient" });
  }
};

export const getPatients: RequestHandler = (req, res) => {
  try {
    const patients = dataStore.getAllPatients();
    res.json(patients);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch patients" });
  }
};

export const getPatient: RequestHandler = (req, res) => {
  try {
    const patientId = getParam(req.params.id);
    const patient = dataStore.getPatient(patientId);
    if (!patient) {
      res.status(404).json({ error: "Patient not found" });
      return;
    }
    res.json(patient);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch patient" });
  }
};

export const admitPatient: RequestHandler = (req, res) => {
  try {
    const patientId = getParam(req.params.id);
    const patient = dataStore.admitPatient(patientId);
    if (!patient) {
      res.status(404).json({ error: "Patient not found" });
      return;
    }
    res.json(patient);
  } catch (error) {
    res.status(500).json({ error: "Failed to admit patient" });
  }
};

export const updatePatient: RequestHandler = (req, res) => {
  try {
    const patientId = getParam(req.params.id);
    const updates: Partial<Patient> = {
      medicalHistory:
        typeof req.body.medicalHistory === "string" ? req.body.medicalHistory : undefined,
      doctorDiagnosis:
        typeof req.body.doctorDiagnosis === "string"
          ? req.body.doctorDiagnosis
          : undefined,
      doctorPlan:
        typeof req.body.doctorPlan === "string" ? req.body.doctorPlan : undefined,
      prescriptions:
        typeof req.body.prescriptions === "string" ? req.body.prescriptions : undefined,
      recommendedSpecialists: Array.isArray(req.body.recommendedSpecialists)
        ? (req.body.recommendedSpecialists.filter((x: unknown) => typeof x === "string") as string[])
        : typeof req.body.recommendedSpecialists === "string"
          ? req.body.recommendedSpecialists
              .split(",")
              .map((s: string) => s.trim())
              .filter(Boolean)
          : undefined,
    };

    const patient = dataStore.updatePatient(patientId, updates);
    if (!patient) {
      res.status(404).json({ error: "Patient not found" });
      return;
    }
    res.json(patient);
  } catch (error) {
    res.status(500).json({ error: "Failed to update patient" });
  }
};
