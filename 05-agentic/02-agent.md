# Lecture: Assistant Agent

**Class:** CS 2610
**Date:** Dec. 7, 2026
**Modules:** 5.2, 5.3, 5.4


## Tools in this unit

- **Socket.io**: A library for two-way, real-time messaging between the browser and the server over a WebSocket. Unlike a normal request, the server can push messages to the client at any time.
- **LangChain**: A library with one common interface for talking to AI models (Claude, Gemini and others). It also handles messages and tool definitions, so switching providers means changing one line.
- **LangGraph**: A library for building an AI workflow as a graph. You write nodes (steps) and edges (what runs next), and it keeps shared state between them. It can loop, branch, and pause to wait for a person.
- **Zod**: A library for describing the shape of data in code and checking it at runtime. We use it to define the arguments each tool accepts and the state the graph carries.
- **Claude and Gemini (the models)**: The AI services that decide what to do next. They don't run anything themselves. They ask our code to call a tool, and our code decides whether to do it.
- **Checkpointer and `interrupt`**: LangGraph's save-and-pause feature. The graph stops before a risky action, stores its state, and resumes only after the user clicks Approve or Reject.

Students build a **Notes Assistant** at `/chat` that lists, adds, and deletes the user's notes, next to a live list of them. Anything that changes data waits for approval.

**Four changes the starter needs:**

1. **Plain JavaScript.** The starter is ESM JS, so no TypeScript or `tsx`. New server code goes in `server/ai/`.
2. **`createServer(app)` instead of `app.listen`.** Socket.io needs the raw HTTP server.
3. **`socket.request.user`, not `.session.userId`.** The starter's `loadUser` sets `req.user`, which differs from lesson 5.1. It never rejects, so the lab adds a middleware that does.
4. **Tools call model functions, and the user id comes from the session.** `CLAUDE.md` requires MVC, and the model must never choose whose notes it touches.

**A bug worth teaching:** pausing once per tool call (lesson 5.4) saved a note twice when the model asked for two writes. Step 6 pauses once per turn instead.

| Step | Minutes | Students build                           | Concept                                         |
|------|---------|------------------------------------------|-------------------------------------------------|
| 0    | 10      | Branch, installs, notes table and model  | Setup                                           |
| 1    | 10      | Counter graph, no AI                     | State, nodes, edges, loops                      |
| 2    | 10      | Classify-and-route workflow              | LLM inside a node, `DRY_RUN`                    |
| 3    | 10      | Three note tools                         | `tool()`, Zod, `bindTools`, session-scoped data |
| 4    | 15      | Agent loop                               | Agent node, tool node, router                   |
| 5    | 20      | Socket.io, session auth, React chat page | Lesson 5.1 applied to the starter               |
| 6    | 20      | Approval gate over the WebSocket         | Checkpointer, `interrupt`, `Command`            |

About 95 minutes: Steps 1 to 4 fit one session, Steps 5 and 6 another.

## Where each lesson lands in the starter app

What is reused and what is new:

| Lesson concept | Already in the starter app | What the lab adds |
| --- | --- | --- |
| Cookies ride along with the WebSocket handshake (5.1) | `cookie-parser` and the `session_id` httpOnly cookie | Nothing. Same origin, so cookies are sent automatically |
| Reuse Express middleware with `wrap()` (5.1) | `loadUser` in `server/middleware/auth.js` | `wrap(cookieParser())`, `wrap(loadUser)`, one rejecting middleware |
| Authenticated user on the connection | `req.user = { id, username, email }` | `socket.request.user`, copied to `socket.userId` |
| Express plus Socket.io on one server (5.1) | `app.listen` in `server/server.js` | `createServer(app)` and `attachSocket(httpServer)` |
| React socket client (5.1) | `AuthContext`, `useRequireUser`, React Router pages | `client/src/socket.js` and `pages/Chat.jsx` |
| Tools (5.3) | MVC rule in `CLAUDE.md`: models own all SQL | `server/models/notes.js`, migration `003_notes.sql`, `server/ai/tools.js` |
| State and checkpoints (5.4) | PostgreSQL pool in `server/db/connection.js` | `MemorySaver` (in memory) |
| Thread IDs are the user boundary (5.4) | Sessions identify users | `thread_id` built from the user id and socket id |

