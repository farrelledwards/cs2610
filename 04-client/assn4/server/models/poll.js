import pool from '../db/connection.js';

export class Poll {
  constructor({id, title, description, allow_anonymous, user_id}) {
    this.id = id;
    this.title = title;
    this.description = description;
    this.allow_anonymous = allow_anonymous;
    this.user_id = user_id;
  }

  static async fixup(polls) {
    for (const poll of polls) {
      let options = await pool.query("SELECT o.id, o.text, COUNT(v.id)::int AS vote_count " +
                                     "FROM options o LEFT JOIN votes v ON v.option_id = o.id " +
                                     "WHERE o.poll_id = $1 " +
                                     "GROUP BY o.id, o.text " +
                                     "ORDER BY o.id", [poll.id]);
      poll.options = options.rows;
      console.log(poll.options);
    }
  }

  async save_new() {
    const result = await pool.query('INSERT INTO polls (title, description, allow_anonymous, user_id) VALUES ($1, $2, $3, $4) RETURNING id', 
                         [this.title, this.description, this.allow_anonymous, this.user_id]);
    this.id = result.rows[0].id;
  }
  
  static async findById(id) {
    const result = await pool.query("SELECT * FROM polls WHERE id = $1", [id]);
    if (!result.rows[0]) {
      return null;
    }

    let polls = [];
    polls.push(new Poll(result.rows[0]));
    await Poll.fixup(polls);
    return polls[0];
  }

  static async findByUserId(id) {
    let result = await pool.query("SELECT * FROM polls WHERE user_id = $1", [id]);

    if (result.rows.length) {
      result.rows.forEach((item, i) => {
        console.log(`user ID poll ${item.id}`);
      });
    }
    const polls = [];
    result.rows.forEach((item, i) => {
      polls.push(new Poll(item));
    });

    return polls;
  }

  static async getAll() {
    const result = await pool.query("SELECT * FROM polls", []);
    const polls = [];
    result.rows.forEach((item, i) => {
      polls.push(new Poll(item));
    });
    await Poll.fixup(polls)
    return polls;
  }
}

