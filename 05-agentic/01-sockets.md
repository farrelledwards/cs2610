# Lecture: WebSockets

**Class:** CS 2610
**Date:** Dec. 2, 2026
**Modules:** 5.1


**Goal:** Students build a simple messages page with REST, see its limitation (the page never updates unless you reload), and then upgrade it to WebSockets so a message sent by a plain `curl` call to the API appears instantly in an open browser.

**Builds on:** React, Express, and Postgres from earlier lessons (this lesson deliberately skips the database).

**Starting point:** a fresh copy of the `cs2610-starter-app` template. All code changes are shown below, in the order you'll make them live.

**Shape of the lesson:** Part 1 builds a working REST version. At the **midpoint** you show its limitation. Part 2 upgrades the same app to WebSockets, and most of the Part 1 code stays untouched.

## Before class

Get the template running as usual (`./setup.sh`, or a `.env` with a `DATABASE_URL`). The server imports the DB pool at startup, so the `.env` is needed even though the Messages page never touches the database.

```bash
npm run server-dev   # terminal 1, Express on :3000
npm run client-dev   # terminal 2, Vite on :5173
```

Open **http://localhost:3000** (not 5173). Have ready: two browser windows side by side, a terminal visible next to them, and DevTools open on the Network tab.

## Timeline

| Time | Segment |
|---|---|
| 0–3 | The problem |
| 3–13 | **Part 1:** Build it with REST (mostly familiar, move quickly) |
| 13–18 | **Midpoint:** Demo the limitation |
| 18–23 | How WebSockets work |
| 23–34 | **Part 2:** Server upgrade |
| 34–42 | **Part 2:** Client upgrade |
| 42–47 | Live demo |
| 47–50 | Wrap-up (take the rest of the discussion questions as homework) |

## 0–3: The problem

Ask: *"When I send a message in a chat app, how does your screen update without you refreshing?"*

Tell them we'll first build it the way we already know how, and see where it breaks.

---

# Part 1: Build it with REST

Everything here uses patterns from earlier lessons (a model, a controller, a React hook with `fetch`). Move quickly. Paste anything students already know cold.

## 3–13: Server and client with REST

### Step 1: The model (in-memory message list)

**New file: `server/models/messages.js`**

Same shape as `users.js`, just memory instead of SQL. Mention now: restart the server and the list resets.

```js
// In-memory message store. No database for this lesson: the list lives in
// this module, so it resets whenever the server restarts.
const messages = [
  { id: 1, author: "System", text: "Welcome to the chat!", createdAt: new Date().toISOString() },
  { id: 2, author: "System", text: "Try POSTing a new message with curl.", createdAt: new Date().toISOString() },
];

let nextId = messages.length + 1;

export function listMessages() {
  return messages;
}

export function addMessage(author, text) {
  const message = {
    id: nextId++,
    author,
    text,
    createdAt: new Date().toISOString(),
  };
  messages.push(message);
  return message;
}
```

### Step 2: The controller

**New file: `server/controllers/messages.js`**

```js
import express from "express";
import { listMessages, addMessage } from "../models/messages.js";

const router = express.Router();

// GET /api/messages
// Returns the current message list.
router.get("/", (req, res) => {
  res.json({ messages: listMessages() });
});

// POST /api/messages
// Adds a message to the list.
router.post("/", (req, res) => {
  const { author, text } = req.body;

  if (!text) {
    return res.status(400).json({ error: "Text is required." });
  }

  const message = addMessage(author || "Anonymous", text);

  res.status(201).json({ message });
});

export default router;
```

### Step 3: Mount it in `server/server.js`

```diff
--- a/server/server.js
+++ b/server/server.js
@@ -8,6 +8,7 @@
 import { loadUser } from "./middleware/auth.js";
 
 import authController from "./controllers/auth.js";
+import messagesController from "./controllers/messages.js";
 
 const __filename = fileURLToPath(import.meta.url);
 const __dirname = path.dirname(__filename);
@@ -29,6 +30,7 @@
 
 // API Routes
 app.use("/api/auth", authController);
+app.use("/api/messages", messagesController);
 
 // Serve the React app
 if (process.env.NODE_ENV === "production") {
```

