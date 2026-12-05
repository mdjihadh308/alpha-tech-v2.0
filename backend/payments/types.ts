export const PAYMENT_METHODS = ['COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz'] as const;
export type PaymentMethodCode = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'PENDING',
  'PROCESSING',
  'PAID',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type PaymentMethodMode = 'offline' | 'manual' | 'gateway_disconnected' | 'gateway_live';

export interface PaymentActor {
  userId: string | null;
  email?: string | null;
  roles: string[];
  ipAddress?: string | null;
}

export interface PaymentMethodConfigRecord {
  code: PaymentMethodCode;
  name: string;
  name_bn?: string | null;
  description?: string | null;
  enabled: boolean;
  mode: PaymentMethodMode;
  instructions?: string | null;
  account_details_json: Record<string, any> | null;
  display_order: number;
  gateway_connected: boolean;
}

export interface CreatePaymentInput {
  orderId: string;
  orderNumber: string;
  amount: number;
  currency: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  senderNumber?: string | null;
  bankName?: string | null;
  senderAccount?: string | null;
  trxId?: string | null;
  idempotencyKey?: string | null;
}

export interface CreatePaymentResult {
  status: PaymentStatus;
  gatewayConnected: boolean;
  externalTrxId: string | null;
  notes: string;
  rawResponse: Record<string, any>;
}

export interface VerifyPaymentInput {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  amount: number;
  trxId?: string | null;
  notes?: string | null;
  verificationMode?: 'gateway' | 'manual';
  manualConfirmed?: boolean;
  actor: PaymentActor;
}

export interface VerifyPaymentResult {
  verified: boolean;
  status: PaymentStatus;
  gatewayConnected: boolean;
  externalTrxId: string | null;
  message: string;
  rawResponse: Record<string, any>;
  httpStatus?: number;
  errorCode?: string;
}

export interface RefundPaymentInput {
  paymentId: string;
  orderId: string;
  amount: number;
  alreadyRefunded: number;
  originalAmount: number;
  reason: string;
  refundReference?: string | null;
  actor: PaymentActor;
}

export interface RefundPaymentResult {
  accepted: boolean;
  refundStatus: 'PROCESSED' | 'PENDING' | 'FAILED';
  nextPaymentStatus: 'REFUNDED' | 'PARTIALLY_REFUNDED';
  refundReference: string;
  gatewayRefundExecuted: boolean;
  rawResponse: Record<string, any>;
}

export interface WebhookHandleInput {
  provider: string;
  eventId: string;
  headers: Record<string, string | string[] | undefined>;
  rawBody?: string;
  payload: Record<string, any>;
}

export interface WebhookHandleResult {
  gatewayConnected: boolean;
  accepted: boolean;
  signatureValid: boolean;
  status: 'PROCESSED' | 'REJECTED' | 'UNCONFIGURED';
  targetPaymentId?: string | null;
  targetOrderId?: string | null;
  newPaymentStatus?: PaymentStatus;
  externalTrxId?: string | null;
  message: string;
}

export interface IPaymentProvider {
  readonly code: PaymentMethodCode;
  readonly displayName: string;
  readonly mode: PaymentMethodMode;

  isConfigured(): boolean;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult>;
  refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult>;
  handleWebhook(input: WebhookHandleInput): Promise<WebhookHandleResult>;
}

export function normalizePaymentStatus(raw: unknown): PaymentStatus {
  const s = String(raw || '').trim().toUpperCase();
  if (s === 'UNPAID' || s === '') return 'PENDING';
  if ((PAYMENT_STATUSES as readonly string[]).includes(s)) {
    return s as PaymentStatus;
  }
  return 'PENDING';
}

export const ALLOWED_PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ['PROCESSING', 'PAID', 'FAILED', 'CANCELLED'],
  PROCESSING: ['PAID', 'FAILED', 'CANCELLED'],
  PAID: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  PARTIALLY_REFUNDED: ['PARTIALLY_REFUNDED', 'REFUNDED'],
  FAILED: ['PENDING', 'CANCELLED'],
  CANCELLED: [],
  REFUNDED: [],
};
