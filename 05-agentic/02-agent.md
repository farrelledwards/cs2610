# Lecture: Assistant Agent

**Class:** CS 2610
**Date:** Dec. 7, 2026
**Modules:** 5.2, 5.3, 5.4

# Lab: A Notes Assistant Agent in the CS 2610 Starter App

## Does it work?

Yes, with four adaptations. I cloned `farrelledwards/cs2610-starter-app`, ran it against a real Postgres 16 database with both dev servers (Express on 3000, Vite on 5173), and drove it with a headless browser: register, open the chat page, ask the assistant to save a note, approve the action, see the result. The one thing I could not test is the real model, because I had no API key here. The model calls went to a local fake of the Anthropic API, so everything except Claude's own judgment ran for real.

**What students build:** a Notes Assistant at `/chat`. It can list, add, and delete the logged-in user's notes, and anything that changes data waits for the user's approval.

**The four adaptations the starter app needs:**

1. **Plain JavaScript, not TypeScript.** The starter is ESM JavaScript (`"type": "module"`), so the lab runs with plain `node` and no `tsx`. All new server code lives in `server/ai/`.
2. **`app.listen` becomes `createServer(app)`.** Socket.io must attach to the raw HTTP server. This is a small change in `server/server.js`.
3. **Auth reuse gives `socket.request.user`, not `socket.request.session.userId`.** Lesson 5.1 describes a session object. The starter's `loadUser` middleware sets `req.user = { id, username, email }`, so the check in the lab reads `socket.request.user`. `loadUser` never rejects anyone, so the lab adds a final middleware that does.
4. **Tools go through model functions, and the user id never comes from the model.** `CLAUDE.md` requires MVC, so tools call `server/models/notes.js` instead of writing SQL. The user id arrives through `config.configurable`, set by the server from the session cookie.

**One bug worth teaching:** my first version asked for approval once per tool call, as lesson 5.4 describes. When the model requested two writes in one turn, the first write ran twice, because the tool node restarts from the top after each resume. The lab asks once per turn instead (Step 6).

| Step | Minutes | Students build | Concept |
| --- | --- | --- | --- |
| 0 | 10 | Branch, installs, notes table and model | Setup |
| 1 | 10 | Counter graph, no AI | State, nodes, edges, loops |
| 2 | 10 | Classify-and-route workflow | LLM inside a node, `DRY_RUN` |
| 3 | 10 | Three note tools | `tool()`, Zod, `bindTools`, session-scoped data |
| 4 | 15 | Agent loop | Agent node, tool node, router |
| 5 | 20 | Socket.io, session auth, React chat page | Lesson 5.1 applied to the starter |
| 6 | 20 | Approval gate over the WebSocket | Checkpointer, `interrupt`, `Command` |

That is about 95 minutes. Steps 1 to 4 make a natural first session and Steps 5 and 6 a second.

## Where each lesson lands in the starter app

Most of what students need already exists in the starter app, which is why the lab is small. This table shows what is reused and what is new.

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

**Dev-mode detail that works without changes:** in development the page is served by Express on port 3000 and loads scripts from Vite on port 5173. The chat client calls `io()` with no URL, so it connects to the page's own origin, port 3000, and the session cookie is included. Express's dev redirect (any path containing a dot goes to Vite) does not touch `/socket.io/`, which has no dot.

## Step 0: Setup (10 min)

Students start from a working starter app (they have already run `./setup.sh`) and add one table, one model, and the new packages, so every later step has data to work with.

```bash
git checkout -b ai-assistant
npm install @langchain/langgraph @langchain/core @langchain/anthropic zod socket.io socket.io-client
```

In my test, npm installed `@langchain/langgraph` 1.7.7, `@langchain/core` 1.5.2, `@langchain/anthropic` 1.6.7, `zod` 4.6.7 and `socket.io` 4.8.4. The starter app does not list `zod` today, so it must be installed.

Add the API key to `.env` (already git-ignored) and, so the next cohort knows it exists, to `.env.example` with a placeholder:

