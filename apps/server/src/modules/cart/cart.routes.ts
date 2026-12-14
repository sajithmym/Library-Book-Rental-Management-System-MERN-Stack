import { noQuery, requestLimit } from '../../common/http/protection.js';
import { Router } from 'express';
import { sendSuccess } from '../../common/http/respond.js';
import { objectId, validate } from '../../common/http/validate.js';
import { API_ROUTES } from '../../config/settings.js';
import type { Settings } from '../../config/settings.js';
import { authenticatedUser, requireAuth } from '../auth/auth.routes.js';
import {
  addSchema,
  editSchema,
  removeSchema,
  mergeSchema,
} from './cart.schema.js';
import { cartLineSchema } from '@library/shared/validation';
import { cartDto, changeCart, getCart, mergeCart } from './cart.service.js';

export function cartRoutes(settings: Settings) {
  const router = Router();
  router.use(
    requireAuth(settings),
    requestLimit('cart', (_req, res) => authenticatedUser(res).id),
  );
  router.use((req, res, next) =>
    req.method === 'DELETE' ? next() : noQuery(req, res, next),
  );
  router.get('/', async (_req, res) => {
    sendSuccess(
      res,
      await cartDto(
        await getCart(objectId(authenticatedUser(res).id)),
        settings,
      ),
    );
  });
  router.post(API_ROUTES.cartItems, async (req, res) => {
    const { expectedVersion, quantity, ...key } = validate(addSchema, req.body);
    const cart = await changeCart(
      objectId(authenticatedUser(res).id),
      key,
      expectedVersion,
      { type: 'add', quantity },
    );
    sendSuccess(res, await cartDto(cart, settings));
  });
  router.patch(API_ROUTES.cartLine, async (req, res) => {
    const key = validate(cartLineSchema, req.params);
    const { expectedVersion, quantity } = validate(editSchema, req.body);
    const cart = await changeCart(
      objectId(authenticatedUser(res).id),
      key,
      expectedVersion,
      { type: 'set', quantity },
    );
    sendSuccess(res, await cartDto(cart, settings));
  });
  router.delete(API_ROUTES.cartLine, async (req, res) => {
    const key = validate(cartLineSchema, req.params);
    const { expectedVersion } = validate(removeSchema, req.query);
    const cart = await changeCart(
      objectId(authenticatedUser(res).id),
      key,
      expectedVersion,
      { type: 'remove' },
    );
    sendSuccess(res, await cartDto(cart, settings));
  });
  router.post(API_ROUTES.cartMerge, async (req, res) => {
    const cart = await mergeCart(
      objectId(authenticatedUser(res).id),
      validate(mergeSchema, req.body),
    );
    sendSuccess(res, { cart: await cartDto(cart, settings), merged: true });
  });
  return router;
}
