import { Router } from "express";
import { z } from "zod";
import type { MetricsQuery } from "@churn/shared";
import { PLAN_NAMES } from "@churn/shared";
import { getSummary, getTimeseries, getPlanBreakdown } from "../services/metrics.js";
import { validate, ah } from "../middleware/validate.js";

const router = Router();

const planEnum = z.enum(PLAN_NAMES as [string, ...string[]]);

const metricsQuery = z.object({
  months: z.coerce.number().int().min(1).max(24).default(3),
  plan: planEnum.optional(),
});

router.get(
  "/summary",
  ah(async (req, res) => {
    const q = validate(req.query, metricsQuery, res);
    if (!q) return;
    res.json(await getSummary(q as MetricsQuery));
  }),
);

router.get(
  "/timeseries",
  ah(async (req, res) => {
    const q = validate(req.query, metricsQuery, res);
    if (!q) return;
    res.json(await getTimeseries(q as MetricsQuery));
  }),
);

router.get(
  "/plans",
  ah(async (_req, res) => {
    res.json(await getPlanBreakdown());
  }),
);

export default router;