### Step 4: The hook

**New file: `client/src/hooks/useMessages.js`**

A `fetch` inside `useEffect`, run once on mount. Loading state handled explicitly, as in the course's React guidelines.

```js
import { useState, useEffect } from "react";

// Loads the message list from the REST API once, when the page mounts.
// Returns { messages, loading }.
export function useMessages() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/messages")
      .then((res) => res.json())
      .then((data) => setMessages(data.messages))
      .finally(() => setLoading(false));
  }, []);

  return { messages, loading };
}
```

### Step 5: The page

**New file: `client/src/pages/Messages.jsx`**

```jsx
import { useMessages } from "../hooks/useMessages";

function Messages() {
  const { messages, loading } = useMessages();

  if (loading) {
    return <p>Loading...</p>;
  }

  return (
    <div>
      <h2>Messages</h2>

      <ul className="message-list">
        {messages.map((m) => (
          <li key={m.id} className="message-item">
            <strong>{m.author}</strong>
            <span className="message-time">
              {new Date(m.createdAt).toLocaleTimeString()}
            </span>
            <div>{m.text}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default Messages;
```

### Step 6: Route and nav link

**`client/src/App.jsx`**

```diff
--- a/client/src/App.jsx
+++ b/client/src/App.jsx
@@ -4,6 +4,7 @@
 import Home from "./pages/Home";
 import Login from "./pages/Login";
 import Register from "./pages/Register";
+import Messages from "./pages/Messages";
 
 function App() {
   const { loading } = useAuth();
@@ -20,6 +21,7 @@
           <Route path="/" element={<Home />} />
           <Route path="/login" element={<Login />} />
           <Route path="/register" element={<Register />} />
+          <Route path="/messages" element={<Messages />} />
         </Routes>
       </main>
     </>
```

**`client/src/components/Navbar.jsx`**

```diff
--- a/client/src/components/Navbar.jsx
+++ b/client/src/components/Navbar.jsx
@@ -24,6 +24,7 @@
       {!isAuthPage && (
         <div className="navbar-links">
           <Link to="/">Home</Link>
+          <Link to="/messages">Messages</Link>
           {user ? (
             <>
               <span className="navbar-user">Hi, {user.username}</span>
```

### Step 7: Styles (paste this)

**Append to the end of `client/src/index.css`:**

```css
/* WebSocket messages */
.status {
  font-size: 0.9rem;
  font-weight: 600;
}

.status-live {
  color: #2e8b57;
}

.status-down {
  color: #d9534f;
}

.message-list {
  list-style: none;
  padding: 0;
}

.message-item {
  padding: 0.75rem;
  margin-bottom: 0.5rem;
  border: 1px solid #ddd;
  border-radius: 4px;
}

.message-time {
  margin-left: 0.5rem;
  color: #888;
  font-size: 0.8rem;
}
```

## 13–18: Midpoint: the limitation

You now have a working REST app. Open **http://localhost:3000/messages** in two browser windows.

**1. Send a message from the command line:**

```bash
curl -X POST http://localhost:3000/api/messages \
  -H 'Content-Type: application/json' \
  -d '{"author":"Prof","text":"Hello class!"}'
```

**2. Look at both windows.** Nothing changed. Reload one window and the message appears.

**3. Show validation while you're here:**

```bash
curl -X POST http://localhost:3000/api/messages \
  -H 'Content-Type: application/json' -d '{}'
```

Returns a 400.

Pause here and ask: *why didn't the page update?* Get them to say it: the client asked once, on load, and HTTP gives the server no way to speak first. Every HTTP interaction starts with the client asking.

Name the old workaround: **polling** (`setInterval` + `fetch` every few seconds). It works, but it wastes requests and adds delay. Today we'll do better.

---

# Part 2: Upgrade it to WebSockets

## 18–23: How WebSockets work

- The client opens a normal HTTP request with `Upgrade: websocket`.
- The server answers `101 Switching Protocols`.
- The same TCP connection stays open, and **either side can send at any time**.
- URL scheme is `ws://` (or `wss://` over HTTPS).
- Messages are just strings. We'll use JSON with a `type` field so the client knows what it received.

