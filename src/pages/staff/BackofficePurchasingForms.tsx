import React, { useCallback, useEffect, useState } from 'react';

type Props = { token: string | null; role: string; onDone: () => void };
type Row = Record<string, unknown>;
type PurchaseItem = { medicineId: string; batchNumber: string; expiryDate: string; quantity: string; unitCost: string };

const field = 'mt-1 w-full rounded-xl border border-[#DDE5DC] bg-white px-3 py-2.5 text-sm text-[#26382B] outline-none transition focus:border-[#6D8B70] focus:ring-2 focus:ring-[#6D8B70]/15';
const button = 'rounded-xl bg-[#315B43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#264936] disabled:cursor-not-allowed disabled:opacity-50';
const card = 'rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-[0_4px_18px_rgba(38,56,43,.04)]';
const emptyItem = (): PurchaseItem => ({ medicineId: '', batchNumber: '', expiryDate: '', quantity: '', unitCost: '' });

function rowsFrom(payload: unknown, keys: string[]): Row[] {
  if (Array.isArray(payload)) return payload.filter((item): item is Row => !!item && typeof item === 'object');
  if (!payload || typeof payload !== 'object') return [];
  const object = payload as Row;
  for (const key of keys) {
    const value = object[key];
    if (Array.isArray(value)) return value.filter((item): item is Row => !!item && typeof item === 'object');
  }
  if (object.data && typeof object.data === 'object' && !Array.isArray(object.data)) return rowsFrom(object.data, keys);
  return [];
}

function recordId(row: Row): string { return String(row.id ?? row._id ?? ''); }
function label(row: Row): string { return String(row.name ?? row.medicineName ?? row.productName ?? row.title ?? 'Tanpa nama'); }