**Dev mode:** `io()` with no URL connects to Express on port 3000, where the page is served, so the session cookie is sent. Express's dev redirect (paths with a dot go to Vite) skips `/socket.io/`.

## Step 0: Setup (10 min)

Add one table, one model, and the packages.

```bash
git checkout -b ai-assistant
npm install @langchain/langgraph @langchain/core @langchain/anthropic @langchain/google-genai zod socket.io socket.io-client
```

Tested with `@langchain/langgraph` 1.7.7, `@langchain/core` 1.5.2, `@langchain/anthropic` 1.6.7, `zod` 4.6.7, `socket.io` 4.8.4. `zod` is not in the starter yet. @langchain/google-genai 2.3.8 (Gemini) was only checked to load, accept the tools, and switch with the env vars; no Gemini call was made. Free Gemini tiers can use your prompts for training, so use test notes only.

Add the key to `.env` and a placeholder to `.env.example`:

```bash
# Use one of these (you only need the provider you picked)
ANTHROPIC_API_KEY=sk-ant-your-key-here
GOOGLE_API_KEY=your-gemini-key-here
```

Create `server/ai/model.js`. It is the only file that names a provider. Set `GOOGLE_API_KEY` (free key from Google AI Studio) and it uses Gemini; otherwise Claude. Force one with `MODEL_PROVIDER=gemini` or `anthropic`. Free-tier model names change, so override with `GEMINI_MODEL` if the default is rejected.

```js
import { ChatAnthropic } from "@langchain/anthropic";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";

// Pick the model from MODEL_PROVIDER, or from whichever API key is set
export function makeModel() {
  const provider =
    process.env.MODEL_PROVIDER ||
    (process.env.GOOGLE_API_KEY ? "gemini" : "anthropic");

  if (provider === "gemini") {
    return new ChatGoogleGenerativeAI({
      model: process.env.GEMINI_MODEL || "gemini-3.5-flash",
    });
  }
  return new ChatAnthropic({ model: "claude-sonnet-5-5" });
}
```

Create `server/migrations/003_notes.sql`:

```sql
CREATE TABLE IF NOT EXISTS notes (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);
```

Create `server/models/notes.js`. All SQL stays in models (`CLAUDE.md`):

```js
import pool from "../db/connection.js";

export async function listNotes(userId) {
  const result = await pool.query(
    "SELECT id, text, created_at FROM notes WHERE user_id = $1 ORDER BY id",
    [userId]
  );
  return result.rows;
}

export async function addNote(userId, text) {
  const result = await pool.query(
    "INSERT INTO notes (user_id, text) VALUES ($1, $2) RETURNING id, text, created_at",
    [userId, text]
  );
  return result.rows[0];
}

export async function deleteNote(userId, noteId) {
  const result = await pool.query(
    "DELETE FROM notes WHERE id = $1 AND user_id = $2 RETURNING id",
    [noteId, userId]
  );
  return result.rows[0] || null;
}
```

Run `npm run migrate`, start both dev servers, and register a user (id `1` on a fresh database).

**Say this out loud:** every model call costs money. From Step 2, `DRY_RUN` tests the wiring for free.

## Step 1: A graph with no AI (10 min)

A tiny state machine that loops until a counter reaches 3. No database, key, or server needed.

Create `server/ai/step1.js` and run it with `node server/ai/step1.js`:

