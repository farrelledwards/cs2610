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
