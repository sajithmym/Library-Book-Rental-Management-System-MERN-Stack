export const API_BASE_PATH = '/api/v1';
export const DEFAULT_API_PORT = 4000;
export const HEALTH_PATH = '/health';
export const HEALTH_ENDPOINT = `${API_BASE_PATH}${HEALTH_PATH}`;

export const ERROR_CODES = {
  badRequest: 'BAD_REQUEST',
  validation: 'VALIDATION_ERROR',
  invalidId: 'INVALID_ID',
  authRequired: 'AUTH_REQUIRED',
  invalidCredentials: 'INVALID_CREDENTIALS',
  sessionExpired: 'SESSION_EXPIRED',
  forbidden: 'FORBIDDEN',
  originNotAllowed: 'ORIGIN_NOT_ALLOWED',
  bookNotFound: 'BOOK_NOT_FOUND',
  coverNotFound: 'COVER_NOT_FOUND',
  orderNotFound: 'ORDER_NOT_FOUND',
  cartItemNotFound: 'CART_ITEM_NOT_FOUND',
  emailAlreadyExists: 'EMAIL_ALREADY_EXISTS',
  bookAlreadyExists: 'BOOK_ALREADY_EXISTS',
  insufficientStock: 'INSUFFICIENT_STOCK',
  cartChanged: 'CART_CHANGED',
  cartEmpty: 'CART_EMPTY',
  idempotencyConflict: 'IDEMPOTENCY_CONFLICT',
  resourceConflict: 'RESOURCE_CONFLICT',
  fileTooLarge: 'FILE_TOO_LARGE',
  unsupportedFile: 'UNSUPPORTED_FILE_TYPE',
  unsupportedMediaType: 'UNSUPPORTED_MEDIA_TYPE',
  rateLimited: 'RATE_LIMITED',
  routeNotFound: 'ROUTE_NOT_FOUND',
  payloadTooLarge: 'PAYLOAD_TOO_LARGE',
  internalError: 'INTERNAL_ERROR',
  serviceUnavailable: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface HealthDto {
  status: 'ready';
}

export interface SuccessResponse<T> {
  success: true;
  data: T;
}

export interface ErrorResponse {
  success: false;
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
    details?: ErrorDetail[];
  };
}

export type HealthResponse = SuccessResponse<HealthDto> | ErrorResponse;

export const CATEGORIES = [
  'Fiction',
  'Non-Fiction',
  'Academic',
  'Comics',
] as const;
export const FORMATS = ['Hardcover', 'Paperback', 'E-Book'] as const;
export const AVAILABILITY = ['all', 'available'] as const;
export const ROLES = { user: 'USER', admin: 'ADMIN' } as const;
export const EMAIL_STATUS = {
  pending: 'PENDING',
  processing: 'PROCESSING',
  sent: 'SENT',
  failed: 'FAILED',
} as const;

export const LIMITS = {
  nameMin: 2,
  name: 80,
  email: 254,
  passwordMin: 15,
  passwordBytes: 72,
  title: 160,
  author: 120,
  description: 3000,
  copies: 1000,
  quantity: 99,
  cartLines: 50,
  search: 100,
  page: 10000,
  pageSize: 50,
  maxOffset: 100_000,
  coverBytes: 5 * 1024 * 1024,
  coverPixelsPerSide: 4096,
  defaultPageSize: 10,
} as const;

export const PASSWORD_MESSAGES = {
  minimum: 'Use at least ' + LIMITS.passwordMin + ' characters.',
  maximum: 'Use no more than ' + LIMITS.passwordBytes + ' UTF-8 bytes.',
  required: 'Enter your password.',
} as const;

export function meetsPasswordMinimum(password: string): boolean {
  return Array.from(password).length >= LIMITS.passwordMin;
}

export type Category = (typeof CATEGORIES)[number];
export type BookFormat = (typeof FORMATS)[number];
export type Role = (typeof ROLES)[keyof typeof ROLES];
export type EmailStatus = (typeof EMAIL_STATUS)[keyof typeof EMAIL_STATUS];

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface BookVariant {
  format: BookFormat;
  totalCopies: number;
  availableCopies: number;
}
export interface BookDto {
  id: string;
  title: string;
  author: string;
  description: string;
  category: Category;
  coverUrl: string;
  formats: BookVariant[];
}
export interface CartItemInput {
  bookId: string;
  format: BookFormat;
  quantity: number;
}

export function itemKey(
  item: Pick<CartItemInput, 'bookId' | 'format'>,
): string {
  return item.bookId + ':' + item.format;
}

export interface CartItemDto extends CartItemInput {
  title: string;
  coverUrl: string | null;
  availableCopies: number;
  unitFeeMinor: number;
  lineTotalMinor: number;
  isAvailable: boolean;
}
export interface CartDto {
  version: number;
  items: CartItemDto[];
  totalQuantity: number;
  totalFeeMinor: number;
  currency: string;
  rentalDays: number;
}
export interface OrderItemDto extends CartItemInput {
  title: string;
  unitFeeMinor: number;
  lineTotalMinor: number;
}
export interface OrderDto {
  id: string;
  items: OrderItemDto[];
  totalFeeMinor: number;
  currency: string;
  orderDate: string;
  dueDate: string;
  emailStatus: EmailStatus;
}
export interface Pagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}
export interface PaginatedResponse<T> extends SuccessResponse<T[]> {
  meta: Pagination;
}
export interface ErrorDetail {
  field: string;
  message: string;
}
export function formatMoney(minor: number, currency: string): string {
  const formatter = new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(minor / 10 ** digits);
}
