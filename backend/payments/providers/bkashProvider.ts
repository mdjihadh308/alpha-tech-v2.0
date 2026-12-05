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

/**
 * Future bKash Tokenized Checkout API adapter interface.
 * Intentionally operates in disconnected mode until real merchant credentials & API client are wired.
 */
export class BkashPaymentProvider implements IPaymentProvider {
  readonly code = 'bKash' as const;
  readonly displayName = 'bKash';
  readonly mode = 'gateway_disconnected' as const;

  isConfigured(): boolean {
    return Boolean(
      process.env.BKASH_BASE_URL &&
      process.env.BKASH_APP_KEY &&
      process.env.BKASH_APP_SECRET &&
      process.env.BKASH_USERNAME &&
      process.env.BKASH_PASSWORD
    );
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return {
      status: 'PENDING',
      gatewayConnected: false,
      externalTrxId: input.trxId || null,
      notes: 'bKash gateway API is not connected yet. Payment remains PENDING until verified.',
      rawResponse: {
        provider: 'bKash',
        gatewayConnected: false,
        stage: 'gateway_not_connected',
        senderNumber: input.senderNumber || null,
        trxId: input.trxId || null,
        amount: input.amount,
        currency: input.currency,
        message: 'bKash API integration is scheduled for a future phase.',
        recordedAt: new Date().toISOString(),
      },
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    if (input.verificationMode === 'manual' && input.manualConfirmed) {
      if (!input.trxId || input.trxId.trim().length < 4) {
        return {
          verified: false,
          status: 'PENDING',
          gatewayConnected: false,
          externalTrxId: input.trxId || null,
          message: 'A valid bKash transaction ID (min 4 characters) is required for manual confirmation.',
          httpStatus: 400,
          errorCode: 'MISSING_TRANSACTION_ID',
          rawResponse: { provider: 'bKash', gatewayConnected: false },
        };
      }
      return {
        verified: true,
        status: 'PAID',
        gatewayConnected: false,
        externalTrxId: input.trxId.trim(),
        message: 'bKash payment manually verified by administrator.',
        rawResponse: {
          provider: 'bKash',
          gatewayConnected: false,
          verificationMode: 'admin_manual_verification',
          verifiedBy: input.actor.userId,
          verifiedAt: new Date().toISOString(),
          amount: input.amount,
        },
      };
    }

    return {
      verified: false,
      status: 'PENDING',
      gatewayConnected: false,
      externalTrxId: input.trxId || null,
      message: 'bKash gateway API is not connected yet. Payment stays PENDING until official gateway integration or admin manual verification.',
      httpStatus: 400,
      errorCode: 'GATEWAY_NOT_CONNECTED',
      rawResponse: {
        provider: 'bKash',
        gatewayConnected: false,
        stage: 'gateway_not_connected',
        checkedAt: new Date().toISOString(),
      },
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const newRefunded = input.alreadyRefunded + input.amount;
    const isFull = Math.abs(newRefunded - input.originalAmount) < 0.01;
    const refundRef = input.refundReference?.trim() || `REF-BKS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    return {
      accepted: true,
      refundStatus: 'PROCESSED',
      nextPaymentStatus: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundReference: refundRef,
      gatewayRefundExecuted: false,
      rawResponse: {
        provider: 'bKash',
        gatewayConnected: false,
        refundMode: 'manual_ledger_refund',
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
      status: 'UNCONFIGURED',
      message: 'bKash gateway webhook verification is not connected yet; payment state was not modified.',
    };
  }
}
