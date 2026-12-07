import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { listNotes, addNote, deleteNote } from "../models/notes.js";

// Tools never touch SQL. They call model functions (see CLAUDE.md: MVC).
// The user's id comes from config.configurable (set by the server from the
// session cookie). It is NOT a tool argument, so the model cannot choose it.

export const listNotesTool = tool(
  async (_input, config) => {
    const notes = await listNotes(config.configurable.userId);
    if (notes.length === 0) return "The user has no notes.";
    return notes.map((n) => `#${n.id}: ${n.text}`).join("\n");
  },
  {
    name: "list_notes",
    description: "List all of the current user's saved notes with their ids.",
    schema: z.object({}),
  }
);

export const addNoteTool = tool(
  async ({ text }, config) => {
    const note = await addNote(config.configurable.userId, text);
    return `Saved note #${note.id}: ${note.text}`;
  },
  {
    name: "add_note",
    description: "Save a new note for the current user.",
    schema: z.object({ text: z.string().describe("The note text") }),
  }
);

export const deleteNoteTool = tool(
  async ({ id }, config) => {
    const deleted = await deleteNote(config.configurable.userId, id);
    return deleted ? `Deleted note #${id}.` : `No note #${id} found.`;
  },
  {
    name: "delete_note",
    description:
      "Permanently delete one of the current user's notes by id. Call list_notes first to find the id.",
    schema: z.object({ id: z.number().describe("The note id") }),
  }
);

export const tools = [listNotesTool, addNoteTool, deleteNoteTool];
export const toolsByName = Object.fromEntries(tools.map((t) => [t.name, t]));

// Tools that change data need a human's approval (used in Step 6)
export const NEEDS_APPROVAL = new Set(["add_note", "delete_note"]);
