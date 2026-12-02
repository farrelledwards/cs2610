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
