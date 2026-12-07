import pool from "../db/connection.js";

export async function listNotes(userId) {
  const result = await pool.query(
    "SELECT id, text, created_at FROM notes WHERE user_id = $1 ORDER BY id",
    [userId]
  );
  return result.rows;
}

export async function addNote(userId, text) {
  console.log("Save note");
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
