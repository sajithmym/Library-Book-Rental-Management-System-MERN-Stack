import { createHash } from 'node:crypto';
import { EMAIL_STATUS, ERROR_CODES } from '@library/shared';
import type {
  EmailStatus,
  OrderDto,
  Pagination,
  UserDto,
} from '@library/shared';
import type { ObjectId, WithId } from 'mongodb';
import { MongoError } from 'mongodb';
import mongoose from 'mongoose';
import type { z } from 'zod';
import { AppError } from '../../common/http/errors.js';
import { duplicateKey, objectId } from '../../common/http/validate.js';
import type { paginationSchema } from '../../common/http/validate.js';
import { models } from '../../config/models.js';
import type { OrderLine, OrderRecord } from '../../config/models.js';
import { DATABASE, HTTP, MILLISECONDS, SERVER } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { lineKey } from '../cart/cart.service.js';

function orderDto(
  order: WithId<OrderRecord>,
  emailStatus: EmailStatus,
): OrderDto {
  return {
    id: order._id.toHexString(),
    currency: order.currency,
    totalFeeMinor: order.totalFeeMinor,
    items: order.items.map((item) => ({
      ...item,
      bookId: item.bookId.toHexString(),
    })),
    orderDate: order.orderDate.toISOString(),
    dueDate: order.dueDate.toISOString(),
    emailStatus,
  };
}

async function withEmailStatus(order: WithId<OrderRecord>): Promise<OrderDto> {
  const job = await models().emailJobs.findOne(
    { orderId: order._id },
    { projection: { status: 1 } },
  );
  return orderDto(order, job?.status ?? EMAIL_STATUS.pending);
}

export async function checkout(
  user: UserDto,
  cartVersion: number,
  idempotencyKey: string,
  settings: Settings,
) {
  const userId = objectId(user.id);
  const { orders, carts, books, emailJobs } = models();
  const key = { userId, idempotencyKey };
  const requestHash = createHash(SERVER.hashAlgorithm)
    .update(String(cartVersion))
    .digest('hex');
  function replay(order: WithId<OrderRecord>) {
    if (order.requestHash !== requestHash)
      throw new AppError(ERROR_CODES.idempotencyConflict);
    return { order, replayed: true };
  }

  const existing = await orders.findOne(key);
  if (existing)
    return {
      data: await withEmailStatus(replay(existing).order),
      status: HTTP.ok,
    };

  const orderDate = new Date();
  const dueDate = new Date(
    orderDate.getTime() + settings.RENTAL_DAYS * MILLISECONDS.day,
  );
  let result: { order: WithId<OrderRecord>; replayed: boolean };
  try {
    result = await mongoose.connection.getClient().withSession((session) =>
      session.withTransaction(async () => {
        // Check replay before the cart because a successful checkout clears it.
        const stored = await orders.findOne(key, { session });
        if (stored) return replay(stored);
        const cart = await carts.findOne({ userId }, { session });
        if (cart && cart.version !== cartVersion)
          throw new AppError(ERROR_CODES.cartChanged);
        if (!cart?.items.length) throw new AppError(ERROR_CODES.cartEmpty);

        const items: OrderLine[] = [];
        for (const line of cart.items.toSorted((a, b) =>
          lineKey(a).localeCompare(lineKey(b)),
        )) {
          const book = await books.findOneAndUpdate(
            {
              _id: line.bookId,
              formats: {
                $elemMatch: {
                  format: line.format,
                  availableCopies: { $gte: line.quantity },
                },
              },
            },
            {
              $inc: { 'formats.$.availableCopies': -line.quantity },
              $set: { updatedAt: orderDate },
            },
            { session, returnDocument: 'before' },
          );
          if (!book) throw new AppError(ERROR_CODES.insufficientStock);
          items.push({
            ...line,
            title: book.title,
            unitFeeMinor: settings.RENTAL_FEE_MINOR,
            lineTotalMinor: settings.RENTAL_FEE_MINOR * line.quantity,
          });
        }

        const order: OrderRecord = {
          ...key,
          requestHash,
          items,
          currency: settings.CURRENCY,
          orderDate,
          dueDate,
          totalFeeMinor: items.reduce(
            (sum, item) => sum + item.lineTotalMinor,
            0,
          ),
        };
        const { insertedId } = await orders.insertOne(order, { session });
        const cleared = await carts.updateOne(
          { userId, version: cartVersion },
          { $set: { items: [], updatedAt: orderDate }, $inc: { version: 1 } },
          { session },
        );
        if (!cleared.modifiedCount) throw new AppError(ERROR_CODES.cartChanged);
        await emailJobs.insertOne(
          {
            orderId: insertedId,
            recipient: user.email,
            status: EMAIL_STATUS.pending,
            attempts: 0,
            nextAttemptAt: orderDate,
          },
          { session },
        );
        return { order: { ...order, _id: insertedId }, replayed: false };
      }),
    );
  } catch (error) {
    const uncertain =
      error instanceof MongoError &&
      (error.hasErrorLabel(DATABASE.transactionLabels.uncertainCommit) ||
        error.hasErrorLabel(DATABASE.transactionLabels.retryable));
    if (!duplicateKey(error) && !uncertain) throw error;
    const stored = await orders.findOne(key);
    if (!stored)
      throw new AppError(ERROR_CODES.serviceUnavailable, undefined, {
        cause: error,
      });
    result = replay(stored);
  }
  return {
    data: await withEmailStatus(result.order),
    status: result.replayed ? HTTP.ok : HTTP.created,
  };
}

export async function getOrder(userId: ObjectId, orderId: ObjectId) {
  const order = await models().orders.findOne({ userId, _id: orderId });
  if (!order) throw new AppError(ERROR_CODES.orderNotFound);
  return withEmailStatus(order);
}

export async function listOrders(
  userId: ObjectId,
  { page, limit }: z.infer<typeof paginationSchema>,
) {
  const { orders, emailJobs } = models();
  const [rows, totalItems] = await Promise.all([
    orders
      .find({ userId })
      .sort({ orderDate: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .maxTimeMS(DATABASE.queryTimeoutMs)
      .toArray(),
    orders.countDocuments({ userId }, { maxTimeMS: DATABASE.queryTimeoutMs }),
  ]);
  const jobs = await emailJobs
    .find(
      { orderId: { $in: rows.map((row) => row._id) } },
      { projection: { orderId: 1, status: 1 } },
    )
    .toArray();
  const statuses = new Map(
    jobs.map((job) => [job.orderId.toHexString(), job.status]),
  );
  const meta: Pagination = {
    page,
    limit,
    totalItems,
    totalPages: Math.ceil(totalItems / limit),
  };
  return {
    data: rows.map((row) =>
      orderDto(
        row,
        statuses.get(row._id.toHexString()) ?? EMAIL_STATUS.pending,
      ),
    ),
    meta,
  };
}