```bash
ANTHROPIC_API_KEY=sk-ant-your-key-here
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

Create `server/models/notes.js`. Per `CLAUDE.md`, all SQL stays in models and every query is parameterized and scoped to a user:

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

Then run `npm run migrate`, start both dev servers, open `http://localhost:3000`, and register a user. That user gets id `1` on a fresh database, and the later scripts use it.

**Say this out loud:** every model call costs money. From Step 2 on, scripts that call a model can be tested for free first.

## Step 1: A graph with no AI (10 min)

Students run a tiny state machine that loops until a counter reaches 3, which shows that LangGraph is a state machine runner and not an AI library. It needs no database, API key, or server.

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

- The node returns `{ count: ... }`, not the whole state. LangGraph merges the update, much like an Express handler adding a field to `req`.
- The conditional edge is a plain function that returns the *name* of the next node, or `END`.
- Nothing here calls a model. Any function can be a node.

**Quick exercise:** change the stop condition to 5, then add a second node `double` that runs after `increment`. Students draw the graph on paper before coding it.

## Step 2: Put an LLM in one node (10 min)

Students replace the counter with a classify-and-route workflow. The graph's shape stays the same, but now a model fills in some of the boxes. The author still draws every arrow: our code reads the model's one-word answer and picks the route.

Create `server/ai/step2.js`:

```js
import "dotenv/config";
import { ChatAnthropic } from "@langchain/anthropic";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { z } from "zod";

const DRY_RUN = process.env.DRY_RUN === "true";
const model = new ChatAnthropic({ model: "claude-sonnet-5-5" });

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

1. `DRY_RUN=true node server/ai/step2.js` prints the two `[DRY_RUN]` lines and a stub answer at zero cost. On Windows PowerShell, use `$env:DRY_RUN="true"; node server/ai/step2.js`.
2. `node server/ai/step2.js "What is the capital of France?"` should route to `smallTalk`.

Run both from the project root so `dotenv` finds `.env`.

**Point out:**

- The model returns *text* and our code turns it into a route. The model is not driving yet.
- `includes("notes")` is deliberately forgiving, because models sometimes add punctuation or an extra word.

**Quick exercise:** change the dry-run stub in `classify` to return `"chat"` and confirm the other branch runs.

## Step 3: Tools backed by the notes model (10 min)

Students define three tools that call the model functions from Step 0, then see the model *request* a tool without running it. The key design rule is that **the user id comes from the session, never from the model**.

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
import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage } from "@langchain/core/messages";
import { tools } from "./tools.js";

const model = new ChatAnthropic({ model: "claude-sonnet-5-5" });
const modelWithTools = model.bindTools(tools);

// The model only REQUESTS a tool call. Nothing runs here.
const reply = await modelWithTools.invoke([
  new HumanMessage("Save a note: buy milk"),
]);
console.log(JSON.stringify(reply.tool_calls, null, 2));
```

Expected output: an array with one `add_note` request whose `args` hold the note text, plus a unique `id`. The note is not saved, because nothing ran the tool.

**Point out:**

- The model sees each tool's name, description, and schema. The description is the prompt engineering.
- `add_note` takes `text` only. If a tool took `userId` as an argument, a confused or manipulated model could read or delete someone else's notes. Taking it from `config` makes that impossible.
- The tool calls the model function and never SQL, matching the project's MVC rule.

**Quick exercise:** ask the model "What is the capital of France?" and confirm `tool_calls` is empty. Then ask "Delete note 7" and see which tool it picks.

## Step 4: Build the agent loop (15 min)

Students wire the three tools into a two-node graph with a router, so the model alone decides when to call a tool and when to stop. This is what `createReactAgent` builds for you, written by hand. It also ends with a problem that Step 6 solves.

Create `server/ai/agent.js`:

