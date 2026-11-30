import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config();


class Database {
  constructor() {
    this.client = new Client({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
    });
  }

  async connect() {
    await this.client.connect();
  }

  async query(sql, params = []) {
    const result = await this.client.query(sql, params);
    return result;
  }
}

let database = new Database();
await database.connect();

export default database;
