import "dotenv/config";
import { makeModel } from "./model.js";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { z } from "zod";

const DRY_RUN = process.env.DRY_RUN === "true";
const model = makeModel();

const State = new StateSchema({
  message: z.string().default(""),
  kind: z.string().default(""),
  response: z.string().default(""),
});

// Ask the model for ONE word, then our code decides the route
async function classify(state) {
  if (DRY_RUN) {
    console.log("[DRY_RUN] classify: skipping model call");
    return { kind: "notes" };
  }
  const reply = await model.invoke([
    new SystemMessage(
      "Classify the user's message. Reply with exactly one word: notes (about saving, listing or deleting notes) or chat (anything else)."
    ),
    new HumanMessage(state.message),
  ]);
  return { kind: String(reply.content).trim().toLowerCase() };
}

async function notesHelp(state) {
  if (DRY_RUN) {
    console.log("[DRY_RUN] notesHelp: skipping model call");
    return { response: "[stub] notes answer" };
  }
  const reply = await model.invoke([
    new SystemMessage("You help users manage notes. Answer in 2 sentences."),
    new HumanMessage(state.message),
  ]);
  return { response: String(reply.content) };
}

async function smallTalk(state) {
  if (DRY_RUN) {
    console.log("[DRY_RUN] smallTalk: skipping model call");
    return { response: "[stub] chat answer" };
  }
  const reply = await model.invoke([
    new SystemMessage("You are a friendly assistant. Answer in 2 sentences."),
    new HumanMessage(state.message),
  ]);
  return { response: String(reply.content) };
}

const app = new StateGraph(State)
  .addNode("classify", classify)
  .addNode("notesHelp", notesHelp)
  .addNode("smallTalk", smallTalk)
  .addEdge(START, "classify")
  .addConditionalEdges("classify", (state) =>
    state.kind.includes("notes") ? "notesHelp" : "smallTalk"
  )
  .addEdge("notesHelp", END)
  .addEdge("smallTalk", END)
  .compile();

const message = process.argv[2] ?? "Please save a note to buy milk";
const out = await app.invoke({ message });
console.log(out.kind, "->", out.response);