```js
import { ChatAnthropic } from "@langchain/anthropic";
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
  model = new ChatAnthropic({ model: "claude-sonnet-5-5" })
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

Run `node server/ai/step4.js "Save a note: buy milk"`. The trace has four messages, matching the graph:

```
[human] Save a note: buy milk
[ai]    (empty text)  [add_note request]
[tool]  Saved note #1: buy milk
[ai]    Saved your note: "buy milk".
```

**Point out:**

- `MessagesAnnotation` appends returned messages to the list instead of replacing it.
- The edge `tools -> agent` is unconditional. The only decision point is `shouldContinue`, and the *model's output* feeds it.
- The runner passes `{ configurable: { userId } }`. LangGraph hands that config to the tool node, which hands it to each tool. In Step 5 the server fills it in from the session cookie.
- `buildAgent(model)` accepts a model, so tests can pass a stub and run without an API key.
- `m.text` returns just the text of a message. With Claude, a message that requests a tool has an array for `content`, which prints badly.

**The moment to land:** run `node server/ai/step4.js "Delete note 1"`. The note disappears with no confirmation. The agent works, and it is also dangerous. Ask students what would go wrong if this were a payments app. Step 6 fixes it.

## Step 5: Connect the agent to the app (20 min)

Students put the agent behind a WebSocket that reuses the app's own login, then chat with it from a React page. This is lesson 5.1 applied to the starter app. Everything here is new code except the `wrap()` idea from the lesson.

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

The `__interrupt__` branch and the `approval_response` handler do nothing until Step 6. Leave them in.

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

**3. Client side: create `client/src/socket.js`.**

```js
import { io } from "socket.io-client";

// autoConnect is off because the server checks the session cookie when the
// connection is made. Chat.jsx connects only after the user is logged in.
export const socket = io({ autoConnect: false });
```

**4. Create `client/src/pages/Chat.jsx`.**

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

  useEffect(() => {
    if (!user) return;

    function addMessage(from, body) {
      setMessages((prev) => [...prev, { from, text: body }]);
    }
    function onAssistant(body) {
      addMessage("assistant", body);
      setWaiting(false);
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
    </div>
  );
}

export default Chat;
```

The approval card and its two handlers stay idle until Step 6.

**5. Add a route and a nav link.** In `client/src/App.jsx`, add `import Chat from "./pages/Chat";` with the other page imports and `<Route path="/chat" element={<Chat />} />` inside `<Routes>`. In `client/src/components/Navbar.jsx`, add `<Link to="/chat">Assistant</Link>` after the Home link.

**Try it.** Restart `npm run server-dev` (it picks up the new files), keep `npm run client-dev` running, log in at `http://localhost:3000`, click Assistant, and send "Save a note: buy milk" and then "List my notes".

**Point out:**

- `wrap(loadUser)` works because `socket.request` is the real HTTP request from the handshake, so `loadUser` reads `req.cookies.session_id` exactly as it does for a page request. No auth code was rewritten.
- `loadUser` only *loads* a user and never rejects, so the third middleware does the rejecting. Without it, anonymous visitors could connect.
- `autoConnect: false` matters. A socket created at page load would connect before login, be rejected, and not retry. Connecting inside the effect, once `useRequireUser` returns a user, avoids that.
- `thread_id` includes `socket.id`, so each connection is its own conversation, and two browser tabs do not share state.
- `userId` in `config` comes from the server-side session. The browser never sends it.

**Quick exercise:** open the Network tab, filter by WS, and watch the `user_message` and `assistant_message` frames. Then log out in another tab and try to open `/chat`.

## Step 6: Ask the human before changing data (20 min)

Students make three small edits to `server/ai/agent.js`, and the approval card in the chat page comes alive. Everything else, including `socket.js` and `Chat.jsx`, is already written. The pause travels over the WebSocket: the server emits `approval_request`, the browser shows a card, and the click comes back as `approval_response`.

**Edit 1: import the new pieces.** In the `@langchain/langgraph` import add `MemorySaver` and `interrupt`, and import `NEEDS_APPROVAL` from the tools file:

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

The agent now needs a `thread_id`, which `socket.js` already supplies. This also means the Step 4 runner needs one to keep working: add `thread_id: "cli"` next to `userId` in its `configurable` object.

**Try it.** Restart the server, open `/chat`, and send these in order:

1. "List my notes" runs immediately, because reading needs no approval.
2. "Save a note: buy milk" shows the approval card. Click Approve and the note is saved.
3. "Delete note 1" shows the card. Click Reject, then "List my notes" and confirm the note is still there.
4. "Save two notes: eggs and bread" shows **one** card listing both actions, if Claude requests both in one turn, which it usually does.

