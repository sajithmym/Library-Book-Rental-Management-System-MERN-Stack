import type { SuccessResponse } from '@library/shared';
import type { Response } from 'express';

export function sendSuccess<T>(
  response: Response<SuccessResponse<T>>,
  data: T,
  status = 200,
): void {
  response.status(status).json({ success: true, data });
}
