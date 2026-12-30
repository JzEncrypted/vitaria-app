import React, { useCallback, useEffect, useMemo, useState } from 'react';

type Props = { token: string | null; role: string; onDone: () => void };
type Row = Record<string, unknown>;
type CartLine = { medicine: Row; quantity: number };
type Sale = Row;
type PaymentMethod = 'cash' | 'card' | 'qris' | 'bank_transfer';

const field = 'mt-1 w-full min-w-0 rounded-xl border border-[#DDE5DC] bg-white px-3 py-2.5 text-base text-[#26382B] outline-none transition focus:border-[#6D8B70] focus:ring-2 focus:ring-[#6D8B70]/15';
const button = 'inline-flex min-h-11 items-center justify-center rounded-xl bg-[#315B43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#264936] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-[#DDE5DC] bg-white px-3 py-2 text-sm font-semibold text-[#315B43] transition hover:bg-[#F4F7F2] disabled:opacity-50';
const card = 'rounded-2xl border border-[#E5EAE3] bg-white p-4 shadow-[0_4px_18px_rgba(38,56,43,.04)] sm:p-5';

function rowsFrom(payload: unknown): Row[] {
  if (Array.isArray(payload)) return payload.filter((item): item is Row => !!item && typeof item === 'object');
  if (!payload || typeof payload !== 'object') return [];
  const object = payload as Row;
  for (const key of ['data', 'items', 'medicines']) {
    if (Array.isArray(object[key])) return (object[key] as unknown[]).filter((item): item is Row => !!item && typeof item === 'object');
  }
  if (object.data && typeof object.data === 'object') return rowsFrom(object.data);
  return [];
}
function idOf(row: Row): string { return String(row.id ?? row._id ?? row.medicineId ?? ''); }
function money(value: number): string { return `Rp${Math.max(0, value).toLocaleString('id-ID')}`; }
function messageOf(payload: Row, status?: number): string {
  const message = payload.message ?? payload.error ?? payload.details;
  if (typeof message === 'string' && message.trim()) return message;
  if (Array.isArray(message)) return message.map(String).join(', ');
  return status ? `Permintaan gagal (HTTP ${status}).` : 'Tidak dapat terhubung ke server.';
}
function saleFrom(payload: Row): Sale {
  const data = payload.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) return data as Sale;
  return payload;
}

