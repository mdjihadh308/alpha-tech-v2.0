import { IPaymentProvider, PAYMENT_METHODS, PaymentMethodCode } from '../types.ts';
import { CodPaymentProvider } from './codProvider.ts';
import { ManualBankPaymentProvider } from './manualBankProvider.ts';
import { BkashPaymentProvider } from './bkashProvider.ts';
import { NagadPaymentProvider } from './nagadProvider.ts';
import { SslcommerzPaymentProvider } from './sslcommerzProvider.ts';

const providers = new Map<PaymentMethodCode, IPaymentProvider>([
  ['COD', new CodPaymentProvider()],
  ['MANUAL_BANK', new ManualBankPaymentProvider()],
  ['bKash', new BkashPaymentProvider()],
  ['Nagad', new NagadPaymentProvider()],
  ['SSLCommerz', new SslcommerzPaymentProvider()],
]);

export function resolvePaymentMethodCode(raw: string): PaymentMethodCode | null {
  const trimmed = raw.trim();
  const exact = PAYMENT_METHODS.find((m) => m.toLowerCase() === trimmed.toLowerCase());
  return exact || null;
}

export function getPaymentProvider(method: PaymentMethodCode): IPaymentProvider {
  const provider = providers.get(method);
  if (!provider) {
    throw new Error(`Unsupported payment provider: ${method}`);
  }
  return provider;
}

export function getAllPaymentProviders(): IPaymentProvider[] {
  return Array.from(providers.values());
}