When to use what: polling for infrequent updates, Server-Sent Events for one-way server push, WebSockets when you want two-way, low-latency traffic (chat, games, collaborative editing).

## 23–34: Server upgrade

Three changes: a new WebSocket module, a one-line change in the controller, and wiring in `server.js`. The model is untouched.

### Step 8: Install the library

```bash
npm install ws
```

This adds `"ws"` to `dependencies` in `package.json`.

### Step 9: The WebSocket module

**New file: `server/websocket.js`**

```js
import { WebSocketServer, WebSocket } from "ws";
import { listMessages } from "./models/messages.js";

// noServer: true means the WebSocketServer doesn't open its own port.
// We hand it HTTP "upgrade" requests from the Express server instead.
const wss = new WebSocketServer({ noServer: true });

export function attachWebSocket(httpServer) {
  httpServer.on("upgrade", (req, socket, head) => {
    const { pathname } = new URL(req.url, "http://localhost");

    // Only handle /ws. Vite's hot-reload socket uses a different server,
    // so we leave any other path alone.
    if (pathname !== "/ws") {
      return socket.destroy();
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });
}

wss.on("connection", (ws) => {
  console.log(`WebSocket client connected (${wss.clients.size} total)`);

  // Catch the new client up on everything said so far.
  ws.send(JSON.stringify({ type: "history", messages: listMessages() }));

  ws.on("close", () => {
    console.log(`WebSocket client disconnected (${wss.clients.size} total)`);
  });
});

// Push one event to every connected client.
export function broadcast(event) {
  const data = JSON.stringify(event);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(data);
    }
  }
}
```

Points to make as you type:

- `noServer: true` means the `ws` library doesn't open its own port. We feed it upgrade requests from Express's HTTP server.
- The `upgrade` handler only accepts the path `/ws` and destroys other sockets. Vite's hot-reload socket also uses the upgrade mechanism, and we don't want to hijack it.
- On `connection`, we immediately send a `history` event so a newly opened page catches up.
- `broadcast(event)` loops over `wss.clients` and sends to every one that's `OPEN`.

### Step 10: Broadcast from the controller

**`server/controllers/messages.js`**

The POST now also pushes the new message to every connected client. Key idea: **the REST API and the WebSocket are two doors into the same server state.**

```diff
--- a/server/controllers/messages.js
+++ b/server/controllers/messages.js
@@ -1,5 +1,6 @@
 import express from "express";
 import { listMessages, addMessage } from "../models/messages.js";
+import { broadcast } from "../websocket.js";
 
 const router = express.Router();
 
@@ -10,7 +11,7 @@
 });
 
 // POST /api/messages
-// Adds a message to the list.
+// Adds a message, then pushes it to every connected WebSocket client.
 router.post("/", (req, res) => {
   const { author, text } = req.body;
 
@@ -19,6 +20,7 @@
   }
 
   const message = addMessage(author || "Anonymous", text);
+  broadcast({ type: "message", message });
 
   res.status(201).json({ message });
 });
```

### Step 11: Attach the socket server in `server/server.js`

```diff
--- a/server/server.js
+++ b/server/server.js
@@ -9,6 +9,7 @@
 
 import authController from "./controllers/auth.js";
 import messagesController from "./controllers/messages.js";
+import { attachWebSocket } from "./websocket.js";
 
 const __filename = fileURLToPath(import.meta.url);
 const __dirname = path.dirname(__filename);
@@ -68,6 +69,9 @@
   });
 }
 
-app.listen(PORT, () => {
+const server = app.listen(PORT, () => {
   console.log(`Server running on http://localhost:${PORT}`);
 });
+
+// Let the same HTTP server also accept WebSocket connections at /ws.
+attachWebSocket(server);
```

Ask: *why do we need the return value of `app.listen`?* Because `app.get/post` handle requests, but upgrades are a separate event on the underlying HTTP server.

## 34–42: Client upgrade

Only two files change, and the route, nav link, and CSS from Part 1 stay as they are.

### Step 12: Swap `fetch` for a WebSocket in the hook

**`client/src/hooks/useMessages.js`**

Replace the whole file. The diff shows what's different, but it's easier to retype than to patch.

```diff
--- a/client/src/hooks/useMessages.js
+++ b/client/src/hooks/useMessages.js
@@ -1,17 +1,51 @@
 import { useState, useEffect } from "react";
 
