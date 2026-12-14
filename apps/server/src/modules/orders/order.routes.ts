import { Router } from 'express';
import { z } from 'zod';
import { requestLimit } from '../../common/http/protection.js';
import { sendSuccess } from '../../common/http/respond.js';
import {
  objectId,
  paginationSchema,
  validate,
} from '../../common/http/validate.js';
import type { Settings } from '../../config/settings.js';
import { authenticatedUser, requireAuth } from '../auth/auth.routes.js';
import { versionSchema } from '../cart/cart.service.js';
import { checkout, getOrder, listOrders } from './order.service.js';

const checkoutSchema = z.strictObject({ cartVersion: versionSchema });
const keySchema = z.strictObject({ idempotencyKey: z.uuid() });

export function orderRoutes(settings: Settings) {
  const router = Router();
  router.use(requireAuth(settings));
  router.get('/', async (req, res) => {
    const result = await listOrders(
      objectId(authenticatedUser(res).id),
      validate(paginationSchema, req.query),
    );
    res.json({ success: true, ...result });
  });
  router.get('/:orderId', async (req, res) => {
    sendSuccess(
      res,
      await getOrder(
        objectId(authenticatedUser(res).id),
        objectId(req.params.orderId),
      ),
    );
  });
  router.post('/checkout', requestLimit(30), async (req, res) => {
    const { cartVersion } = validate(checkoutSchema, req.body);
    const { idempotencyKey } = validate(keySchema, {
      idempotencyKey: req.get('Idempotency-Key'),
    });
    const result = await checkout(
      authenticatedUser(res),
      cartVersion,
      idempotencyKey,
      settings,
    );
    sendSuccess(res, result.data, result.status);
  });
  return router;
}