```js
import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { z } from "zod";

// 1. State: the shared object that flows through the graph
const State = new StateSchema({
  count: z.number().default(0),
});

// 2. Node: reads state, returns a PARTIAL update
function increment(state) {
  console.log("count is", state.count);
  return { count: state.count + 1 };
}

// 3. Edges: START -> increment, then loop or stop
const app = new StateGraph(State)
  .addNode("increment", increment)
  .addEdge(START, "increment")
  .addConditionalEdges("increment", (state) =>
    state.count < 3 ? "increment" : END
  )
  .compile();

console.log(await app.invoke({ count: 0 }));
```

Expected output: `count is 0`, `count is 1`, `count is 2`, then `{ count: 3 }`.

**Point out:**

- The node returns an update (`{ count: ... }`), and LangGraph merges it into state.
- A conditional edge is a function that returns the next node's *name*, or `END`.
- Nothing here calls a model.

**Exercise:** stop at 5, then add a second node `double` after `increment`. Draw the graph on paper first.

## Step 2: Put an LLM in one node (10 min)

Same graph shape, now with an LLM in some boxes. Our code reads the model's one-word answer and picks the route.

Create `server/ai/step2.js`:

```js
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
```

**Run it twice:**

1. `DRY_RUN=true node server/ai/step2.js` prints two `[DRY_RUN]` lines and a stub answer, for free. On PowerShell: `$env:DRY_RUN="true"; node server/ai/step2.js`.
2. `node server/ai/step2.js "What is the capital of France?"` should route to `smallTalk`.

Run both from the project root so `dotenv` finds `.env`.

**Point out:**

- The model returns text, and our code turns it into a route. The model is not driving yet.
- `includes("notes")` is forgiving on purpose, since models add stray punctuation.

**Exercise:** make the dry-run `classify` return `"chat"` and confirm the other branch runs.

## Step 3: Tools backed by the notes model (10 min)

Three tools that call the notes model. The model only *requests* a call. **The user id comes from the session, never from the model.**

Create `server/ai/tools.js`:

```js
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
```

Create `server/ai/step3.js` and run it with `node server/ai/step3.js`:

```js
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
```

Expected: one `add_note` request with the note text in `args`. Nothing is saved.

**Point out:**

- The tool description is the prompt: the model picks tools by reading it.
- If a tool took `userId` as an argument, a confused or manipulated model could touch someone else's notes. Reading it from `config` rules that out.

**Exercise:** ask "What is the capital of France?" and confirm `tool_calls` is empty.

## Step 4: Build the agent loop (15 min)

A two-node graph plus a router: the model decides when to call a tool and when to stop. This is what LangChain's prebuilt agent does (`createReactAgent`, now `createAgent`), written by hand.

Create `server/ai/agent.js`:

```js
import { makeModel } from "./model.js";
import { SystemMessage, ToolMessage } from "@langchain/core/messages";
import {
  StateGraph,
  MessagesAnnotation,
  START,
  END,
} from "@langchain/langgraph";
import { tools, toolsByName } from "./tools.js";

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

    const results = [];
    for (const call of calls) {
      let output;
      if (toolsByName[call.name]) {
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
    .compile();
}
```

Create `server/ai/step4.js`, a small runner:

```js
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
```

Run `node server/ai/step4.js "Save a note: buy milk"`. Expected trace:

```
[human] Save a note: buy milk
[ai]    (empty text)  [add_note request]
[tool]  Saved note #1: buy milk
[ai]    Saved your note: "buy milk".
```

**Point out:**

- `MessagesAnnotation` appends returned messages instead of replacing them.
- `tools -> agent` is unconditional. The only decision is `shouldContinue`, driven by the model's output.
- `config` carries `userId` from the runner to each tool. In Step 5 the server sets it from the session.
- `buildAgent(model)` accepts a model, so tests can pass a stub. `m.text` gives a message's text (with Claude, `content` can be an array).

**The moment to land:** `node server/ai/step4.js "Delete note 1"` deletes with no confirmation. Step 6 fixes that.

## Step 5: Connect the agent to the app (20 min)