-// Loads the message list from the REST API once, when the page mounts.
-// Returns { messages, loading }.
+// Keeps a live list of messages by listening to the server's WebSocket.
+// Returns { messages, connected }.
 export function useMessages() {
   const [messages, setMessages] = useState([]);
-  const [loading, setLoading] = useState(true);
+  const [connected, setConnected] = useState(false);
 
   useEffect(() => {
-    fetch("/api/messages")
-      .then((res) => res.json())
-      .then((data) => setMessages(data.messages))
-      .finally(() => setLoading(false));
+    let socket;
+    let retryTimer;
+    let stopped = false;
+
+    function connect() {
+      // Same host as the page (Express on :3000), but ws:// instead of http://
+      const protocol = location.protocol === "https:" ? "wss" : "ws";
+      socket = new WebSocket(`${protocol}://${location.host}/ws`);
+
+      socket.onopen = () => setConnected(true);
+
+      socket.onmessage = (event) => {
+        const data = JSON.parse(event.data);
+
+        if (data.type === "history") {
+          setMessages(data.messages);
+        } else if (data.type === "message") {
+          setMessages((prev) => [...prev, data.message]);
+        }
+      };
+
+      socket.onclose = () => {
+        setConnected(false);
+        // If the server went away (or restarted), try again in a second.
+        if (!stopped) {
+          retryTimer = setTimeout(connect, 1000);
+        }
+      };
+    }
+
+    connect();
+
+    // Cleanup runs when the component unmounts.
+    return () => {
+      stopped = true;
+      clearTimeout(retryTimer);
+      socket.close();
+    };
   }, []);
 
-  return { messages, loading };
+  return { messages, connected };
 }
```

The finished file:

```js
import { useState, useEffect } from "react";

