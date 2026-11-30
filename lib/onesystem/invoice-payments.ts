import { z } from 'zod';
import type { Invoice, InvoicePayment } from '@/lib/db/types';
import { invoiceBalance, invoiceStatus } from '@/lib/onesystem/invoices';

export const paymentMethods = ['Bank transfer', 'DuitNow', 'Cash', 'Card', 'Cheque', 'Other'] as const;
export const paymentSlipBucket = 'invoice-payment-slips';
export function paymentToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
export const paymentSchema = z.object({
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Enter a payment amount with up to two decimal places.').transform(Number).refine(n => n > 0 && n <= 99_999_999.99, 'Payment must be greater than zero.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter the payment date.').refine(value => {
    const d = new Date(value + 'T00:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }, 'Enter a valid payment date.'),
  method: z.enum(paymentMethods),
  reference: z.string().trim().max(200), notes: z.string().trim().max(2000)
});
export function paymentSlipError(file: Pick<File, 'size' | 'type' | 'name'>) {
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.type)) return 'Choose a JPG, PNG, WebP image or PDF payment slip.';
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) return 'Choose a non-empty payment slip up to 10 MB.';
  if (file.name.length > 255) return 'Shorten the payment slip filename to 255 characters or fewer.';
  return '';
}
export function receivedAmount(invoice: Invoice) {
  if (!['Issued', 'Overdue', 'Paid'].includes(invoiceStatus(invoice))) return 0;
  return Math.max(0, Math.round(Number(invoice.amount) * 100) - Math.round(invoiceBalance(invoice) * 100)) / 100;
}
export function openingReceivedAmount(invoice: Invoice, payments: InvoicePayment[]) {
  return Math.max(0, Math.round(receivedAmount(invoice) * 100) - payments.reduce((sum, p) => sum + Math.round(Number(p.amount) * 100), 0)) / 100;
}
