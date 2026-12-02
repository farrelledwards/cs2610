import express from "express";
import { listMessages, addMessage } from "../models/messages.js";
import { broadcast } from "../websocket.js";

const router = express.Router();

// GET /api/messages
// Returns the current message list.
router.get("/", (req, res) => {
  res.json(listMessages());
});

// POST /api/messages
// Adds a message to the list.
router.post("/", (req, res) => {
  const { author, text } = req.body;

  if (!text) {
    return res.status(400).json({ error: "Text is required." });
  }

  const message = addMessage(author || "Anonymous", text);
  broadcast({type: "message", message});

  res.status(201).json({ message });
});

export default router;
