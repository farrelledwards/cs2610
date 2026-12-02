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
