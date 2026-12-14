import { ObjectId } from 'mongodb';
import {
  closeDatabase,
  connectDatabase,
  getConnectedDatabase,
} from '../config/db.js';
import { loadRuntimeConfig } from '../config/env.js';
import { models } from '../config/models.js';
import {
  COVER_BUCKET,
  deleteUnusedCover,
} from '../modules/books/cover.service.js';

try {
  const { MONGODB_URI } = loadRuntimeConfig();
  await connectDatabase(MONGODB_URI);
  const db = getConnectedDatabase();
  const cutoff = new Date(Date.now() - 24 * 60 * 60_000);
  const files = db.collection(COVER_BUCKET + '.files');
  const chunks = db.collection(COVER_BUCKET + '.chunks');
  const stale = new Map<string, ObjectId>();
  for await (const file of files.find(
    { uploadDate: { $lt: cutoff } },
    { projection: { _id: 1 } },
  )) {
    if (
      !(await models().books.findOne(
        { coverFileId: file._id },
        { projection: { _id: 1 } },
      ))
    )
      stale.set(file._id.toHexString(), file._id);
  }
  const oldId = ObjectId.createFromTime(Math.floor(cutoff.getTime() / 1000));
  for await (const chunk of chunks.aggregate<{ _id: ObjectId }>([
    { $match: { _id: { $lt: oldId }, files_id: { $lt: oldId } } },
    { $group: { _id: '$files_id' } },
  ])) {
    if (!(await files.findOne({ _id: chunk._id }, { projection: { _id: 1 } })))
      stale.set(chunk._id.toHexString(), chunk._id);
  }
  const remove = process.argv.includes('--delete');
  for (const id of stale.values()) {
    console.info('Stale cover candidate', id.toHexString());
    if (remove) await deleteUnusedCover(id);
  }
  console.info('Cover audit', {
    candidates: stale.size,
    deletionRequested: remove,
  });
} catch {
  console.error('Cover audit failed.');
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
