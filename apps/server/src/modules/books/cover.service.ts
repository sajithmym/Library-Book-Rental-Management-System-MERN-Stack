import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ERROR_CODES, LIMITS } from '@library/shared';
import { GridFSBucket } from 'mongodb';
import type { ObjectId } from 'mongodb';
import sharp from 'sharp';
import { AppError } from '../../common/http/errors.js';
import { getConnectedDatabase } from '../../config/db.js';
import { models } from '../../config/models.js';

export const COVER_BUCKET = 'bookCovers';
type MediaType = 'image/jpeg' | 'image/png' | 'image/webp';
export const mediaTypes: Readonly<Record<string, MediaType>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const validMediaTypes = new Set<string>(Object.values(mediaTypes));

function bucket() {
  return new GridFSBucket(getConnectedDatabase(), { bucketName: COVER_BUCKET });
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
    metadata: { contentType, purpose: 'book-cover' },
  });
  try {
    await pipeline(new PassThrough().end(bytes), upload);
    return upload.id;
  } catch (error) {
    await deleteUnusedCover(upload.id);
    throw error;
  }
}

export async function deleteUnusedCover(id: ObjectId) {
  try {
    if (
      await models().books.findOne(
        { coverFileId: id },
        { projection: { _id: 1 } },
      )
    )
      return;
    await bucket().delete(id);
  } catch {
    console.warn('Cover cleanup requires review', {
      coverId: id.toHexString(),
    });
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
