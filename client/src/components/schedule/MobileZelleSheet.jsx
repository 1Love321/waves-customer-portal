// admin-ui-standard: v1
// Zelle at the visit: a code the customer scans with their bank's app, or our number to type. Nothing is recorded here: the
// invoice stays open until the money reaches the bank, and the bank feed then matches it by the invoice number in the memo.
// The server answers what the pay page would (GET /admin/invoices/:id/zelle), so both offer Zelle on the same invoices.
import { useCallback, useEffect, useState } from 'react';
import WavesQr, { makeWavesQr } from '../WavesQr';
import useModalFocus from '../../hooks/useModalFocus';
import { formatPhone } from '../../lib/formatPhone';
import { zelleQrLink } from '../../lib/zelleQrLink';
import { Button } from '../ui/Button';
import { PaymentSheet, PaymentTotal } from './PaymentSheet';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

async function readZelle(invoiceId) {
  const r = await fetch(`${API_BASE}/admin/invoices/${encodeURIComponent(invoiceId)}/zelle`, {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${localStorage.getItem('waves_admin_token')}` },
  });
  if (!r.ok) throw new Error('zelle read failed');
  const zelle = await r.json();
  if (!zelle.available) return { phase: 'none' };
  return { phase: 'ready', ...zelle, src: await makeWavesQr(zelleQrLink(zelle.recipient)) };
}

function useZelle(invoiceId) {
  const [state, setState] = useState({ phase: 'loading' });
  const load = useCallback(() => {
    setState({ phase: 'loading' });
    readZelle(invoiceId).then(setState, () => setState({ phase: 'failed' }));
  }, [invoiceId]);
  useEffect(() => { load(); }, [load]);
  return { state, load };
}

function CopyButton({ label, value, ...props }) {
  const [said, setSaid] = useState(null);
  const copy = () => navigator.clipboard.writeText(value).then(() => setSaid('Copied'), () => setSaid('Copy failed'));
  return <Button density="touch" className="w-full !min-h-12" onClick={copy} {...props}><span aria-live="polite">{said || label}</span></Button>;
}

function ZelleCode({ zelle, invoiceToken }) {
  const number = formatPhone(zelle.recipient);
  return (
    <>
      <PaymentTotal amount={`$${Number(zelle.amountDue).toFixed(2)}`} />
      <div className="visit-sheet-panel p-4 text-center space-y-3">
        <WavesQr src={zelle.src} label="Pay with Zelle" />
        <div className="text-18 font-semibold">{number}</div>
        <div className="text-16 visit-sheet-muted">Memo: invoice {zelle.invoiceNumber}</div>
      </div>
      <CopyButton label={zelle.recipient.includes('@') ? 'Copy email' : 'Copy number'} value={number} />
      {invoiceToken && <CopyButton label="Copy payment link" variant="ghost" className="visit-sheet-panel w-full !min-h-12" value={new URL(`/pay/${invoiceToken}`, window.location.origin).href} />}
    </>
  );
}

export default function MobileZelleSheet({ desktopVisible = false, stackedOverSheet = false, invoiceId, invoiceToken, onClose }) {
  const { state, load } = useZelle(invoiceId);
  const dialogRef = useModalFocus(true, () => onClose?.());
  return (
    <PaymentSheet ref={dialogRef} title="Zelle" back onClose={onClose} desktopVisible={desktopVisible} stackedOverSheet={stackedOverSheet}>
      {state.phase === 'loading' && <div role="status" className="text-center text-16 visit-sheet-muted">Loading…</div>}
      {state.phase === 'none' && <div role="alert" className="text-center text-16 text-alert-fg">This invoice can’t be paid by Zelle right now.</div>}
      {state.phase === 'failed' && (
        <>
          <div role="alert" className="text-center text-16 text-alert-fg">The Zelle code did not load.</div>
          <Button density="touch" className="w-full !min-h-12" onClick={load}>Retry</Button>
        </>
      )}
      {state.phase === 'ready' && <ZelleCode zelle={state} invoiceToken={invoiceToken} />}
    </PaymentSheet>
  );
}
