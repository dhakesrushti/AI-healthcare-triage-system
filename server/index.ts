import "dotenv/config";
import express from "express";
import cors from "cors";
import { handleDemo } from "./routes/demo";
import {
  createPatient,
  getPatients,
  getPatient,
  admitPatient,
  updatePatient,
} from "./routes/patients";
import { calculateTriage, getTriageResult } from "./routes/triage";
import { createOverride, getOverrides } from "./routes/overrides";
import { getAnalyticsSummary } from "./routes/analytics";
import { generateInflow } from "./routes/simulation";
import { Server as SocketIOServer } from "socket.io";
import type { Server } from "http";

// Global Socket.io instance
let io: SocketIOServer | null = null;

export function createServer() {
  const app = express();

  // Middleware
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Example API routes
  app.get("/api/ping", (_req, res) => {
    const ping = process.env.PING_MESSAGE ?? "ping";
    res.json({ message: ping });
  });

  app.get("/api/demo", handleDemo);

  // Patient management routes
  app.post("/api/patients", createPatient);
  app.get("/api/patients", getPatients);
  app.get("/api/patients/:id", getPatient);
  app.post("/api/patients/:id/admit", admitPatient);
  app.patch("/api/patients/:id", updatePatient);

  // Triage routes
  app.post("/api/triage", (req, res, next) => {
    calculateTriage(req, res, next);
    // Emit real-time update to all connected clients
    if (io) {
      io.emit("triageUpdated", {
        patientId: req.body.patientId,
        timestamp: new Date(),
      });
    }
  });
  app.get("/api/triage/:patientId", getTriageResult);

  // Doctor override routes
  app.post("/api/overrides", (req, res, next) => {
    createOverride(req, res, next);
    // Emit real-time override update
    if (io) {
      io.emit("overrideCreated", {
        patientId: req.body.patientId,
        timestamp: new Date(),
      });
    }
  });
  app.get("/api/overrides/:patientId", getOverrides);

  // Analytics and simulation routes
  app.get("/api/analytics/summary", getAnalyticsSummary);
  app.post("/api/simulation/inflow", (req, res, next) => {
    generateInflow(req, res, next);
    if (io) {
      io.emit("inflowGenerated", {
        count: req.body.count || 3,
        timestamp: new Date(),
      });
    }
  });

  return app;
}

// Initialize Socket.io on the HTTP server
export function initializeSocketIO(httpServer: Server) {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    socket.on("disconnect", () => {
      console.log("Client disconnected:", socket.id);
    });

    // Handle alerts subscription
    socket.on("subscribe:alerts", () => {
      socket.join("alerts");
    });

    // Handle dashboard subscription
    socket.on("subscribe:dashboard", () => {
      socket.join("dashboard");
    });
  });

  return io;
}

export function getSocketIO() {
  return io;
}
