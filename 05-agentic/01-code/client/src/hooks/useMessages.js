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
