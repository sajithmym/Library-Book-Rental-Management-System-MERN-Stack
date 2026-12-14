import { ObjectId } from 'mongodb';
import {
  closeDatabaseOnExit,
  connectDatabase,
  getConnectedDatabase,
} from '../config/db.js';
import { loadRuntimeConfig } from '../config/env.js';
import {
  ConfigurationError,
  COVER,
  MESSAGES,
  MILLISECONDS,
} from '../config/settings.js';
import { models } from '../config/models.js';
import { deleteUnusedCover } from '../modules/books/cover.service.js';

try {
  const flags = process.argv.slice(2);
  if (
    flags.length &&
    (flags.length !== 1 || flags[0] !== COVER.auditDeleteFlag)
  ) {
    throw new ConfigurationError(MESSAGES.audit.usage);
  }
  const { MONGODB_URI } = loadRuntimeConfig();
  await connectDatabase(MONGODB_URI);
  const db = getConnectedDatabase();
  const cutoff = new Date(Date.now() - COVER.orphanAgeMs);
  const files = db.collection(COVER.bucket + '.files');
  const chunks = db.collection(COVER.bucket + '.chunks');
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
  const oldId = ObjectId.createFromTime(
    Math.floor(cutoff.getTime() / MILLISECONDS.second),
  );
  for await (const chunk of chunks.aggregate<{ _id: ObjectId }>([
    { $match: { _id: { $lt: oldId }, files_id: { $lt: oldId } } },
    { $group: { _id: '$files_id' } },
  ])) {
    if (!(await files.findOne({ _id: chunk._id }, { projection: { _id: 1 } })))
      stale.set(chunk._id.toHexString(), chunk._id);
  }
  const remove = flags.length > 0;
  let removed = 0;
  for (const id of stale.values()) {
    console.info(MESSAGES.audit.candidate, id.toHexString());
    if (remove && (await deleteUnusedCover(id))) removed++;
  }
  console.info(MESSAGES.audit.summary, {
    candidates: stale.size,
    deletionRequested: remove,
    removed,
  });
} catch (error) {
  console.error(
    error instanceof ConfigurationError ? error.message : MESSAGES.audit.failed,
  );
  process.exitCode = 1;
} finally {
  await closeDatabaseOnExit();
}
