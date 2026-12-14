import type { Db, IndexDescription } from 'mongodb';

const indexes: Record<string, IndexDescription[]> = {
  users: [{ key: { email: 1 }, unique: true }],
  books: [
    {
      key: { seedKey: 1 },
      unique: true,
      partialFilterExpression: { seedKey: { $type: 'string' } },
    },
    { key: { category: 1 } },
    { key: { 'formats.format': 1 } },
    { key: { createdAt: -1, _id: -1 } },
    { key: { coverFileId: 1 } },
  ],
  carts: [{ key: { userId: 1 }, unique: true }],
  cartMergeReceipts: [{ key: { userId: 1, mergeId: 1 }, unique: true }],
  orders: [
    { key: { userId: 1, idempotencyKey: 1 }, unique: true },
    { key: { userId: 1, orderDate: -1, _id: -1 } },
  ],
  emailJobs: [
    { key: { orderId: 1 }, unique: true },
    { key: { status: 1, nextAttemptAt: 1 } },
    { key: { status: 1, leaseUntil: 1 } },
  ],
  'bookCovers.files': [{ key: { filename: 1, uploadDate: 1 } }],
  'bookCovers.chunks': [{ key: { files_id: 1, n: 1 }, unique: true }],
};

export async function createLibraryCollections(db: Db) {
  for (const [collection, definitions] of Object.entries(indexes)) {
    await db.collection(collection).createIndexes(definitions);
  }
}
