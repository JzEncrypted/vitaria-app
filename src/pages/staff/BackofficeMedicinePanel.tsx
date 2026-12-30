import React, { useCallback, useEffect, useMemo, useState } from 'react';

type Props = { token: string | null; role: string; onDone: () => void };
type Row = Record<string, unknown>;
type MedicineForm = {
  name: string; genericName: string; category: string; dosageForm: string; strength: string; unit: string;
  sellingPrice: string; totalStock: string; minStock: string; requiresPrescription: boolean;
  manufacturer: string; description: string; imageUrl: string; barcode: string;
};
type StockForm = { type: 'in' | 'out' | 'adjustment'; quantity: string; reason: string };

const field = 'mt-1 w-full rounded-xl border border-[#DDE5DC] bg-white px-3 py-2.5 text-sm text-[#26382B] outline-none transition focus:border-[#6D8B70] focus:ring-2 focus:ring-[#6D8B70]/15';
const button = 'rounded-xl bg-[#315B43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#264936] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'rounded-xl border border-[#DDE5DC] bg-white px-3 py-2 text-sm font-semibold text-[#315B43] transition hover:bg-[#F4F7F2] disabled:opacity-50';
const card = 'rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-[0_4px_18px_rgba(38,56,43,.04)]';
const emptyForm = (): MedicineForm => ({ name: '', genericName: '', category: '', dosageForm: '', strength: '', unit: '', sellingPrice: '', totalStock: '0', minStock: '0', requiresPrescription: false, manufacturer: '', description: '', imageUrl: '', barcode: '' });

function rowsFrom(payload: unknown): Row[] {
  if (Array.isArray(payload)) return payload.filter((item): item is Row => !!item && typeof item === 'object');
  if (!payload || typeof payload !== 'object') return [];
  const object = payload as Row;
  for (const key of ['data', 'items', 'medicines']) {
    const value = object[key];
    if (Array.isArray(value)) return value.filter((item): item is Row => !!item && typeof item === 'object');
  }
  if (object.data && typeof object.data === 'object') return rowsFrom(object.data);
  return [];
}
function idOf(row: Row): string { return String(row.id ?? row._id ?? ''); }
function valueOf(row: Row, key: keyof MedicineForm, fallback = ''): string { return String(row[key] ?? fallback); }
function errorMessage(payload: Row, status?: number): string {
  const message = payload.message ?? payload.error ?? payload.details;
  if (typeof message === 'string' && message.trim()) return message;
  if (Array.isArray(message)) return message.map(String).join(', ');
  return status ? `Permintaan gagal (HTTP ${status}).` : 'Tidak dapat terhubung ke server.';
}

export const BackofficeMedicinePanel: React.FC<Props> = ({ token, role, onDone }) => {
  const [medicines, setMedicines] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<MedicineForm>(emptyForm);
  const [stockTarget, setStockTarget] = useState<Row | null>(null);
  const [stock, setStock] = useState<StockForm>({ type: 'in', quantity: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const headers = useCallback((json = false): HeadersInit => ({
    Accept: 'application/json',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }), [token]);

  const refresh = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const response = await fetch('/api/medicines', { headers: headers() });
      const payload = await response.json().catch(() => ({})) as Row;
      if (!response.ok || payload.success === false) throw new Error(errorMessage(payload, response.status));
      setMedicines(rowsFrom(payload));
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Tidak dapat memuat katalog obat.');
    } finally { setLoading(false); }
  }, [headers]);

  useEffect(() => { void refresh(); }, [refresh]);

  const request = async (path: string, method: string, body?: Row) => {
    const response = await fetch(path, { method, headers: headers(Boolean(body)), ...(body ? { body: JSON.stringify(body) } : {}) });
    const payload = await response.json().catch(() => ({})) as Row;
    if (!response.ok || payload.success === false) throw new Error(errorMessage(payload, response.status));
    return payload;
  };

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return medicines;
    return medicines.filter((medicine) => [medicine.name, medicine.genericName, medicine.category, medicine.manufacturer, medicine.strength, medicine.barcode]
      .some((value) => String(value ?? '').toLocaleLowerCase().includes(query)));
  }, [medicines, search]);

  const clearForm = () => { setEditing(null); setForm(emptyForm()); };
  const startEdit = (medicine: Row) => {
    setEditing(medicine);
    setForm({
      name: valueOf(medicine, 'name'), genericName: valueOf(medicine, 'genericName'), category: valueOf(medicine, 'category'),
      dosageForm: valueOf(medicine, 'dosageForm'), strength: valueOf(medicine, 'strength'), unit: valueOf(medicine, 'unit'),
      sellingPrice: valueOf(medicine, 'sellingPrice', '0'), totalStock: valueOf(medicine, 'totalStock', '0'),
      minStock: valueOf(medicine, 'minStock', '0'), requiresPrescription: Boolean(medicine.requiresPrescription),
      manufacturer: valueOf(medicine, 'manufacturer'), description: valueOf(medicine, 'description'), imageUrl: valueOf(medicine, 'imageUrl'), barcode: valueOf(medicine, 'barcode'),
    });
    setError(''); setSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const setField = <K extends keyof MedicineForm>(key: K, value: MedicineForm[K]) => setForm((current) => ({ ...current, [key]: value }));

  const submitMedicine = (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setSuccess('');
    const body: Row = {
      name: form.name.trim(), genericName: form.genericName.trim(), category: form.category.trim(), dosageForm: form.dosageForm.trim(),
      strength: form.strength.trim(), unit: form.unit.trim(), sellingPrice: Number(form.sellingPrice),
      // New catalog entries start at zero; inventory changes must go through the auditable stock endpoint.
      totalStock: editing ? Number(form.totalStock) : 0,
      minStock: Number(form.minStock), requiresPrescription: form.requiresPrescription, purchasePrice: Number(form.sellingPrice) || 0,
      manufacturer: form.manufacturer.trim(), description: form.description.trim(), imageUrl: form.imageUrl.trim(), barcode: form.barcode.trim(),
    };
    void (async () => {
      try {
        const isEditing = Boolean(editing);
        await request(isEditing ? `/api/medicines/${encodeURIComponent(idOf(editing as Row))}` : '/api/medicines', isEditing ? 'PUT' : 'POST', body);
        clearForm(); await refresh(); setSuccess(isEditing ? 'Data obat berhasil diperbarui.' : 'Obat berhasil ditambahkan dengan stok awal 0.'); onDone();
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tidak dapat menyimpan obat.'); }
      finally { setBusy(false); }
    })();
  };

  const submitStock = (event: React.FormEvent) => {
    event.preventDefault();
    if (!stockTarget) return;
    const amount = Number(stock.quantity);
    if (!Number.isSafeInteger(amount) || (amount <= 0 && stock.type !== 'adjustment')) { setError(stock.type === 'adjustment' ? 'Hasil stok fisik harus berupa bilangan bulat nol atau lebih.' : 'Jumlah harus berupa bilangan bulat lebih dari 0.'); return; }
    if (!stock.reason.trim()) { setError('Alasan perubahan stok wajib diisi untuk audit.'); return; }
    const quantityChanged = amount;
    setBusy(true); setError(''); setSuccess('');
    void (async () => {
      try {
        await request(`/api/medicines/${encodeURIComponent(idOf(stockTarget))}/stock`, 'PATCH', { quantityChanged, type: stock.type, reason: stock.reason.trim() });
        const label = String(stockTarget.name ?? 'Obat');
        setStockTarget(null); setStock({ type: 'in', quantity: '', reason: '' }); await refresh();
        setSuccess(`Perubahan stok ${label} berhasil dicatat.`); onDone();
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tidak dapat memperbarui stok.'); }
      finally { setBusy(false); }
    })();
  };

  const deleteMedicine = (medicine: Row) => {
    const id = idOf(medicine);
    if (!id || !window.confirm(`Hapus obat “${String(medicine.name ?? 'Tanpa nama')}”? Tindakan ini mungkin ditolak jika obat sudah digunakan pada transaksi atau data terkait.`)) return;
    setBusy(true); setError(''); setSuccess('');
    void (async () => {
      try {
        await request(`/api/medicines/${encodeURIComponent(id)}`, 'DELETE');
        await refresh(); setSuccess('Obat berhasil dihapus.'); onDone();
      } catch (cause) { setError(cause instanceof Error ? cause.message : 'Tidak dapat menghapus obat.'); }
      finally { setBusy(false); }
    })();
  };

  const inputField = (label: string, key: keyof MedicineForm, required = false, type = 'text') => (
    <label className="block text-xs font-semibold text-[#425443]">{label}{required ? ' *' : ''}
      <input className={field} type={type} value={form[key] as string} onChange={(event) => setField(key, event.target.value)} required={required} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} />
    </label>
  );

  return <section className="space-y-5">
    <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-wider text-[#6D8B70]">Backoffice · {role || 'Staff'}</p><h1 className="text-2xl font-extrabold text-[#26382B]">Katalog Obat</h1><p className="mt-1 text-sm text-[#778477]">Kelola data obat dan mutasi stok dengan catatan audit.</p></div>
      <button type="button" className={secondaryButton} onClick={() => void refresh()} disabled={loading || busy}>Muat ulang</button>
    </header>

    {(error || loadError) && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error || loadError}</div>}
    {success && <div role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{success}</div>}

    <form onSubmit={submitMedicine} className={`${card} space-y-4`}>
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-[#26382B]">{editing ? 'Ubah data obat' : 'Tambah obat'}</h2>{editing && <button type="button" className={secondaryButton} onClick={clearForm}>Batal edit</button>}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {inputField('Nama obat', 'name', true)}{inputField('Nama generik', 'genericName')}{inputField('Kategori', 'category', true)}
        {inputField('Bentuk sediaan', 'dosageForm')}{inputField('Kekuatan', 'strength')}{inputField('Satuan', 'unit', true)}
        {inputField('Harga jual', 'sellingPrice', true, 'number')}{inputField('Stok minimum', 'minStock', true, 'number')}
        {editing ? inputField('Total stok', 'totalStock', true, 'number') : <div className="rounded-xl border border-[#E5EAE3] bg-[#F7F9F5] px-3 py-3 text-sm text-[#425443]"><span className="block text-xs font-semibold">Stok awal</span><strong>0</strong><span className="ml-1 text-xs text-[#778477]">— gunakan Mutasi stok untuk mencatat persediaan</span></div>}
        {inputField('Produsen', 'manufacturer')}{inputField('Barcode / SKU', 'barcode')}{inputField('URL gambar', 'imageUrl')}
        <label className="flex items-center gap-2 self-end rounded-xl border border-[#DDE5DC] px-3 py-3 text-sm font-medium text-[#425443]"><input type="checkbox" checked={form.requiresPrescription} onChange={(event) => setField('requiresPrescription', event.target.checked)} className="h-4 w-4 accent-[#315B43]" />Memerlukan resep</label>
        <label className="block text-xs font-semibold text-[#425443] sm:col-span-2 lg:col-span-3">Deskripsi<textarea className={field} rows={3} value={form.description} onChange={(event) => setField('description', event.target.value)} /></label>
      </div>
      <p className="text-xs text-[#778477]">{editing ? 'Perubahan total stok di sini hanya memperbarui data obat. Gunakan mutasi stok untuk menjaga ledger persediaan tetap konsisten.' : 'Obat baru selalu dibuat dengan stok 0 agar ledger stok tidak berbeda dari jumlah katalog.'}</p>
      <div className="flex flex-wrap gap-2"><button type="submit" className={button} disabled={busy}>{busy ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Tambah obat'}</button></div>
    </form>

    <div className={`${card} space-y-4`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-bold text-[#26382B]">Daftar obat</h2><p className="text-xs text-[#778477]">{filtered.length} obat</p></div><input className={`${field} mt-0 sm:max-w-sm`} aria-label="Cari obat" placeholder="Cari nama, generik, kategori…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
      {loading ? <p className="py-8 text-center text-sm text-[#778477]">Memuat katalog…</p> : loadError ? <p className="py-6 text-center text-sm text-red-700">Katalog tidak dapat ditampilkan. Periksa koneksi atau akses Anda, lalu muat ulang.</p> : filtered.length === 0 ? <p className="py-8 text-center text-sm text-[#778477]">{search ? 'Tidak ada obat yang cocok.' : 'Belum ada data obat.'}</p> : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((medicine) => <article key={idOf(medicine)} className="rounded-xl border border-[#E5EAE3] p-4">
          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="truncate font-bold text-[#26382B]">{String(medicine.name ?? 'Tanpa nama')}</h3><p className="text-xs text-[#778477]">{[medicine.genericName, medicine.strength, medicine.dosageForm].filter(Boolean).map(String).join(' · ') || '—'}</p></div><span className="shrink-0 rounded-lg bg-[#F0F5ED] px-2 py-1 text-xs font-semibold text-[#315B43]">Stok {String(medicine.totalStock ?? 0)} {String(medicine.unit ?? '')}</span></div>
          <p className="mt-2 text-xs text-[#778477]">{String(medicine.category ?? 'Tanpa kategori')} · Harga {Number(medicine.sellingPrice ?? 0).toLocaleString('id-ID')}</p>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={secondaryButton} disabled={busy} onClick={() => startEdit(medicine)}>Edit</button><button type="button" className={secondaryButton} disabled={busy} onClick={() => { setStockTarget(medicine); setStock({ type: 'in', quantity: '', reason: '' }); setError(''); setSuccess(''); }}>Mutasi stok</button><button type="button" className="rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50" disabled={busy} onClick={() => deleteMedicine(medicine)}>Hapus</button></div>
        </article>)}
      </div>}
    </div>

    {stockTarget && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="stock-title"><form onSubmit={submitStock} className="my-auto w-full max-w-lg space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
      <div className="flex items-start justify-between gap-3"><div><h2 id="stock-title" className="text-lg font-bold text-[#26382B]">Mutasi stok</h2><p className="text-sm text-[#778477]">{String(stockTarget.name ?? '')} · stok saat ini {String(stockTarget.totalStock ?? 0)} {String(stockTarget.unit ?? '')}</p></div><button type="button" className={secondaryButton} onClick={() => setStockTarget(null)}>Tutup</button></div>
      <label className="block text-xs font-semibold text-[#425443]">Jenis perubahan<select className={field} value={stock.type} onChange={(event) => setStock({ ...stock, type: event.target.value as StockForm['type'] })}><option value="in">Stok masuk (+)</option><option value="out">Stok keluar (−)</option><option value="adjustment">Penyesuaian fisik</option></select></label>
      <label className="block text-xs font-semibold text-[#425443]">{stock.type === 'adjustment' ? 'Jumlah stok fisik hasil hitung' : 'Jumlah perubahan'}<input className={field} type="number" min={stock.type === 'adjustment' ? '0' : '1'} step="1" required value={stock.quantity} onChange={(event) => setStock({ ...stock, quantity: event.target.value })} /></label>
      {stock.type === 'adjustment' && <p className="text-xs text-[#778477]">Selisih yang dikirim ke API: jumlah fisik dikurangi stok saat ini.</p>}
      <label className="block text-xs font-semibold text-[#425443]">Alasan (wajib untuk audit)<textarea className={field} required rows={3} value={stock.reason} onChange={(event) => setStock({ ...stock, reason: event.target.value })} placeholder="Contoh: penerimaan pemasok, barang rusak, hasil hitung fisik" /></label>
      <div className="flex justify-end gap-2"><button type="button" className={secondaryButton} disabled={busy} onClick={() => setStockTarget(null)}>Batal</button><button type="submit" className={button} disabled={busy}>{busy ? 'Menyimpan…' : 'Catat mutasi'}</button></div>
    </form></div>}
  </section>;
};

export default BackofficeMedicinePanel;
