// The link inside a Zelle QR code. A bank app reads who to pay from it; Zelle has no field for an amount or a memo.
export function zelleQrLink(recipient) {
  const token = recipient.includes('@') ? recipient.trim() : recipient.replace(/\D/g, '').slice(-10);
  const data = btoa(JSON.stringify({ name: 'WAVES PEST CONTROL', action: 'payment', token }));
  return `https://enroll.zellepay.com/qr-codes?data=${encodeURIComponent(data)}`;
}
