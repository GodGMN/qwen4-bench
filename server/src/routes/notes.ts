import { Router } from "express";
import { z } from "zod";
import { addNote, deleteNote } from "../services/customers.js";
import { validate, ah } from "../middleware/validate.js";

const router = Router();

const noteBody = z.object({
  author: z.string().trim().min(1).max(100).default("You"),
  body: z.string().trim().min(1, "Note cannot be empty").max(2000),
});

const customerId = z.object({ id: z.coerce.number().int().positive() });

router.post(
  "/customers/:id/notes",
  ah(async (req, res) => {
    const v = validate({ params: req.params, body: req.body }, z.object({ params: customerId, body: noteBody }), res);
    if (!v) return;
    const note = await addNote(v.params.id, v.body.author || "You", v.body.body);
    if (!note) {
      res.status(404).json({ error: "Customer not found" });
      return;
    }
    res.status(201).json(note);
  }),
);

router.delete(
  "/notes/:id",
  ah(async (req, res) => {
    const v = validate(req.params, customerId, res);
    if (!v) return;
    const deleted = await deleteNote(v.id);
    if (!deleted) {
      res.status(404).json({ error: "Note not found" });
      return;
    }
    res.status(204).end();
  }),
);

export default router;