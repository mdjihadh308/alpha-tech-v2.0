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
 * Future Nagad Online Payment API adapter interface.
 * Operates strictly in disconnected mode until merchant keys & live integration are enabled.
 */
export class NagadPaymentProvider implements IPaymentProvider {
  readonly code = 'Nagad' as const;
  readonly displayName = 'Nagad';
  readonly mode = 'gateway_disconnected' as const;

  isConfigured(): boolean {
    return Boolean(
      process.env.NAGAD_BASE_URL &&
      process.env.NAGAD_MERCHANT_ID &&
      process.env.NAGAD_PUBLIC_KEY &&
      process.env.NAGAD_PRIVATE_KEY
    );
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return {
      status: 'PENDING',
      gatewayConnected: false,
      externalTrxId: input.trxId || null,
      notes: 'Nagad gateway API is not connected yet. Payment remains PENDING until verified.',
      rawResponse: {
        provider: 'Nagad',
        gatewayConnected: false,
        stage: 'gateway_not_connected',
        senderNumber: input.senderNumber || null,
        trxId: input.trxId || null,
        amount: input.amount,
        currency: input.currency,
        message: 'Nagad API integration is scheduled for a future phase.',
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
          message: 'A valid Nagad transaction ID (min 4 characters) is required for manual confirmation.',
          httpStatus: 400,
          errorCode: 'MISSING_TRANSACTION_ID',
          rawResponse: { provider: 'Nagad', gatewayConnected: false },
        };
      }
      return {
        verified: true,
        status: 'PAID',
        gatewayConnected: false,
        externalTrxId: input.trxId.trim(),
        message: 'Nagad payment manually verified by administrator.',
        rawResponse: {
          provider: 'Nagad',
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
      message: 'Nagad gateway API is not connected yet. Payment stays PENDING until official gateway integration or admin manual verification.',
      httpStatus: 400,
      errorCode: 'GATEWAY_NOT_CONNECTED',
      rawResponse: {
        provider: 'Nagad',
        gatewayConnected: false,
        stage: 'gateway_not_connected',
        checkedAt: new Date().toISOString(),
      },
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const newRefunded = input.alreadyRefunded + input.amount;
    const isFull = Math.abs(newRefunded - input.originalAmount) < 0.01;
    const refundRef = input.refundReference?.trim() || `REF-NGD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    return {
      accepted: true,
      refundStatus: 'PROCESSED',
      nextPaymentStatus: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundReference: refundRef,
      gatewayRefundExecuted: false,
      rawResponse: {
        provider: 'Nagad',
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
      message: 'Nagad gateway webhook verification is not connected yet; payment state was not modified.',
    };
  }
}