export const BackofficePosPanel: React.FC<Props> = ({ token, role, onDone }) => {
  const [medicines, setMedicines] = useState<Row[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [discountInput, setDiscountInput] = useState('0');
  const [prescriptionId, setPrescriptionId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sale, setSale] = useState<Sale | null>(null);

  const headers = useCallback((): Record<string, string> => ({
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }), [token]);

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/medicines', { headers: headers() });
      const payload = await response.json().catch(() => ({})) as Row;
      if (!response.ok || payload.success === false) throw new Error(messageOf(payload, response.status));
      setMedicines(rowsFrom(payload));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat memuat katalog obat.');
    } finally { setLoading(false); }
  }, [headers]);

  useEffect(() => { void refresh(); }, [refresh]);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return medicines;
    return medicines.filter((medicine) => [medicine.name, medicine.genericName, medicine.category, medicine.strength]
      .some((value) => String(value ?? '').toLocaleLowerCase().includes(query)));
  }, [medicines, search]);
  const subtotal = useMemo(() => cart.reduce((sum, line) => sum + Number(line.medicine.sellingPrice ?? line.medicine.price ?? 0) * line.quantity, 0), [cart]);
  const discount = Math.min(subtotal, Math.max(0, Number(discountInput) || 0));
  const needsPrescription = cart.some((line) => Boolean(line.medicine.requiresPrescription));

  const addMedicine = (medicine: Row) => {
    const id = idOf(medicine);
    if (!id || Number(medicine.totalStock ?? 0) <= 0) return;
    setCart((current) => {
      const existing = current.find((line) => idOf(line.medicine) === id);
      if (!existing) return [...current, { medicine, quantity: 1 }];
      return current.map((line) => line === existing
        ? { ...line, quantity: Math.min(line.quantity + 1, Number(medicine.totalStock ?? 0)) }
        : line);
    });
    setSale(null); setError('');
  };
  const changeQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) setCart((current) => current.filter((line) => idOf(line.medicine) !== id));
    else setCart((current) => current.map((line) => line.medicine && idOf(line.medicine) === id
      ? { ...line, quantity: Math.min(quantity, Number(line.medicine.totalStock ?? 0)) } : line));
    setSale(null);
  };

  const submitSale = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    if (!cart.length) { setError('Tambahkan setidaknya satu obat ke keranjang.'); return; }
    if (needsPrescription && !prescriptionId.trim()) { setError('Masukkan ID resep yang telah disetujui untuk obat yang memerlukan resep.'); return; }
    const discountAmount = Number(discountInput);
    if (!Number.isFinite(discountAmount) || discountAmount < 0 || discountAmount > subtotal) { setError('Diskon harus berupa angka antara 0 dan subtotal.'); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/pos/sales', {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map(({ medicine, quantity }) => ({ medicineId: idOf(medicine), quantity })),
          paymentMethod,
          discount: discountAmount,
          ...(needsPrescription ? { prescriptionId: prescriptionId.trim() } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({})) as Row;
      if (!response.ok || payload.success === false) throw new Error(messageOf(payload, response.status));
      setSale(saleFrom(payload));
      setCart([]); setPrescriptionId(''); setDiscountInput('0');
      await refresh();
      onDone();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat menyelesaikan penjualan.');
    } finally { setBusy(false); }
  };

  const newSale = () => { setSale(null); setCart([]); setPrescriptionId(''); setDiscountInput('0'); };
  const invoice = sale && String(sale.invoiceNumber ?? sale.invoice ?? sale.saleNumber ?? sale.id ?? sale._id ?? '');
  const total = sale && Number(sale.grandTotal ?? sale.total ?? sale.totalAmount ?? sale.amount ?? 0);

  return <section className="space-y-5">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-wider text-[#6D8B70]">Backoffice · {role || 'Staff'}</p><h1 className="text-2xl font-extrabold text-[#26382B]">Penjualan POS</h1><p className="mt-1 text-sm text-[#778477]">Cari obat, atur jumlah, lalu proses pembayaran di kasir.</p></div>
      <button type="button" className={secondaryButton} onClick={() => void refresh()} disabled={loading || busy}>Muat ulang katalog</button>
    </header>

    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
    {sale && <div role="status" className="rounded-2xl border border-green-200 bg-green-50 p-5 text-green-900">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-bold uppercase tracking-wider text-green-700">Penjualan berhasil</p><h2 className="mt-1 text-xl font-extrabold">Invoice {invoice || '—'}</h2><p className="mt-1 text-sm">Total pembayaran: <strong>{money(Number(total))}</strong></p></div><button type="button" className={button} onClick={newSale}>Transaksi baru</button></div>
    </div>}

    {!sale && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)]">
      <div className={`${card} space-y-4`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-bold text-[#26382B]">Pilih obat</h2><p className="text-xs text-[#778477]">{filtered.length} obat ditemukan</p></div><input className={`${field} mt-0 sm:max-w-sm`} aria-label="Cari obat" placeholder="Cari nama atau generik…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        {loading ? <p className="py-8 text-center text-sm text-[#778477]">Memuat katalog…</p> : filtered.length === 0 ? <p className="py-8 text-center text-sm text-[#778477]">{search ? 'Tidak ada obat yang cocok.' : 'Belum ada data obat.'}</p> : <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((medicine) => {
            const stock = Number(medicine.totalStock ?? 0);
            const price = Number(medicine.sellingPrice ?? medicine.price ?? 0);
            return <article key={idOf(medicine)} className="flex min-w-0 flex-col justify-between gap-3 rounded-xl border border-[#E5EAE3] p-4">
              <div className="min-w-0"><h3 className="break-words font-bold text-[#26382B]">{String(medicine.name ?? 'Tanpa nama')}</h3><p className="text-xs text-[#778477]">{[medicine.genericName, medicine.strength, medicine.dosageForm].filter(Boolean).map(String).join(' · ') || '—'}</p><p className="mt-2 text-sm font-semibold text-[#315B43]">{money(price)}</p><p className="text-xs text-[#778477]">Stok {stock} {String(medicine.unit ?? '')}{medicine.requiresPrescription ? ' · Perlu resep' : ''}</p></div>
              <button type="button" className={`${secondaryButton} w-full`} disabled={stock <= 0 || busy} onClick={() => addMedicine(medicine)}>{stock <= 0 ? 'Stok habis' : 'Tambah ke keranjang'}</button>
            </article>;
          })}
        </div>}
      </div>

      <form onSubmit={submitSale} className={`${card} space-y-4 lg:sticky lg:top-4`}>
        <div><h2 className="text-lg font-bold text-[#26382B]">Keranjang</h2><p className="text-xs text-[#778477]">{cart.reduce((sum, line) => sum + line.quantity, 0)} item</p></div>
        {!cart.length ? <p className="rounded-xl bg-[#F7F9F5] px-3 py-5 text-center text-sm text-[#778477]">Keranjang masih kosong.</p> : <ul className="max-h-72 space-y-3 overflow-y-auto">
          {cart.map(({ medicine, quantity }) => {
            const id = idOf(medicine); const price = Number(medicine.sellingPrice ?? medicine.price ?? 0); const stock = Number(medicine.totalStock ?? 0);
            return <li key={id} className="flex items-center justify-between gap-2 border-b border-[#EEF1EC] pb-3"><div className="min-w-0"><p className="break-words text-sm font-semibold text-[#26382B]">{String(medicine.name ?? 'Obat')}</p><p className="text-xs text-[#778477]">{money(price)} · {money(price * quantity)}</p></div><div className="flex shrink-0 items-center gap-1"><button type="button" aria-label={`Kurangi ${String(medicine.name ?? 'obat')}`} className={secondaryButton} onClick={() => changeQuantity(id, quantity - 1)}>−</button><span className="min-w-7 text-center text-sm font-bold">{quantity}</span><button type="button" aria-label={`Tambah ${String(medicine.name ?? 'obat')}`} className={secondaryButton} disabled={quantity >= stock} onClick={() => changeQuantity(id, quantity + 1)}>+</button></div></li>;
          })}
        </ul>}
        <label className="block text-xs font-semibold text-[#425443]">Metode pembayaran<select className={field} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}><option value="cash">Tunai</option><option value="card">Kartu</option><option value="qris">QRIS</option><option value="bank_transfer">Transfer bank</option></select></label>
        <label className="block text-xs font-semibold text-[#425443]">Diskon (Rp)<input className={field} type="number" min="0" max={subtotal} step="1" inputMode="numeric" value={discountInput} onChange={(event) => setDiscountInput(event.target.value)} /></label>
        {needsPrescription && <label className="block text-xs font-semibold text-[#425443]">ID resep yang telah disetujui *<input className={field} value={prescriptionId} onChange={(event) => setPrescriptionId(event.target.value)} required placeholder="Masukkan ID resep yang sudah ada" /><span className="mt-1 block font-normal text-[#778477]">Masukkan ID resep yang sudah disetujui; resep tidak dibuat dari kasir.</span></label>}
        <div className="space-y-1 rounded-xl bg-[#F7F9F5] p-3 text-sm"><div className="flex justify-between gap-3 text-[#778477]"><span>Subtotal</span><span>{money(subtotal)}</span></div><div className="flex justify-between gap-3 text-[#778477]"><span>Diskon</span><span>−{money(discount)}</span></div><div className="flex justify-between gap-3 border-t border-[#E5EAE3] pt-2 font-bold text-[#26382B]"><span>Total</span><span>{money(subtotal - discount)}</span></div></div>
        <button type="submit" className={`${button} w-full`} disabled={busy || loading || cart.length === 0}>{busy ? 'Memproses…' : 'Proses penjualan'}</button>
      </form>
    </div>}
  </section>;
};

export default BackofficePosPanel;
