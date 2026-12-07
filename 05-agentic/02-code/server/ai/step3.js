import "dotenv/config";
import { makeModel } from "./model.js";
import { HumanMessage } from "@langchain/core/messages";
import { tools } from "./tools.js";

const model = makeModel();
const modelWithTools = model.bindTools(tools);

// The model only REQUESTS a tool call. Nothing runs here.
const reply = await modelWithTools.invoke([
  new HumanMessage("Save a note: buy milk"),
]);
console.log(JSON.stringify(reply.tool_calls, null, 2));