**Point out:**

- `interrupt()` suspends the graph and surfaces its payload as `__interrupt__` on the result. `socket.js` forwards that payload to the browser.
- Resuming uses `new Command({ resume: true })` on the same `thread_id`. The same `interrupt()` call then *returns* `true`, like an `await` that waited for a person.
- A rejected tool still produces a `ToolMessage`, so the model sees a result for every request and can respond sensibly.
- Only the tools in `NEEDS_APPROVAL` pause. Reads flow straight through, so the assistant stays usable.

**Demo the gotcha, because it is real.** Lesson 5.4 says code above an `interrupt` re-runs on resume. My first version of this step paused once *per tool call* inside the loop and ran each tool right after its approval. When the model requested two saves in one turn, the first note was saved twice, because the second pause restarted the node and replayed the first approved call. Have students try the per-call version, ask for two notes, and run `SELECT * FROM notes`. The fix, shown above, is one pause per turn with no side effects before it.

**Quick exercise:** make `list_notes` need approval too and notice how quickly the assistant becomes tiresome. Then discuss where the line belongs.

## Instructor notes

**What I tested.** I ran the lab against a copy of the starter app with PostgreSQL 16, using the package versions listed in Step 0. Because I had no API key, a small local server impersonated Anthropic's `/v1/messages` endpoint and returned scripted tool calls. `ChatAnthropic` sent real requests to it.

| Checked | Result |
| --- | --- |
| Steps 1 and 2 (`DRY_RUN`) | Run and print the expected output |
| Step 3, tool schemas sent to the API | Pass: three tools offered, `add_note` request parsed into `tool_calls` |
| Step 4 agent loop, including an unapproved delete | Pass: four-message trace, and the delete runs with no confirmation |
| Step 5 sockets: anonymous connection | Rejected with "Not logged in" |
| Step 5 sockets: logged-in connection | Pass: session cookie accepted through `wrap(loadUser)` |
| Step 6 approve, reject, and two writes in one turn | Pass: one card, each note saved once, rejected writes change nothing |
| Browser run (headless Chromium, Express plus Vite dev servers) | Register, open `/chat`, approval card appears, Approve saves the note, no console errors |
| `npx vite build client` | Builds cleanly |

**What I could not test.** Treat these as risks to check once before class:

- **Real Claude behavior.** Whether it calls `list_notes` before deleting, requests two writes in one turn, and answers the classifier with one word. The prompts are written for this, but run them yourself.
- **Production mode** (`NODE_ENV=production`), Windows, and the Postgres checkpointer extension.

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

**Demo version of the double-save bug.** For the live demo, swap this loop into `toolNode`. It pauses once per tool call and runs each tool right after its approval. Ask for two notes, then run `SELECT * FROM notes`:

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

In my test the first note appeared twice. The node restarts from the top on every resume, so the first call's tool ran again after the second approval.

**Discussion questions:**

1. The model chooses which tool to call and with what arguments. What is the model *not* allowed to choose, and where in the code is that enforced?
2. Authentication happens once, when the socket connects. If a user logs out in another tab, what happens to a connection that is already open? How would you fix it?
3. `MemorySaver` loses everything when the server restarts. What happens to a user who was waiting on an approval card?
4. Which tools should need approval in a real product? What does a good approval prompt show the user?
5. Claude Code could write most of this lab from a prompt. What would you still need to know to review what it wrote?

**Extensions:**

- Swap `MemorySaver` for a Postgres checkpointer that uses the app's existing database, so approvals survive restarts. Check LangChain's current docs for the package name.
- Use one thread per user instead of per connection, and handle a reconnect while an approval is pending.
- Stream the model's reply token by token with `agent.stream`.
- Ask Claude Code to implement Steps 5 and 6 from a one-paragraph prompt, then compare its result with this lab, using `CLAUDE.md` as the checklist.

**Version note.** LangChain and LangGraph release often. Pin the versions you test with in `package.json` before handing students the lab.
