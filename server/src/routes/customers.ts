import { Router } from "express";
import { z } from "zod";
import type { CustomerQuery } from "@churn/shared";
import { PLAN_NAMES, RISK_BANDS, SORT_FIELDS, STATUSES } from "@churn/shared";
import { listCustomers, getCustomerDetail } from "../services/customers.js";
import { validate, ah } from "../middleware/validate.js";

const router = Router();

const planEnum = z.enum(PLAN_NAMES as [string, ...string[]]);
const statusEnum = z.enum(STATUSES as [string, ...string[]]);
const riskEnum = z.enum(RISK_BANDS as [string, ...string[]]);
const sortEnum = z.enum(SORT_FIELDS as [string, ...string[]]);

const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(200).optional(),
  status: statusEnum.optional(),
  plan: planEnum.optional(),
  risk: riskEnum.optional(),
  sort: sortEnum.default("risk"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

router.get(
  "/",
  ah(async (req, res) => {
    const q = validate(req.query, listQuery, res);
    if (!q) return;
    res.json(await listCustomers(q as CustomerQuery));
  }),
);

const idSchema = z.object({ id: z.coerce.number().int().positive() });

router.get(
  "/:id",
  ah(async (req, res) => {
    const v = validate(req.params, idSchema, res);
    if (!v) return;
    const customer = await getCustomerDetail(v.id);
    if (!customer) {
      res.status(404).json({ error: "Customer not found" });
      return;
    }
    res.json(customer);
  }),
);

export default router;