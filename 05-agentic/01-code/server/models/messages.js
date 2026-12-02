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
