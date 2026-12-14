import type {
  BookVariant,
  Category,
  BookFormat,
  Role,
  EmailStatus,
} from '@library/shared';
import type { ObjectId } from 'mongodb';
import { getConnectedDatabase } from './db.js';

export interface UserRecord {
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  createdAt: Date;
}
export interface BookRecord {
  seedKey?: string;
  title: string;
  author: string;
  description: string;
  category: Category;
  coverFileId: ObjectId;
  formats: BookVariant[];
  createdAt: Date;
  updatedAt: Date;
}
export interface CartLine {
  bookId: ObjectId;
  format: BookFormat;
  quantity: number;
}
export interface CartRecord {
  userId: ObjectId;
  version: number;
  items: CartLine[];
  updatedAt: Date;
}
interface MergeReceipt {
  userId: ObjectId;
  mergeId: string;
  payloadHash: string;
  appliedAt: Date;
}
export interface OrderLine extends CartLine {
  title: string;
  unitFeeMinor: number;
  lineTotalMinor: number;
}
export interface OrderRecord {
  userId: ObjectId;
  idempotencyKey: string;
  requestHash: string;
  items: OrderLine[];
  currency: string;
  totalFeeMinor: number;
  orderDate: Date;
  dueDate: Date;
}
export interface EmailJob {
  orderId: ObjectId;
  recipient: string;
  status: EmailStatus;
  attempts: number;
  nextAttemptAt: Date;
  leaseUntil?: Date;
  leaseToken?: string;
  sentAt?: Date;
  lastErrorCode?: string;
}

export function models() {
  const db = getConnectedDatabase();
  return {
    users: db.collection<UserRecord>('users'),
    books: db.collection<BookRecord>('books'),
    carts: db.collection<CartRecord>('carts'),
    receipts: db.collection<MergeReceipt>('cartMergeReceipts'),
    orders: db.collection<OrderRecord>('orders'),
    emailJobs: db.collection<EmailJob>('emailJobs'),
  };
}

export async function ensureIndexes() {
  const { users, books, carts, receipts, orders, emailJobs } = models();
  await Promise.all([
    users.createIndex({ email: 1 }, { unique: true }),
    books.createIndexes([
      {
        key: { seedKey: 1 },
        unique: true,
        partialFilterExpression: { seedKey: { $type: 'string' } },
      },
      { key: { category: 1 } },
      { key: { 'formats.format': 1 } },
      { key: { createdAt: -1, _id: -1 } },
    ]),
    carts.createIndex({ userId: 1 }, { unique: true }),
    receipts.createIndex({ userId: 1, mergeId: 1 }, { unique: true }),
    orders.createIndexes([
      { key: { userId: 1, idempotencyKey: 1 }, unique: true },
      { key: { userId: 1, orderDate: -1, _id: -1 } },
    ]),
    emailJobs.createIndexes([
      { key: { orderId: 1 }, unique: true },
      { key: { status: 1, nextAttemptAt: 1 } },
      { key: { status: 1, leaseUntil: 1 } },
    ]),
  ]);
}
