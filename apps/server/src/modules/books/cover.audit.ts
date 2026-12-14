import { ObjectId } from 'mongodb';
import { getConnectedDatabase } from '../../config/db.js';
import { log } from '../../config/logger.js';
import {
  COVER,
  DATABASE,
  MESSAGES,
  MILLISECONDS,
} from '../../config/settings.js';
import { deleteUnusedCover } from './cover.service.js';

export async function auditCovers(remove = false, now = Date.now()) {
  const db = getConnectedDatabase();
  const cutoff = new Date(now - COVER.orphanAgeMs);
  const oldId = ObjectId.createFromTime(
    Math.floor(cutoff.getTime() / MILLISECONDS.second),
  );
  const files = COVER.bucket + '.files';
  const chunks = COVER.bucket + '.chunks';
  // Stream candidates. A partial file is stale only when even its newest chunk is old.
  const candidates = db.collection(files).aggregate<{ _id: ObjectId }>(
    [
      {
        $match: {
          uploadDate: { $lt: cutoff },
          'metadata.purpose': COVER.purpose,
        },
      },
      { $project: { _id: 1 } },
      {
        $unionWith: {
          coll: chunks,
          pipeline: [
            { $match: { files_id: { $lt: oldId } } },
            { $group: { _id: '$files_id', latest: { $max: '$_id' } } },
            { $match: { latest: { $lt: oldId } } },
            {
              $lookup: {
                from: files,
                localField: '_id',
                foreignField: '_id',
                as: 'file',
              },
            },
            { $match: { file: { $size: 0 } } },
          ],
        },
      },
      {
        $lookup: {
          from: DATABASE.collections.books,
          localField: '_id',
          foreignField: 'coverFileId',
          as: 'books',
        },
      },
      { $match: { books: { $size: 0 } } },
      { $project: { _id: 1 } },
    ],
    { allowDiskUse: true },
  );
  let count = 0;
  let removed = 0;
  for await (const { _id } of candidates) {
    count++;
    log('info', MESSAGES.audit.candidate, { coverId: _id.toHexString() });
    if (remove && (await deleteUnusedCover(_id))) removed++;
  }
  return { candidates: count, removed, deletionRequested: remove };
}
