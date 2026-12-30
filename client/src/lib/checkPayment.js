// A check payment's requests: record it, read a photo of the check, and undo one a photo recorded (GATE_CHECK_PHOTO).
import { prepareCompletionPhoto } from './completion-photo';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function ask(invoiceId, path, body, failed) {
  const r = await fetch(`${API_BASE}/admin/invoices/${invoiceId}/${path}`, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('waves_admin_token')}` },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(answer.error || failed), { status: r.status });
  return answer;
}

export const checkPhotoOffered = (invoiceId) => ask(invoiceId, 'check-photo', null, 'off').then((answer) => answer.enabled === true, () => false);

// With GATE_CHECKOUT_TENDER_RECEIPT on, the server queues the receipt and records exactly the amount the sheet showed (a
// balance that moved since is refused). Gate off, sendReceipt: false stands. holdReceipt keeps that receipt back for Undo.
export const recordCheck = (invoiceId, { number, amount, holdReceipt = false }) => ask(invoiceId, 'record-payment', {
  method: 'check', note: null, reference: number || null, sendReceipt: false, checkoutTender: true, totalSeen: Number(amount || 0), ...(holdReceipt ? { holdReceipt } : {}),
}, 'Failed to record payment');

/** What a photo of the check says, and why the payment can't record itself (`problem`, null when it can). */
export async function readCheck(invoiceId, file, amount) {
  const photo = await prepareCompletionPhoto(file).catch(() => { throw new Error('That photo could not be used. Take it again.'); });
  const { number, amountCents } = await ask(invoiceId, 'check-photo', { photo: photo.data }, 'Couldn’t read the check.');
  const owed = Math.round(Number(amount || 0) * 100);
  const dollars = (cents) => `$${(cents / 100).toFixed(2)}`;
  if (!number) return { number: '', problem: 'Couldn’t read the check number.' };
  if (amountCents == null) return { number, problem: 'Couldn’t read the amount.' };
  if (amountCents !== owed) return { number, problem: `The check says ${dollars(amountCents)}. The invoice is ${dollars(owed)}.` };
  return { number, problem: null };
}

/** The payment on the invoice when it can be undone, else null. */
export const undoableCheck = (invoiceId) => ask(invoiceId, 'undo-payment', null, 'off').then((answer) => (answer.eligible ? answer.payment.id : null), () => null);
export const undoCheck = (invoiceId, paymentId) => ask(invoiceId, 'undo-payment', { paymentId, reason: 'Undone on the Check payment screen' }, 'The payment was not undone.');
