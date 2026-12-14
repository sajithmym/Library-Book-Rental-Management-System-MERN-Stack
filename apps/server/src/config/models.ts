import type {
  BookVariant,
  Category,
  BookFormat,
  Role,
  EmailStatus,
} from '@library/shared';
import type { ObjectId } from 'mongodb';
import { getConnectedDatabase } from './db.js';
import { DATABASE } from './settings.js';

export interface UserRecord {
  name: string;
  email: string;
  passwordHash: string;
  sessionHashes?: string[];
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
    users: db.collection<UserRecord>(DATABASE.collections.users),
    books: db.collection<BookRecord>(DATABASE.collections.books),
    carts: db.collection<CartRecord>(DATABASE.collections.carts),
    receipts: db.collection<MergeReceipt>(DATABASE.collections.receipts),
    orders: db.collection<OrderRecord>(DATABASE.collections.orders),
    emailJobs: db.collection<EmailJob>(DATABASE.collections.emailJobs),
  };
}
