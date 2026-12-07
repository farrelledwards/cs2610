import { makeModel } from "./model.js";
import { SystemMessage, ToolMessage } from "@langchain/core/messages";
import {
  StateGraph,
  MessagesAnnotation,
  MemorySaver,
  interrupt,
  START,
  END,
} from "@langchain/langgraph";
import { tools, toolsByName, NEEDS_APPROVAL } from "./tools.js";

const SYSTEM_PROMPT =
  "You are a notes assistant inside a web app. Use the tools to list, add and delete the user's notes. " +
  "Never guess a note id: call list_notes first. Keep answers short.";

export function buildAgent(
  model = makeModel()
) {
  const modelWithTools = model.bindTools(tools);

  // Agent node: ask the model what to do next
  async function agentNode(state) {
    const response = await modelWithTools.invoke([
      new SystemMessage(SYSTEM_PROMPT),
      ...state.messages,
    ]);
    return { messages: [response] };
  }

  // Tool node: run each requested tool, one ToolMessage per request
  async function toolNode(state, config) {
    const last = state.messages.at(-1);
    const calls = last.tool_calls ?? [];

    // ONE pause per turn, before anything runs. On resume this node re-runs
    // from the top, so nothing above interrupt() may have side effects.
    const risky = calls.filter((c) => NEEDS_APPROVAL.has(c.name));
    const approved =
      risky.length === 0 ||
      interrupt({ actions: risky.map((c) => ({ tool: c.name, args: c.args })) });

    const results = [];
    for (const call of calls) {
      let output;
      if (NEEDS_APPROVAL.has(call.name) && !approved) {
        output = "The user rejected this action.";
      } else if (toolsByName[call.name]) {
        output = await toolsByName[call.name].invoke(call.args, config);
      } else {
        output = `Unknown tool: ${call.name}`;
      }
      results.push(
        new ToolMessage({ content: String(output), tool_call_id: call.id })
      );
    }
    return { messages: results };
  }

  // Router: tool calls -> tools, otherwise we are done
  function shouldContinue(state) {
    const last = state.messages.at(-1);
    return last.tool_calls?.length ? "tools" : END;
  }

  return new StateGraph(MessagesAnnotation)
    .addNode("agent", agentNode)
    .addNode("tools", toolNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, ["tools", END])
    .addEdge("tools", "agent")
    .compile({ checkpointer: new MemorySaver() });
}
