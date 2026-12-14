import type { SuccessResponse } from '@library/shared';
import type { Response } from 'express';
import { HTTP } from '../../config/settings.js';

export function sendSuccess<T>(
  response: Response<SuccessResponse<T>>,
  data: T,
  status: number = HTTP.ok,
): void {
  response.status(status).json({ success: true, data });
}
