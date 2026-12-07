import "dotenv/config";
import { HumanMessage } from "@langchain/core/messages";
import { buildAgent } from "./agent.js";

// Usage: node server/ai/step4.js "your message" [userId]
const message = process.argv[2] ?? "Please list my notes";
const userId = Number(process.argv[3] ?? 1);

const agent = buildAgent();
const result = await agent.invoke(
  { messages: [new HumanMessage(message)] },
  { configurable: { userId }, recursionLimit: 10 }
);

for (const m of result.messages) {
  const calls = m.tool_calls?.length ? JSON.stringify(m.tool_calls) : "";
  console.log(`[${m.type}]`, m.text, calls);
}
