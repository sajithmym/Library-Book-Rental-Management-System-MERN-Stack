import { ERROR_CODES, LIMITS } from '@library/shared';
import { AppError } from '../../common/http/errors.js';

export function rentalFee(unitFeeMinor: number, quantity: number) {
  const lineTotalMinor = unitFeeMinor * quantity;
  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    quantity > LIMITS.quantity ||
    !Number.isSafeInteger(unitFeeMinor) ||
    unitFeeMinor < 1 ||
    !Number.isSafeInteger(lineTotalMinor)
  )
    throw new AppError(ERROR_CODES.internalError);
  return { unitFeeMinor, lineTotalMinor };
}

export function totalFee(items: readonly { lineTotalMinor: number }[]) {
  const total = items.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  if (!Number.isSafeInteger(total))
    throw new AppError(ERROR_CODES.internalError);
  return total;
}
