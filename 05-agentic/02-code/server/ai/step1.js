import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { z } from "zod";

// 1. State: the shared object that flows through the graph
const State = new StateSchema({
  count: z.number().default(0),
});

// 2. Node: reads state, returns a PARTIAL update
function increment(state) {
  console.log("[increment] count is", state.count);
  return { count: state.count + 1 };
}

// 2. Node: reads state, returns a PARTIAL update
function double(state) {
  console.log("[double] count is", state.count);
  return { count: state.count * 2 };
}

// 3. Edges: START -> increment, then loop or stop
const app = new StateGraph(State)
  .addNode("double", double)
  .addNode("increment", increment)
  .addEdge(START, "increment")
  .addConditionalEdges("increment", (state) =>
    state.count < 9 ? "double" : END
  )
  .addConditionalEdges("double", (state) =>
    state.count < 9 ? "increment" : END
  )
  .compile();

console.log(await app.invoke({ count: 0 }));