// Keeps a live list of messages by listening to the server's WebSocket.
// Returns { messages, connected }.
export function useMessages() {
  const [messages, setMessages] = useState([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let socket;
    let retryTimer;
    let stopped = false;

    function connect() {
      // Same host as the page (Express on :3000), but ws:// instead of http://
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      socket = new WebSocket(`${protocol}://${location.host}/ws`);

      socket.onopen = () => setConnected(true);

      socket.onmessage = (event) => {
        const data = JSON.parse(event.data);

        if (data.type === "history") {
          setMessages(data.messages);
        } else if (data.type === "message") {
          setMessages((prev) => [...prev, data.message]);
        }
      };

      socket.onclose = () => {
        setConnected(false);
        // If the server went away (or restarted), try again in a second.
        if (!stopped) {
          retryTimer = setTimeout(connect, 1000);
        }
      };
    }

    connect();

    // Cleanup runs when the component unmounts.
    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      socket.close();
    };
  }, []);

  return { messages, connected };
}
```

Points to make:

- `new WebSocket(...)` is built from `location.host`, so in dev it goes to Express on :3000. No Vite proxy needed.
- Three handlers: `onopen`, `onmessage`, `onclose`.
- `onmessage` switches on `data.type`: `history` replaces the list (the same job our `fetch` did), `message` appends.
- `setMessages(prev => [...prev, data.message])` is a **functional update**. It matters because the handler is created once and would otherwise close over a stale `messages`.
- The `useEffect` cleanup closes the socket. Ask what would happen without it: a leaked connection every remount, and in dev, React StrictMode mounts twice, so you'd see duplicates.
- `onclose` schedules a reconnect after 1 second unless the effect has been cleaned up (`stopped` flag).
- The hook now returns `connected` instead of `loading`.

### Step 13: Show connection status in the page

**`client/src/pages/Messages.jsx`**

```diff
--- a/client/src/pages/Messages.jsx
+++ b/client/src/pages/Messages.jsx
@@ -1,15 +1,14 @@
 import { useMessages } from "../hooks/useMessages";
 
 function Messages() {
-  const { messages, loading } = useMessages();
-
-  if (loading) {
-    return <p>Loading...</p>;
-  }
+  const { messages, connected } = useMessages();
 
   return (
     <div>
       <h2>Messages</h2>
+      <p className={connected ? "status status-live" : "status status-down"}>
+        {connected ? "● Live" : "○ Disconnected"}
+      </p>
 
       <ul className="message-list">
         {messages.map((m) => (
```

## 42–47: Live demo

Windows side by side: two browsers on **http://localhost:3000/messages**, terminal beside them. Open DevTools on the Network tab, filter to WS, reload, click the `ws` request: the Headers tab shows `101 Switching Protocols`, and the Messages tab shows the frames.

**1. Re-run the exact curl from the midpoint:**

```bash
curl -X POST http://localhost:3000/api/messages \
  -H 'Content-Type: application/json' \
  -d '{"author":"Prof","text":"Hello again!"}'
```

Both windows update with no refresh. Same API call, different result. Have a student type the next one, and watch a new frame arrive in DevTools.

**2. Join late:** open a third window. It receives the `history` event and shows everything.

**3. Kill and restart the server** (saving a server file triggers this automatically with `--watch`). The indicator flips to *Disconnected*, then back to *Live* by itself. The messages are back to the two seed messages. Use this to talk about in-memory state.

Watch the server terminal throughout: it logs each connect and disconnect.

## 47–50: Wrap-up and discussion

Pick one or two to discuss; assign the rest as homework:

1. **Authentication.** The `loadUser` middleware ran for the page and API requests, but the `upgrade` request bypasses Express middleware entirely. How would you know who's connected? (Parse the session cookie in the upgrade handler.)
2. **Scaling.** We have one server process holding a list in memory and a list of sockets. What breaks with two servers behind a load balancer? (Each only knows its own clients and its own messages. You'd need a shared store plus something like pub/sub.)
3. **Direction.** Today only the server sends. What would change to let the browser send messages over the socket instead of curl?
4. **Why include `type` in every event?** What happens when we add a second kind of event?

## Stretch exercises / homework

- Add a form to the Messages page that `POST`s to `/api/messages`. Notice that the sender gets their own message back via the socket, not from the response.
- Send messages from the client over the socket (`socket.send`) and handle `ws.on('message')` on the server.
- Show a live "N users online" count by broadcasting on connect and disconnect.
- Persist messages with a migration and model, like the users table. Keep the broadcast in the controller.
- Require login to see the page and associate each message with the logged-in user.

## Common pitfalls

- **Opening :5173 instead of :3000.** Everything else in the template requires Express's URL, and so does the socket.
- **Forgetting `npm install ws`.** The server crashes on startup with a module-not-found error after Step 11.
- **Duplicate messages in dev** if the effect cleanup is missing, because StrictMode mounts the component twice.
- **Stale state** if `setMessages` is called with `[...messages, m]` instead of the functional form.
- **Hanging page if Postgres is down.** The app shell calls `/api/auth/me` on load, which needs the database when a session cookie is present.
- **Typos in the `type` strings** (`"message"` vs `"messages"`) fail silently, because the client just ignores unknown types.
- **Hot reload surprises:** saving a server file restarts it and wipes the in-memory messages. Good for the demo, confusing if it happens by accident.

## Summary of changes

| File | Part 1 (REST) | Part 2 (WebSockets) |
|---|---|---|
| `server/models/messages.js` | New | unchanged |
| `server/controllers/messages.js` | New (`GET`, `POST`) | `POST` also calls `broadcast()` |
| `server/server.js` | Mounts router | Calls `attachWebSocket(server)` |
| `server/websocket.js` | | New |
| `package.json` | | `npm install ws` |
| `client/src/hooks/useMessages.js` | New (`fetch`) | Rewritten to use a WebSocket |
| `client/src/pages/Messages.jsx` | New | Shows connection status |
| `client/src/App.jsx`, `Navbar.jsx` | Route and nav link | unchanged |
| `client/src/index.css` | Styles | unchanged |

**Testing done:** the REST version (GET and POST) and the final WebSocket version were both run on the server, and both client versions build with Vite. With the final server, a WebSocket client received the `history` event on connect and a `message` event after a `curl` POST. I didn't test in a real browser with Postgres running, so give both stages one run-through on your machine before class.
