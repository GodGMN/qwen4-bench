import express from "express";
import cors from "cors";
import { query } from "./db/pool.js";
import metricsRoutes from "./routes/metrics.js";
import customerRoutes from "./routes/customers.js";
import noteRoutes from "./routes/notes.js";
import { errorHandler, notFound, requestLogger } from "./middleware/errors.js";

export function createApp(): express.Express {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "256kb" }));
  app.use(requestLogger);

  app.get("/api/health", async (_req, res, next) => {
    try {
      await query("SELECT 1");
      res.json({ status: "ok" });
    } catch (err) {
      next(err);
    }
  });

  app.use("/api/metrics", metricsRoutes);
  app.use("/api/customers", customerRoutes);
  app.use("/api", noteRoutes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}