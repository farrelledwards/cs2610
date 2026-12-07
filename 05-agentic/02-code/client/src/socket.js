import { io } from "socket.io-client";

// autoConnect is off because the server checks the session cookie when the
// connection is made. Chat.jsx connects only after the user is logged in.
export const socket = io({ autoConnect: false });
