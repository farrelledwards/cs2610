import express from "express";
import { listNotes } from "../models/notes.js";
import { requireAuth } from "../middleware/auth.js";

const router = express.Router();

// GET /api/notes: the logged-in user's notes
router.get("/", requireAuth, async (req, res) => {
  const notes = await listNotes(req.user.id);
  res.json(notes);
});

export default router;
