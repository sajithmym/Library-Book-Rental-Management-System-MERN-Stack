import type { SuccessResponse } from '@library/shared';
import type { Response } from 'express';

export function sendSuccess<T>(
  response: Response<SuccessResponse<T>>,
  data: T,
): void {
  response.json({ success: true, data });
}