export const BackofficePurchasingForms: React.FC<Props> = ({ token, role, onDone }) => {
  const [tab, setTab] = useState<'suppliers' | 'purchase' | 'batch' | 'debts' | 'returns'>('suppliers');
  const [debts, setDebts] = useState<Row[]>([]);
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const [purchases, setPurchases] = useState<Row[]>([]);
  const [returnForm, setReturnForm] = useState({ purchaseId: '', itemId: '', quantity: '', reason: '' });
  const [suppliers, setSuppliers] = useState<Row[]>([]);
  const [medicines, setMedicines] = useState<Row[]>([]);
  const [choicesLoading, setChoicesLoading] = useState(true);
  const [choicesError, setChoicesError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [supplierEmail, setSupplierEmail] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierAddress, setSupplierAddress] = useState('');
  const [supplierEditing, setSupplierEditing] = useState('');
  const [purchaseSupplier, setPurchaseSupplier] = useState('');
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([emptyItem()]);
  const [batch, setBatch] = useState<PurchaseItem & { supplierId: string }>({ ...emptyItem(), supplierId: '' });

  const headers = useCallback((json = false): HeadersInit => ({ Accept: 'application/json', ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }), [token]);

  const refreshChoices = useCallback(async () => {
    setChoicesLoading(true);
    setChoicesError('');
    try {
      const [medicineResponse, supplierResponse] = await Promise.all([
        fetch('/api/medicines', { headers: headers() }),
        fetch('/api/suppliers', { headers: headers() }),
      ]);
      const [medicinePayload, supplierPayload] = await Promise.all([
        medicineResponse.json().catch(() => ({})), supplierResponse.json().catch(() => ({})),
      ]);
      if (!medicineResponse.ok || medicinePayload?.success === false) throw new Error(medicinePayload?.message || `Gagal memuat obat (HTTP ${medicineResponse.status}).`);
      if (!supplierResponse.ok || supplierPayload?.success === false) throw new Error(supplierPayload?.message || `Gagal memuat pemasok (HTTP ${supplierResponse.status}).`);
      setMedicines(rowsFrom(medicinePayload, ['data', 'items', 'medicines']));
      setSuppliers(rowsFrom(supplierPayload, ['data', 'items', 'suppliers']));
    } catch (cause) {
      setChoicesError(cause instanceof Error ? cause.message : 'Tidak dapat memuat pilihan data.');
    } finally { setChoicesLoading(false); }
  }, [headers]);

  const refreshDebts = useCallback(async () => { const [debtResponse,purchaseResponse]=await Promise.all([fetch('/api/supplier-debts',{headers:headers()}),fetch('/api/purchases',{headers:headers()})]);const [debtPayload,purchasePayload]=await Promise.all([debtResponse.json().catch(()=>({})),purchaseResponse.json().catch(()=>({}))]);if(!debtResponse.ok||debtPayload?.success===false)throw new Error(debtPayload?.message||'Gagal memuat utang pemasok.');if(!purchaseResponse.ok||purchasePayload?.success===false)throw new Error(purchasePayload?.message||'Gagal memuat pembelian.');setDebts(rowsFrom(debtPayload,['data']));setPurchases(rowsFrom(purchasePayload,['data'])); },[headers]);

  useEffect(() => { void refreshChoices(); void refreshDebts().catch(cause=>setError(cause instanceof Error?cause.message:'Gagal memuat utang.')); }, [refreshChoices, refreshDebts]);

  const request = async (path: string, method: string, body?: Row) => {
    const response = await fetch(path, { method, headers: headers(Boolean(body)), ...(body ? { body: JSON.stringify(body) } : {}) });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.success === false) throw new Error(payload?.message || `Permintaan gagal (HTTP ${response.status}).`);
    return payload;
  };

  const runAction = async (action: () => Promise<unknown>, message: string, refresh = true) => {
    setBusy(true); setError(''); setSuccess('');
    try {
      const payload = await action() as Row;
      if (refresh) { await refreshChoices(); await refreshDebts(); }
      setSuccess(String(payload?.message || message));
      onDone();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tidak dapat terhubung ke server.'); }
    finally { setBusy(false); }
  };

  const clearSupplierForm = () => {
    setSupplierEditing(''); setSupplierName(''); setSupplierContact('');
    setSupplierEmail(''); setSupplierPhone(''); setSupplierAddress('');
  };
  const editSupplier = (supplier: Row) => {
    setSupplierEditing(recordId(supplier));
    setSupplierName(String(supplier.name ?? '')); setSupplierContact(String(supplier.contactName ?? supplier.contactPerson ?? ''));
    setSupplierEmail(String(supplier.email ?? '')); setSupplierPhone(String(supplier.phone ?? ''));
    setSupplierAddress(String(supplier.address ?? '')); window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const submitSupplier = (event: React.FormEvent) => {
    event.preventDefault();
    const body = { name: supplierName.trim(), contactName: supplierContact.trim(), email: supplierEmail.trim(), phone: supplierPhone.trim(), address: supplierAddress.trim() };
    void runAction(async () => {
      const payload = await request(supplierEditing ? `/api/suppliers/${encodeURIComponent(supplierEditing)}` : '/api/suppliers', supplierEditing ? 'PUT' : 'POST', body);
      clearSupplierForm(); return payload;
    }, supplierEditing ? 'Perubahan pemasok berhasil disimpan.' : 'Pemasok berhasil ditambahkan.');
  };
  const archiveSupplier = (supplier: Row) => {
    const id = recordId(supplier);
    if (!id || !window.confirm(`Arsipkan pemasok “${label(supplier)}”?`)) return;
    void runAction(() => request(`/api/suppliers/${encodeURIComponent(id)}`, 'DELETE'), 'Pemasok berhasil diarsipkan.');
  };

  const updateItem = (index: number, key: keyof PurchaseItem, value: string) => setPurchaseItems((items) => items.map((item, i) => i === index ? { ...item, [key]: value } : item));
  const submitPurchase = (event: React.FormEvent) => {
    event.preventDefault();
    const items = purchaseItems.map((item) => ({ medicineId: item.medicineId, batchNumber: item.batchNumber.trim(), expiryDate: item.expiryDate, quantity: Number(item.quantity), unitCost: Number(item.unitCost) }));
    void runAction(async () => {
      const payload = await request('/api/purchases', 'POST', { supplierId: purchaseSupplier, items });
      setPurchaseSupplier(''); setPurchaseItems([emptyItem()]); return payload;
    }, 'Penerimaan pembelian berhasil dicatat.');
  };
  const submitBatch = (event: React.FormEvent) => {
    event.preventDefault();
    const body = { medicineId: batch.medicineId, supplierId: batch.supplierId || undefined, batchNumber: batch.batchNumber.trim(), expiryDate: batch.expiryDate, quantity: Number(batch.quantity), unitCost: Number(batch.unitCost) };
    void runAction(async () => {
      const payload = await request('/api/inventory/batches', 'POST', { ...body, purchasePrice: body.unitCost, notes: 'Penerimaan dari formulir back-office' });
      setBatch({ ...emptyItem(), supplierId: '' }); return payload;
    }, 'Batch persediaan berhasil ditambahkan.');
  };

  const medicineSelect = (value: string, onChange: (value: string) => void) => <select required value={value} onChange={(event) => onChange(event.target.value)} className={field}><option value="">Pilih obat…</option>{medicines.map((item, index) => <option key={recordId(item) || index} value={recordId(item)}>{label(item)}</option>)}</select>;
  const supplierSelect = (value: string, onChange: (value: string) => void, optional = false) => <select required={!optional} value={value} onChange={(event) => onChange(event.target.value)} className={field}><option value="">{optional ? 'Tanpa pemasok' : 'Pilih pemasok…'}</option>{suppliers.map((item, index) => <option key={recordId(item) || index} value={recordId(item)}>{label(item)}</option>)}</select>;
  const numericInput = (value: string, onChange: (value: string) => void, labelText: string, min = '1') => <label className="block text-sm font-semibold text-[#526054]">{labelText}<input required type="number" min={min} step="any" value={value} onChange={(event) => onChange(event.target.value)} className={field} /></label>;
  const commonBatchFields = (item: PurchaseItem, setItem: (next: PurchaseItem) => void) => <>
    <label className="block text-sm font-semibold text-[#526054]">Nomor batch<input required value={item.batchNumber} onChange={(event) => setItem({ ...item, batchNumber: event.target.value })} className={field} /></label>
    <label className="block text-sm font-semibold text-[#526054]">Tanggal kedaluwarsa<input required type="date" value={item.expiryDate} onChange={(event) => setItem({ ...item, expiryDate: event.target.value })} className={field} /></label>
    {numericInput(item.quantity, (value) => setItem({ ...item, quantity: value }), 'Jumlah')}
    {numericInput(item.unitCost, (value) => setItem({ ...item, unitCost: value }), 'Harga satuan', '0')}
  </>;

  return <div className="space-y-5">
    <div className="flex gap-2 overflow-x-auto rounded-2xl border border-[#E5EAE3] bg-white p-2" role="tablist" aria-label="Formulir pembelian">
      {([{ id: 'suppliers', text: 'Pemasok' }, { id: 'purchase', text: 'Penerimaan pembelian' }, { id: 'batch', text: 'Terima batch' }, { id: 'debts', text: 'Utang pemasok' }, { id: 'returns', text: 'Retur pembelian' }] as const).map((item) => <button key={item.id} role="tab" aria-selected={tab === item.id} onClick={() => { setTab(item.id); setError(''); setSuccess(''); }} className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === item.id ? 'bg-[#315B43] text-white' : 'text-[#536456] hover:bg-[#F5F8F3]'}`}>{item.text}</button>)}
    </div>
    {choicesError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><span>{choicesError}</span><button onClick={() => void refreshChoices()} className="font-semibold underline">Coba lagi</button></div>}
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
    {success && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{success}</div>}

    {tab === 'suppliers' && <div className="grid gap-5 xl:grid-cols-[minmax(0, .85fr)_minmax(0, 1.15fr)]">
      <form onSubmit={submitSupplier} className={`${card} space-y-4`}><div><h2 className="text-lg font-bold">{supplierEditing ? 'Ubah pemasok' : 'Tambah pemasok'}</h2><p className="mt-1 text-sm text-[#718074]">Kelola detail kontak pemasok apotek.</p></div>
        <label className="block text-sm font-semibold text-[#526054]">Nama pemasok<input required value={supplierName} onChange={(event) => setSupplierName(event.target.value)} className={field} /></label>
        <label className="block text-sm font-semibold text-[#526054]">Nama kontak<input value={supplierContact} onChange={(event) => setSupplierContact(event.target.value)} className={field} /></label>
        <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold text-[#526054]">Email<input type="email" value={supplierEmail} onChange={(event) => setSupplierEmail(event.target.value)} className={field} /></label><label className="block text-sm font-semibold text-[#526054]">Telepon<input value={supplierPhone} onChange={(event) => setSupplierPhone(event.target.value)} className={field} /></label></div>
        <label className="block text-sm font-semibold text-[#526054]">Alamat<textarea rows={3} value={supplierAddress} onChange={(event) => setSupplierAddress(event.target.value)} className={field} /></label>
        <div className="flex flex-wrap gap-2"><button disabled={busy} className={button}>{busy ? 'Menyimpan…' : supplierEditing ? 'Simpan perubahan' : 'Tambah pemasok'}</button>{supplierEditing && <button type="button" disabled={busy} onClick={clearSupplierForm} className="rounded-xl border border-[#DDE5DC] px-4 py-2.5 text-sm font-semibold text-[#526454]">Batal</button>}</div>
      </form>
      <section className={`${card} overflow-hidden !p-0`}><div className="flex items-center justify-between border-b border-[#EDF0EB] px-5 py-4"><div><h2 className="font-bold">Daftar pemasok</h2><p className="mt-1 text-xs text-[#829084]">{role ? `Akses: ${role}` : 'Pemasok terdaftar'}</p></div><button onClick={() => void refreshChoices()} disabled={choicesLoading} className="text-sm font-semibold text-[#315B43] disabled:opacity-50">{choicesLoading ? 'Memuat…' : 'Muat ulang'}</button></div>
        {choicesLoading ? <p className="p-8 text-center text-sm text-[#78877A]">Memuat pemasok…</p> : suppliers.length === 0 ? <p className="p-8 text-center text-sm text-[#829084]">Belum ada pemasok.</p> : <div className="divide-y divide-[#EDF0EB]">{suppliers.map((supplier, index) => <div key={recordId(supplier) || index} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="truncate font-semibold">{label(supplier)}</p><p className="mt-1 truncate text-xs text-[#718074]">{String(supplier.email || supplier.phone || supplier.contactName || 'Tidak ada informasi kontak')}</p></div><div className="flex gap-2"><button disabled={busy || !recordId(supplier)} onClick={() => editSupplier(supplier)} className="rounded-lg border border-[#DDE5DC] px-3 py-2 text-xs font-semibold text-[#526454] disabled:opacity-50">Ubah</button><button disabled={busy || !recordId(supplier)} onClick={() => archiveSupplier(supplier)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50">Arsipkan</button></div></div>)}</div>}
      </section>
    </div>}

    {tab === 'purchase' && <form onSubmit={submitPurchase} className={`${card} space-y-5`}><div><h2 className="text-lg font-bold">Penerimaan pembelian</h2><p className="mt-1 text-sm text-[#718074]">Catat barang masuk dari pemasok beserta rincian batch.</p></div>
      <label className="block max-w-xl text-sm font-semibold text-[#526054]">Pemasok{supplierSelect(purchaseSupplier, setPurchaseSupplier)}</label>
      {purchaseItems.map((item, index) => <fieldset key={index} className="rounded-xl border border-[#E8EDE6] p-4"><div className="mb-4 flex items-center justify-between"><legend className="font-semibold">Barang {index + 1}</legend>{purchaseItems.length > 1 && <button type="button" onClick={() => setPurchaseItems((items) => items.filter((_, i) => i !== index))} className="text-xs font-semibold text-red-700">Hapus</button>}</div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label className="block text-sm font-semibold text-[#526054]">Obat{medicineSelect(item.medicineId, (value) => updateItem(index, 'medicineId', value))}</label>{commonBatchFields(item, (next) => setPurchaseItems((items) => items.map((row, i) => i === index ? next : row)))}</div></fieldset>)}
      <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setPurchaseItems((items) => [...items, emptyItem()])} className="rounded-xl border border-[#DDE5DC] px-4 py-2.5 text-sm font-semibold text-[#385944]">+ Tambah barang</button><button disabled={busy || choicesLoading || medicines.length === 0 || suppliers.length === 0} className={button}>{busy ? 'Menyimpan…' : 'Simpan penerimaan'}</button></div>
      {(!choicesLoading && (!medicines.length || !suppliers.length)) && <p className="text-sm text-amber-800">Penerimaan memerlukan setidaknya satu obat dan pemasok yang berhasil dimuat.</p>}
    </form>}

    {tab === 'debts' && <section className={`${card} space-y-4`}><div className="flex items-center justify-between"><div><h2 className="text-lg font-bold">Utang pemasok</h2><p className="mt-1 text-sm text-[#718074]">Saldo dihitung dari total pembelian dikurangi pembayaran yang tercatat.</p></div><button type="button" onClick={() => void refreshDebts().catch(cause=>setError(cause.message))} className="text-sm font-semibold text-[#315B43]">Muat ulang</button></div>{debts.length===0?<p className="rounded-xl bg-[#F7F9F5] p-5 text-sm text-[#718074]">Belum ada pembelian yang tercatat.</p>:<div className="space-y-3">{debts.map((purchase,index)=>{const purchaseId=recordId(purchase);return <article key={purchaseId||index} className="grid gap-3 rounded-xl border border-[#E5EAE3] p-4 md:grid-cols-[1fr_auto]"><div><p className="font-semibold">{String(purchase.supplierName||'Pemasok')} · {String(purchase.invoice_number||purchaseId)}</p><p className="text-sm text-[#718074]">Total Rp {Number(purchase.total||0).toLocaleString('id-ID')} · Dibayar Rp {Number(purchase.paid||0).toLocaleString('id-ID')} · Sisa <strong>Rp {Number(purchase.balance||0).toLocaleString('id-ID')}</strong></p><span className="mt-1 inline-block rounded-full bg-[#F0F5EF] px-2 py-1 text-xs font-semibold text-[#315B43]">{String(purchase.paymentStatus)}</span></div>{Number(purchase.balance)>0&&<form className="flex flex-wrap items-end gap-2" onSubmit={event=>{event.preventDefault();void runAction(async()=>{const amount=Number(paymentAmounts[purchaseId]);const result=await request(`/api/purchases/${encodeURIComponent(purchaseId)}/payments`,'POST',{amount,paymentMethod:'cash'});setPaymentAmounts({...paymentAmounts,[purchaseId]:''});return result;},'Pembayaran utang tersimpan.');}}><label className="text-xs font-semibold">Jumlah bayar<input type="number" min="1" max={Number(purchase.balance)} step="1" required className={field} value={paymentAmounts[purchaseId]||''} onChange={event=>setPaymentAmounts({...paymentAmounts,[purchaseId]:event.target.value})}/></label><button disabled={busy} className={button}>Catat pembayaran</button></form>}</article>})}</div>}</section>}

    {tab === 'returns' && <section className={`${card} space-y-4`}><div><h2 className="text-lg font-bold">Retur pembelian</h2><p className="text-sm text-[#718074]">Catat barang yang dikembalikan kepada pemasok. Mutasi stok tercatat sebagai barang keluar.</p></div><label className="block max-w-xl text-sm font-semibold">Pembelian<select required className={field} value={returnForm.purchaseId} onChange={event=>setReturnForm({purchaseId:event.target.value,itemId:'',quantity:'',reason:''})}><option value="">Pilih faktur pembelian</option>{purchases.map((purchase,index)=><option key={recordId(purchase)||index} value={recordId(purchase)}>{String(purchase.invoice_number||recordId(purchase))} · {String(purchase.supplierName||'Pemasok')}</option>)}</select></label>{(()=>{const selectedPurchase=purchases.find(p=>recordId(p)===returnForm.purchaseId),items=Array.isArray(selectedPurchase?.items)?selectedPurchase.items as Row[]:[];return <><label className="block max-w-xl text-sm font-semibold">Item pembelian<select required className={field} value={returnForm.itemId} onChange={event=>setReturnForm({...returnForm,itemId:event.target.value})}><option value="">Pilih item</option>{items.map((item,index)=><option key={recordId(item)||index} value={recordId(item)}>{String(item.medicineName)} · batch {String(item.batchNumber)} · qty {String(item.quantity)}</option>)}</select></label><label className="block max-w-xl text-sm font-semibold">Jumlah retur<input className={field} type="number" min="1" step="1" required value={returnForm.quantity} onChange={event=>setReturnForm({...returnForm,quantity:event.target.value})}/></label><label className="block max-w-xl text-sm font-semibold">Alasan<textarea className={field} rows={3} required value={returnForm.reason} onChange={event=>setReturnForm({...returnForm,reason:event.target.value})}/></label><button className={button} disabled={busy||!returnForm.itemId} onClick={()=>{void runAction(async()=>{const payload=await request(`/api/purchases/${encodeURIComponent(returnForm.purchaseId)}/returns`,'POST',{purchaseItemId:returnForm.itemId,quantity:Number(returnForm.quantity),reason:returnForm.reason});setReturnForm({purchaseId:'',itemId:'',quantity:'',reason:''});return payload;},'Retur pembelian berhasil dicatat.');}}>Catat retur</button></>})()}</section>}

    {tab === 'batch' && <form onSubmit={submitBatch} className={`${card} space-y-5`}><div><h2 className="text-lg font-bold">Terima batch persediaan</h2><p className="mt-1 text-sm text-[#718074]">Tambahkan batch langsung ke inventaris.</p></div><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold text-[#526054]">Obat{medicineSelect(batch.medicineId, (value) => setBatch({ ...batch, medicineId: value }))}</label><label className="block text-sm font-semibold text-[#526054]">Pemasok (opsional){supplierSelect(batch.supplierId, (value) => setBatch({ ...batch, supplierId: value }), true)}</label>{commonBatchFields(batch, (next) => setBatch({ ...next, supplierId: batch.supplierId }))}</div><button disabled={busy || choicesLoading || medicines.length === 0} className={button}>{busy ? 'Menyimpan…' : 'Terima batch'}</button>{!choicesLoading && !medicines.length && <p className="text-sm text-amber-800">Tidak ada pilihan obat. Periksa koneksi lalu muat ulang.</p>}</form>}
  </div>;
};

export default BackofficePurchasingForms;
