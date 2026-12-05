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
 * Future SSLCommerz Payment Gateway adapter interface.
 * Operates strictly in disconnected mode until Store ID/Password & IPN validation are wired.
 */
export class SslcommerzPaymentProvider implements IPaymentProvider {
  readonly code = 'SSLCommerz' as const;
  readonly displayName = 'SSLCommerz';
  readonly mode = 'gateway_disconnected' as const;

  isConfigured(): boolean {
    return Boolean(process.env.SSLCOMMERZ_STORE_ID && process.env.SSLCOMMERZ_STORE_PASSWORD);
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return {
      status: 'PENDING',
      gatewayConnected: false,
      externalTrxId: input.trxId || null,
      notes: 'SSLCommerz gateway API is not connected yet. Payment remains PENDING.',
      rawResponse: {
        provider: 'SSLCommerz',
        gatewayConnected: false,
        stage: 'gateway_not_connected',
        amount: input.amount,
        currency: input.currency,
        message: 'SSLCommerz API integration is scheduled for a future phase.',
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
          message: 'A valid SSLCommerz bank/validation reference (min 4 characters) is required for manual confirmation.',
          httpStatus: 400,
          errorCode: 'MISSING_TRANSACTION_ID',
          rawResponse: { provider: 'SSLCommerz', gatewayConnected: false },
        };
      }
      return {
        verified: true,
        status: 'PAID',
        gatewayConnected: false,
        externalTrxId: input.trxId.trim(),
        message: 'SSLCommerz payment manually confirmed by administrator.',
        rawResponse: {
          provider: 'SSLCommerz',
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
      message: 'SSLCommerz gateway API is not connected yet. Payment stays PENDING until official gateway integration or admin manual confirmation.',
      httpStatus: 400,
      errorCode: 'GATEWAY_NOT_CONNECTED',
      rawResponse: {
        provider: 'SSLCommerz',
        gatewayConnected: false,
        stage: 'gateway_not_connected',
        checkedAt: new Date().toISOString(),
      },
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const newRefunded = input.alreadyRefunded + input.amount;
    const isFull = Math.abs(newRefunded - input.originalAmount) < 0.01;
    const refundRef = input.refundReference?.trim() || `REF-SSL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    return {
      accepted: true,
      refundStatus: 'PROCESSED',
      nextPaymentStatus: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundReference: refundRef,
      gatewayRefundExecuted: false,
      rawResponse: {
        provider: 'SSLCommerz',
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
      message: 'SSLCommerz IPN/webhook listener is not connected yet; payment state was not modified.',
    };
  }
}
