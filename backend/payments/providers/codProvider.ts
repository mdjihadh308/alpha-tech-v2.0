import crypto from 'node:crypto';
import {
  CreatePaymentInput,
  CreatePaymentResult,
  IPaymentProvider,
  RefundPaymentInput,
  RefundPaymentResult,
  VerifyPaymentInput,
  VerifyPaymentResult,
  WebhookHandleInput,
  WebhookHandleResult,
} from '../types.ts';

export class CodPaymentProvider implements IPaymentProvider {
  readonly code = 'COD' as const;
  readonly displayName = 'Cash on Delivery';
  readonly mode = 'offline' as const;

  isConfigured(): boolean {
    return true;
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return {
      status: 'PENDING',
      gatewayConnected: false,
      externalTrxId: null,
      notes: 'Cash on Delivery selected. Payment pending collection upon delivery.',
      rawResponse: {
        provider: 'COD',
        stage: 'initialized_cod',
        amount: input.amount,
        currency: input.currency,
        createdAt: new Date().toISOString(),
      },
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const trxRef = input.trxId?.trim() || `COD-${input.orderNumber}`;
    return {
      verified: true,
      status: 'PAID',
      gatewayConnected: false,
      externalTrxId: trxRef,
      message: 'Cash on Delivery settlement recorded by administrator.',
      rawResponse: {
        provider: 'COD',
        verificationMode: 'cod_settlement',
        verifiedBy: input.actor.userId,
        verifiedAt: new Date().toISOString(),
        amount: input.amount,
      },
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const newRefunded = input.alreadyRefunded + input.amount;
    const isFull = Math.abs(newRefunded - input.originalAmount) < 0.01;
    const refundRef = input.refundReference?.trim() || `REF-COD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    return {
      accepted: true,
      refundStatus: 'PROCESSED',
      nextPaymentStatus: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundReference: refundRef,
      gatewayRefundExecuted: false,
      rawResponse: {
        provider: 'COD',
        refundMode: 'offline_cash_or_bank_disbursement',
        amount: input.amount,
        reason: input.reason,
        processedBy: input.actor.userId,
        processedAt: new Date().toISOString(),
      },
    };
  }

  async handleWebhook(_input: WebhookHandleInput): Promise<WebhookHandleResult> {
    return {
      gatewayConnected: false,
      accepted: false,
      signatureValid: false,
      status: 'REJECTED',
      message: 'Cash on Delivery does not support inbound gateway webhooks.',
    };
  }
}
