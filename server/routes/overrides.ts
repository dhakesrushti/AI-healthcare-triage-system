import { RequestHandler } from "express";
import type { DoctorOverride } from "../../shared/api";
import { dataStore } from "../data-store";

const getParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? value[0] || "" : value || "";

export const createOverride: RequestHandler = (req, res) => {
  try {
    const {
      patientId,
      originalPriority,
      newPriority,
      doctorNote,
    } = req.body;

    if (!patientId || !originalPriority || !newPriority) {
      res.status(400).json({ error: "Missing required fields" });
      return;
    }

    const override: DoctorOverride = {
      patientId,
      originalPriority,
      newPriority,
      doctorNote: doctorNote || "",
    };

    const saved = dataStore.createOverride(override);
    res.json(saved);
  } catch (error) {
    res.status(500).json({ error: "Failed to create override" });
  }
};

export const getOverrides: RequestHandler = (req, res) => {
  try {
    const patientId = getParam(req.params.patientId);
    const overrides = dataStore.getOverrides(patientId);
    res.json(overrides);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch overrides" });
  }
};