Put the agent behind a WebSocket that reuses the app's login, and chat with it from React.

**1. Server side: create `server/ai/socket.js`.**

```js
import { Server } from "socket.io";
import cookieParser from "cookie-parser";
import { Command } from "@langchain/langgraph";
import { HumanMessage } from "@langchain/core/messages";
import { loadUser } from "../middleware/auth.js";
import { buildAgent } from "./agent.js";

// Adapter: run an Express middleware on the WebSocket handshake request
const wrap = (middleware) => (socket, next) =>
  middleware(socket.request, {}, next);

export function attachSocket(httpServer, agent = buildAgent()) {
  const io = new Server(httpServer);

  // Reuse the SAME middleware Express uses, so sessions work identically
  io.use(wrap(cookieParser()));
  io.use(wrap(loadUser)); // sets socket.request.user, just like req.user
  io.use((socket, next) => {
    const user = socket.request.user;
    if (!user) return next(new Error("Not logged in"));
    socket.userId = user.id;
    next();
  });

  io.on("connection", (socket) => {
    // One conversation per connection. userId rides along for the tools.
    const config = {
      configurable: {
        thread_id: `chat-${socket.userId}-${socket.id}`,
        userId: socket.userId,
      },
      recursionLimit: 12,
    };

    // Run (or resume) the agent, then tell the browser what happened
    async function run(input) {
      try {
        const result = await agent.invoke(input, config);
        if (result.__interrupt__?.length) {
          socket.emit("approval_request", result.__interrupt__[0].value);
        } else {
          socket.emit("assistant_message", result.messages.at(-1).text);
        }
      } catch (err) {
        console.error("Agent error:", err);
        socket.emit("assistant_message", "Sorry, something went wrong.");
      }
    }

    socket.on("user_message", (text) =>
      run({ messages: [new HumanMessage(String(text))] })
    );
    socket.on("approval_response", (approved) =>
      run(new Command({ resume: approved === true }))
    );
  });

  return io;
}
```

The `__interrupt__` branch and `approval_response` handler stay idle until Step 6.

**2. Edit `server/server.js`.** Add two imports near the top:

```js
import { createServer } from "http";
import { attachSocket } from "./ai/socket.js";
```

Then replace the `app.listen(...)` block at the bottom:

```js
// Socket.io needs the raw HTTP server that Express runs on
const httpServer = createServer(app);
attachSocket(httpServer);

httpServer.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
```

**3. Notes API.** The page needs a way to read the notes. Create `server/controllers/notes.js`:

```js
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
```

In `server/server.js`, add the import next to the auth one and mount it under `/api`:

```js
import notesController from "./controllers/notes.js";

app.use("/api/notes", notesController);
```

**4. Client side: create `client/src/socket.js`.**

```js
import { io } from "socket.io-client";

// autoConnect is off because the server checks the session cookie when the
// connection is made. Chat.jsx connects only after the user is logged in.
export const socket = io({ autoConnect: false });
```

**5. Create `client/src/pages/Chat.jsx`.**

