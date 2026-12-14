import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ERROR_CODES, LIMITS } from '@library/shared';
import { GridFSBucket } from 'mongodb';
import type { Db, ObjectId } from 'mongodb';
import sharp from 'sharp';
import { AppError } from '../../common/http/errors.js';
import { getConnectedDatabase } from '../../config/db.js';
import { COVER, MESSAGES } from '../../config/settings.js';
import { models } from '../../config/models.js';

type MediaType = (typeof COVER.types)[keyof typeof COVER.types];
const mediaTypes: Readonly<Record<string, MediaType>> = COVER.types;
const validMediaTypes = new Set<string>(Object.values(mediaTypes));
const buckets = new WeakMap<Db, GridFSBucket>();

function bucket() {
  const db = getConnectedDatabase();
  const existing = buckets.get(db);
  if (existing) return existing;
  const covers = new GridFSBucket(db, { bucketName: COVER.bucket });
  buckets.set(db, covers);
  return covers;
}

export async function storeCover(bytes: Buffer): Promise<ObjectId> {
  let contentType: MediaType;
  try {
    const maxSide = LIMITS.coverPixelsPerSide;
    const image = sharp(bytes, {
      limitInputPixels: maxSide ** 2,
      failOn: 'warning',
    });
    const { width, height, format, pages } = await image.metadata();
    const mediaType = mediaTypes[format ?? ''];
    if (
      !mediaType ||
      !width ||
      !height ||
      width > maxSide ||
      height > maxSide ||
      (pages ?? 1) > 1
    )
      throw new Error();
    await image.raw().toBuffer();
    contentType = mediaType;
  } catch {
    throw new AppError(ERROR_CODES.unsupportedFile);
  }

  const upload = bucket().openUploadStream(randomUUID(), {
    metadata: { contentType, purpose: COVER.purpose },
  });
  try {
    await pipeline(Readable.from([bytes]), upload);
    return upload.id;
  } catch (error) {
    await deleteUnusedCover(upload.id);
    throw error;
  }
}

export async function deleteUnusedCover(id: ObjectId): Promise<boolean> {
  try {
    if (
      await models().books.findOne(
        { coverFileId: id },
        { projection: { _id: 1 } },
      )
    )
      return false;
    const covers = bucket();
    // An interrupted upload may have chunks without a metadata document.
    if (await covers.find({ _id: id }).limit(1).hasNext())
      await covers.delete(id);
    else
      await getConnectedDatabase()
        .collection(COVER.bucket + '.chunks')
        .deleteMany({ files_id: id });
    return true;
  } catch {
    console.warn(MESSAGES.logs.coverCleanupFailed, {
      coverId: id.toHexString(),
    });
    return false;
  }
}

export async function openCover(id: ObjectId) {
  const covers = bucket();
  const file = await covers.find({ _id: id }).limit(1).next();
  const mediaType: unknown = file?.metadata?.contentType;
  if (
    !file ||
    typeof mediaType !== 'string' ||
    !validMediaTypes.has(mediaType)
  ) {
    throw new AppError(ERROR_CODES.coverNotFound);
  }
  return {
    stream: covers.openDownloadStream(id),
    mediaType,
    size: file.length,
  };
}
