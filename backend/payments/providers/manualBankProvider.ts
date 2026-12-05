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

export class ManualBankPaymentProvider implements IPaymentProvider {
  readonly code = 'MANUAL_BANK' as const;
  readonly displayName = 'Manual Bank Transfer';
  readonly mode = 'manual' as const;

  isConfigured(): boolean {
    return true;
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    return {
      status: 'PENDING',
      gatewayConnected: false,
      externalTrxId: input.trxId || null,
      notes: 'Manual bank transfer submitted. Awaiting admin verification of reference and transfer proof.',
      rawResponse: {
        provider: 'MANUAL_BANK',
        stage: 'pending_manual_review',
        bankName: input.bankName || null,
        senderAccount: input.senderAccount || null,
        trxId: input.trxId || null,
        amount: input.amount,
        currency: input.currency,
        submittedAt: new Date().toISOString(),
      },
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    if (!input.manualConfirmed) {
      return {
        verified: false,
        status: 'PENDING',
        gatewayConnected: false,
        externalTrxId: input.trxId || null,
        message: 'Manual bank transfer requires explicit administrator approval after inspecting bank statement/proof.',
        httpStatus: 400,
        errorCode: 'MANUAL_CONFIRMATION_REQUIRED',
        rawResponse: {
          provider: 'MANUAL_BANK',
          stage: 'awaiting_admin_approval',
        },
      };
    }

    return {
      verified: true,
      status: 'PAID',
      gatewayConnected: false,
      externalTrxId: input.trxId || null,
      message: 'Manual bank transfer approved by administrator.',
      rawResponse: {
        provider: 'MANUAL_BANK',
        verificationMode: 'admin_manual_approval',
        verifiedBy: input.actor.userId,
        verifiedAt: new Date().toISOString(),
        amount: input.amount,
      },
    };
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentResult> {
    const newRefunded = input.alreadyRefunded + input.amount;
    const isFull = Math.abs(newRefunded - input.originalAmount) < 0.01;
    const refundRef = input.refundReference?.trim() || `REF-BANK-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    return {
      accepted: true,
      refundStatus: 'PROCESSED',
      nextPaymentStatus: isFull ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      refundReference: refundRef,
      gatewayRefundExecuted: false,
      rawResponse: {
        provider: 'MANUAL_BANK',
        refundMode: 'manual_bank_disbursement',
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
      message: 'Manual bank transfer does not accept automated webhooks.',
    };
  }
}
