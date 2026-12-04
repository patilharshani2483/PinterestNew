import type { Message } from '../types/models.js';
import { first, nowIso, rows, run } from './db.js';

type Row = Omit<Message, 'read'> & { read: number };
const SELECT = 'SELECT id, name, email, body, is_read AS read, created_at AS createdAt FROM messages';
const toMessage = (r: Row): Message => ({ ...r, read: r.read === 1 });

export class MessageRepository {
  async findAll() {
    return (await rows<Row>(`${SELECT} ORDER BY created_at DESC, id LIMIT 500`)).map(toMessage);
  }
  async create(m: Omit<Message, 'read'>) {
    await run(
      'INSERT INTO messages (id, name, email, body, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)',
      m.id, m.name, m.email, m.body, m.createdAt,
    );
  }
  async markRead(id: string) {
    await run('UPDATE messages SET is_read = 1, updated_at = ? WHERE id = ?', nowIso(), id);
    const row = await first<Row>(`${SELECT} WHERE id = ?`, id);
    return row && toMessage(row);
  }
  async remove(id: string) {
    return (await run('DELETE FROM messages WHERE id = ?', id)) > 0;
  }
}