```jsx
import { useEffect, useState } from "react";
import { useRequireUser } from "../hooks/useRequireUser";
import { socket } from "../socket";

function Chat() {
  const user = useRequireUser();
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [approval, setApproval] = useState(null); // { actions: [...] } or null
  const [notes, setNotes] = useState([]);

  async function loadNotes() {
    const res = await fetch("/api/notes");
    if (res.ok) setNotes(await res.json());
  }

  useEffect(() => {
    if (!user) return;
    loadNotes();

    function addMessage(from, body) {
      setMessages((prev) => [...prev, { from, text: body }]);
    }
    function onAssistant(body) {
      addMessage("assistant", body);
      setWaiting(false);
      loadNotes(); // the assistant may have changed the notes
    }
    function onApproval(request) {
      setApproval(request);
    }
    function onConnectError(err) {
      addMessage("system", `Connection error: ${err.message}`);
    }

    socket.on("assistant_message", onAssistant);
    socket.on("approval_request", onApproval);
    socket.on("connect_error", onConnectError);
    socket.connect();

    return () => {
      socket.off("assistant_message", onAssistant);
      socket.off("approval_request", onApproval);
      socket.off("connect_error", onConnectError);
      socket.disconnect();
    };
  }, [user]);

  if (!user) {
    return null;
  }

  function handleSend(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setMessages((prev) => [...prev, { from: "you", text }]);
    socket.emit("user_message", text);
    setText("");
    setWaiting(true);
  }

  function handleDecision(approved) {
    socket.emit("approval_response", approved);
    setApproval(null);
  }

  return (
    <div>
      <h2>Notes Assistant</h2>

      <div style={{ margin: "1rem 0" }}>
        {messages.map((m, i) => (
          <p key={i}>
            <strong>{m.from}:</strong> {m.text}
          </p>
        ))}
        {waiting && !approval && <p>Thinking...</p>}
      </div>

      {approval && (
        <div style={{ border: "2px solid #c60", padding: "1rem", margin: "1rem 0" }}>
          <p><strong>The assistant wants to:</strong></p>
          <ul>
            {approval.actions.map((a, i) => (
              <li key={i}>
                {a.tool}({JSON.stringify(a.args)})
              </li>
            ))}
          </ul>
          <button onClick={() => handleDecision(true)}>Approve</button>{" "}
          <button onClick={() => handleDecision(false)}>Reject</button>
        </div>
      )}

      <form onSubmit={handleSend}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Try: save a note to buy milk"
          disabled={waiting}
        />{" "}
        <button type="submit" disabled={waiting}>Send</button>
      </form>

      <h3>Your notes</h3>
      {notes.length === 0 ? (
        <p>No notes yet.</p>
      ) : (
        <ul>
          {notes.map((n) => (
            <li key={n.id}>
              #{n.id} {n.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default Chat;
```

**6. Route and nav link.**

```jsx
// client/src/App.jsx: add the import, and the route inside <Routes>
import Chat from "./pages/Chat";
<Route path="/chat" element={<Chat />} />

// client/src/components/Navbar.jsx: add after the Home link
<Link to="/chat">Assistant</Link>
```

**Try it.** Log in at `http://localhost:3000`, click Assistant, and send "Save a note: buy milk", then "List my notes". The "Your notes" list under the form should match what the assistant says.

**Point out:**

- `wrap(loadUser)` works because `socket.request` is the real handshake request, so `loadUser` reads the cookie as usual.
- `loadUser` never rejects, so the third middleware does.
- `autoConnect: false` matters: a socket created at page load connects before login, is rejected, and does not retry.
- `thread_id` includes `socket.id`, so each connection is its own conversation.
- `userId` comes from the server-side session, never from the browser.

**Exercise:** watch the `user_message` and `assistant_message` frames in the Network tab (filter by WS). Then log out in another tab and open `/chat`.

## Step 6: Ask the human before changing data (20 min)

Three edits to `server/ai/agent.js`. `socket.js` and `Chat.jsx` already handle the pause: the server emits `approval_request`, the browser shows a card, and the click returns as `approval_response`.

**Edit 1: imports.**

```js
import {
  StateGraph,
  MessagesAnnotation,
  MemorySaver,
  interrupt,
  START,
  END,
} from "@langchain/langgraph";
import { tools, toolsByName, NEEDS_APPROVAL } from "./tools.js";
```

**Edit 2: replace `toolNode` with a version that pauses once per turn.**

```js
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
```

**Edit 3: compile with a checkpointer.** Change the last line of `buildAgent`:

```js
    .compile({ checkpointer: new MemorySaver() });
```

The agent now needs a `thread_id`, which `socket.js` supplies. In the Step 4 runner, add `thread_id: "cli"` next to `userId`.

