import type { Message } from '../types/models.js';
import type { Repository } from '../repositories/types.js';
import type { CreateMessageInput } from '../utils/schemas.js';
import { ApiError } from '../utils/apiError.js';
import { shortId } from '../utils/id.js';

export class MessageService {
  constructor(private readonly messages: Repository<Message>) {}

  list() {
    return this.messages.findAll();
  }

  async create(input: CreateMessageInput) {
    const message = await this.messages.insert({
      ...input,
      id: shortId(),
      createdAt: new Date().toISOString(),
      read: false,
    });
    return { id: message.id, createdAt: message.createdAt };
  }

  async markRead(id: string) {
    const message = await this.messages.update(id, { read: true });
    if (!message) throw ApiError.notFound('Message');
    return message;
  }

  async remove(id: string) {
    if (!(await this.messages.remove(id))) throw ApiError.notFound('Message');
  }
}
