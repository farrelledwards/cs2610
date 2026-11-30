import express from "express";
import { Poll } from '../models/poll.js';

const router = express.Router();

router.get('/', async (req, res) => {
  const polls = await Poll.getAll();
  res.json({polls});
});

router.get('/:id', async (req, res) => {
  const poll = await Poll.findById(req.params.id);

  res.json({ poll });
});


export default router;
