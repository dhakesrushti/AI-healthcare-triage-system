import { RequestHandler } from "express";
import { dataStore } from "../data-store";

export const getAnalyticsSummary: RequestHandler = (_req, res) => {
  try {
    res.json(dataStore.getAnalyticsSummary());
  } catch {
    res.status(500).json({ error: "Failed to fetch analytics summary" });
  }
};
