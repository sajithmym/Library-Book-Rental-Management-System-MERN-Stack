import { LIMITS } from '@library/shared';
import { quantitySchema } from '@library/shared/validation';
import { uiText } from '../../config/ui.constants';

export function readQuantity(draft: string, max: number) {
  // Number inputs can also contain exponents. Rentals accept decimal digits only.
  const amount = Number(draft);
  if (!/^[0-9]+$/.test(draft) || !Number.isSafeInteger(amount) || amount < 1)
    return { error: uiText.fields.wholeQuantity };
  if (amount > max || !quantitySchema.safeParse(amount).success)
    return {
      error: uiText.fields.quantityLimit(Math.min(max, LIMITS.quantity)),
    };
  return { amount };
}
