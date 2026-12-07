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
    <div className="chat">
      <section className="chat-main">
        <h2>Notes Assistant</h2>

        <div className="chat-messages">
          {messages.map((m, i) => (
            <p key={i} className={`chat-message chat-message-${m.from}`}>
              <strong className="chat-sender">{m.from}:</strong> {m.text}
            </p>
          ))}
          {waiting && !approval && <p className="chat-thinking">Thinking...</p>}
        </div>

        {approval && (
          <div className="approval">
            <p><strong>The assistant wants to:</strong></p>
            <ul className="approval-actions">
              {approval.actions.map((a, i) => (
                <li key={i}>
                  {a.tool}({JSON.stringify(a.args)})
                </li>
              ))}
            </ul>
            <div className="approval-buttons">
              <button className="btn btn-primary" onClick={() => handleDecision(true)}>
                Approve
              </button>
              <button className="btn btn-danger-outline" onClick={() => handleDecision(false)}>
                Reject
              </button>
            </div>
          </div>
        )}

        <form className="chat-form" onSubmit={handleSend}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Try: save a note to buy milk"
            disabled={waiting}
          />
          <button type="submit" className="btn btn-primary" disabled={waiting}>
            Send
          </button>
        </form>
      </section>

      <aside className="notes">
        <h3>Your notes</h3>
        {notes.length === 0 ? (
          <p className="notes-empty">No notes yet.</p>
        ) : (
          <ul className="notes-list">
            {notes.map((n) => (
              <li key={n.id}>
                #{n.id} {n.text}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}

export default Chat;
