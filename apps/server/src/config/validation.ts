import { z } from 'zod';

export const hostSchema = z.union([z.hostname(), z.ipv4(), z.ipv6()]);

export const integer = (min: number, max: number, fallback: number) =>
  z
    .string()
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max))
    .default(fallback);