**Try it.** Restart the server, open `/chat`, and send, in order:

1. "List my notes" runs immediately, because reads need no approval.
2. "Save a note: buy milk" shows the approval card. Approve it.
3. "Delete note 1", then Reject. "List my notes" still shows it.
4. "Save two notes: eggs and bread" shows one card listing both actions, if Claude requests both in one turn.

**Point out:**

- `interrupt()` suspends the graph and surfaces its payload as `__interrupt__`. Resuming with `new Command({ resume: true })` on the same `thread_id` makes that call *return* `true`.
- A rejected tool still gets a `ToolMessage`, so the model sees a result for every request.
- Only tools in `NEEDS_APPROVAL` pause, so reads stay fast.

**The gotcha, live.** A node re-runs from the top on resume. Swap in the per-call demo version (Instructor notes), ask for two notes, and run `SELECT * FROM notes`: the first note is saved twice.

**Exercise:** require approval for `list_notes` too, and discuss where the line belongs.

## Instructor notes

**What I tested.** A copy of the starter app on PostgreSQL 16, with a local fake of Anthropic's `/v1/messages` endpoint returning scripted tool calls (no API key was available).

| Checked | Result |
| --- | --- |
| Steps 1 and 2 (`DRY_RUN`) | Pass |
| Steps 3 and 4: tool schemas, agent loop | Pass; the unapproved delete runs |
| Step 5: sockets | Anonymous rejected, logged-in accepted |
| Step 6: approve, reject, two writes in one turn | Pass; each note saved once |
| Headless browser run, `vite build` | Pass, no console errors |

**Not tested:** real Claude behavior (does it call `list_notes` before deleting, batch two writes, classify in one word), production mode, Windows.

**Common problems:**

| Symptom | Likely cause |
| --- | --- |
| `Cannot find package 'zod'` | The starter app does not include `zod`; run the Step 0 install |
| `relation "notes" does not exist` | Forgot `npm run migrate` after adding `003_notes.sql` |
| Chat shows "Connection error: Not logged in" | Logged out, or the page was opened on port 5173 instead of 3000 |
| `Failed to put checkpoint ... thread_id` | The agent has a checkpointer but the caller passed no `thread_id`. This happens in the Step 4 runner after Step 6 |
| Step 4 runner stops after a write request | After Step 6, writes pause for approval. A command-line runner has no one to ask |
| Approval card never appears | `NEEDS_APPROVAL` does not include the tool, or the server was not restarted |
| Same note saved twice | Side effect placed above an `interrupt` (see the demo below) |

**Demo version of the double-save bug.** Swap this loop into `toolNode`, ask for two notes, then run `SELECT * FROM notes`. The first note appears twice:

```js
    for (const call of calls) {
      if (NEEDS_APPROVAL.has(call.name)) {
        const approved = interrupt({ actions: [{ tool: call.name, args: call.args }] });
        if (!approved) {
          results.push(new ToolMessage({ content: "The user rejected this action.", tool_call_id: call.id }));
          continue;
        }
      }
      const output = await toolsByName[call.name].invoke(call.args, config);
      results.push(new ToolMessage({ content: String(output), tool_call_id: call.id }));
    }
```

**Discussion questions:**

1. What is the model *not* allowed to choose, and where is that enforced?
2. Auth happens once, at connect. What happens to an open socket after the user logs out elsewhere?
3. `MemorySaver` loses state on restart. What happens to a user waiting on an approval card?
4. Which tools should need approval in a real product, and what should the approval prompt show?

**Extensions:**

- A Postgres checkpointer on the app's database, so approvals survive restarts (check LangChain's docs for the package).
- One thread per user, handling a reconnect with an approval pending.
- Stream replies with `agent.stream`.
- Ask Claude Code to build Steps 5 and 6 from a paragraph, then compare using `CLAUDE.md` as the checklist.

**Pin the versions** you tested in `package.json` before handing out the lab.
