import { randomUUID } from 'node:crypto';
import { EMAIL_STATUS } from '@library/shared';
import { models } from '../../config/models.js';
import { EMAIL_LEASE_MS, EMAIL_MAX_ATTEMPTS } from '../../config/settings.js';
import type { SendConfirmation } from './email.service.js';

const BACKOFF_MS = [30_000, 120_000, 600_000, 1_800_000] as const;

export async function processNextEmail(
  send: SendConfirmation,
  now = new Date(),
): Promise<boolean> {
  const { orders, emailJobs } = models();
  const expired = {
    status: EMAIL_STATUS.processing,
    leaseUntil: { $lte: now },
  };
  await emailJobs.updateMany(
    { ...expired, attempts: { $gte: EMAIL_MAX_ATTEMPTS } },
    {
      $set: { status: EMAIL_STATUS.failed, lastErrorCode: 'LEASE_EXHAUSTED' },
      $unset: { leaseUntil: '', leaseToken: '' },
    },
  );
  const leaseToken = randomUUID();
  const job = await emailJobs.findOneAndUpdate(
    {
      attempts: { $lt: EMAIL_MAX_ATTEMPTS },
      $or: [
        { status: EMAIL_STATUS.pending, nextAttemptAt: { $lte: now } },
        expired,
      ],
    },
    {
      $set: {
        status: EMAIL_STATUS.processing,
        leaseToken,
        leaseUntil: new Date(now.getTime() + EMAIL_LEASE_MS),
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: 'after', sort: { nextAttemptAt: 1, _id: 1 } },
  );
  if (!job) return false;

  const owner = { _id: job._id, leaseToken };
  const clearLease = { leaseUntil: '', leaseToken: '' } as const;
  const order = await orders.findOne({ _id: job.orderId });
  if (!order) {
    await emailJobs.updateOne(owner, {
      $set: { status: EMAIL_STATUS.failed, lastErrorCode: 'ORDER_MISSING' },
      $unset: clearLease,
    });
    return true;
  }
  try {
    await send(order._id.toHexString(), job.recipient, order);
  } catch (error) {
    const responseCode =
      error instanceof Error && 'responseCode' in error
        ? Number(error.responseCode)
        : 0;
    const permanent = responseCode >= 500 && responseCode < 600;
    const failed = permanent || job.attempts >= EMAIL_MAX_ATTEMPTS;
    await emailJobs.updateOne(owner, {
      $set: {
        status: failed ? EMAIL_STATUS.failed : EMAIL_STATUS.pending,
        lastErrorCode: permanent ? 'RECIPIENT_REJECTED' : 'SMTP_UNAVAILABLE',
        nextAttemptAt: new Date(
          Date.now() + (BACKOFF_MS[job.attempts - 1] ?? 1_800_000),
        ),
      },
      $unset: clearLease,
    });
    console.warn('Rental email attempt failed', {
      jobId: job._id.toHexString(),
      permanent,
    });
    return true;
  }
  await emailJobs.updateOne(owner, {
    $set: { status: EMAIL_STATUS.sent, sentAt: new Date() },
    $unset: { ...clearLease, lastErrorCode: '' },
  });
  return true;
}
