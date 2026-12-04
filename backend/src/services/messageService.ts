import type { MessageRepository } from '../repositories/messageRepository.js';
import { nowIso } from '../repositories/db.js';
import { ApiError } from '../utils/apiError.js';
import { shortId } from '../utils/id.js';
import type { CreateMessageInput } from '../utils/schemas.js';

export class MessageService {
  constructor(private readonly messages: MessageRepository) {}

  list() {
    return this.messages.findAll();
  }
  async create(input: CreateMessageInput) {
    const message = { ...input, id: shortId(), createdAt: nowIso() };
    await this.messages.create(message);
    return { id: message.id, createdAt: message.createdAt };
  }
  async markRead(id: string) {
    const message = await this.messages.markRead(id);
    if (!message) throw ApiError.notFound('Message');
    return message;
  }
  async remove(id: string) {
    if (!(await this.messages.remove(id))) throw ApiError.notFound('Message');
  }
}
