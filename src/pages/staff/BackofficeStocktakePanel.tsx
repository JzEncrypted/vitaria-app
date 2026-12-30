import React, { useCallback, useEffect, useState } from 'react';

type Item = { id: string; name: string; unit?: string; totalStock: number; barcode?: string };
type Batch = { id: string; medicineId: string; medicineName: string; batchNumber: string; quantity: number; expiryDate?: string };
type Line = Item & { batchId?: string; batchNumber?: string; systemQuantity: number; counted: string; reason: string };
type History = { id: string; notes: string; item_count: number; changed_count: number; created_at: string; items?: Array<Record<string, unknown>> };

export const BackofficeStocktakePanel: React.FC<{ token: string | null }> = ({ token }) => {
  const [items, setItems] = useState<Item[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [disposals, setDisposals] = useState<Array<Record<string, unknown>>>([]);
  const [disposalForm, setDisposalForm] = useState({ medicineId: '', batchId: '', quantity: '1', disposition: 'damaged', reason: '' });
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [history, setHistory] = useState<History[]>([]);
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [medicineResponse, historyResponse, batchResponse, disposalResponse] = await Promise.all([
        fetch('/api/medicines', { headers }), fetch('/api/stocktakes', { headers }), fetch('/api/inventory/batches', { headers }), fetch('/api/inventory/disposals', { headers }),
      ]);
      const [medicinePayload, historyPayload, batchPayload, disposalPayload] = await Promise.all([medicineResponse.json(), historyResponse.json(), batchResponse.json(), disposalResponse.json()]);
      if (!medicineResponse.ok || !medicinePayload.success) throw new Error(medicinePayload.message || 'Gagal memuat obat.');
      if (!historyResponse.ok || !historyPayload.success) throw new Error(historyPayload.message || 'Gagal memuat riwayat stok opname.');
      if (!batchResponse.ok || !batchPayload.success) throw new Error(batchPayload.message || 'Gagal memuat batch.');
      if (!disposalResponse.ok || !disposalPayload.success) throw new Error(disposalPayload.message || 'Gagal memuat pengeluaran stok.');
      setItems(medicinePayload.data || []); setHistory(historyPayload.data || []); setBatches(batchPayload.data || []); setDisposals(disposalPayload.data || []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat stok opname.');
    } finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  const filtered = items.filter((item) => `${item.name} ${item.barcode || ''}`.toLowerCase().includes(search.toLowerCase()));
  const setCount = (item: Item, counted: string, batch?: Batch) => { const key=batch?`batch:${batch.id}`:`medicine:${item.id}`;setLines((current) => ({ ...current, [key]: { ...item, ...(batch?{batchId:batch.id,batchNumber:batch.batchNumber}:{}),systemQuantity:batch?batch.quantity:item.totalStock,counted,reason:current[key]?.reason||'' } })); };
  const setReason = (item: Item, reason: string, batch?: Batch) => { const key=batch?`batch:${batch.id}`:`medicine:${item.id}`;setLines((current) => ({ ...current, [key]: { ...item, ...(batch?{batchId:batch.id,batchNumber:batch.batchNumber}:{}),systemQuantity:batch?batch.quantity:item.totalStock,counted:current[key]?.counted||'',reason } })); };
  const dispose = async () => { setBusy(true);setError('');setMessage('');try{const response=await fetch('/api/inventory/disposals',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({...disposalForm,quantity:Number(disposalForm.quantity),batchId:disposalForm.batchId||undefined})});const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Pengeluaran stok gagal.');setMessage('Pengeluaran stok berhasil dicatat.');setDisposalForm({medicineId:'',batchId:'',quantity:'1',disposition:'damaged',reason:''});await load();}catch(cause){setError(cause instanceof Error?cause.message:'Pengeluaran stok gagal.');}finally{setBusy(false);}};
  const submit = async () => {
    setBusy(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/stocktakes', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes, items: Object.values(lines).map((line) => ({ medicineId: line.id, ...(line.batchId?{batchId:line.batchId}:{}), countedQuantity: Number(line.counted), reason: line.reason })) }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || 'Stok opname gagal disimpan.');
      setMessage(`Stok opname tersimpan: ${payload.data.itemCount} item, ${payload.data.changedCount} item disesuaikan.`);
      setLines({}); setNotes(''); setSearch(''); await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Stok opname gagal disimpan.');
    } finally { setBusy(false); }
  };

  return <div className="space-y-5">
    <section className="space-y-4 rounded-2xl border border-[#E5EAE3] bg-white p-5">
      <div><h3 className="text-lg font-bold">Stok opname</h3><p className="text-sm text-[#718074]">Masukkan hasil hitung stok total obat atau hitung per batch. Jangan campurkan opname total suatu obat dengan batch-nya dalam satu sesi. Selisih dicatat sebagai mutasi dan audit. Hentikan sementara transaksi barang yang sedang dihitung.</p></div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{message}</p>}
      <input className="w-full rounded-xl border p-3" placeholder="Cari nama obat atau barcode" value={search} onChange={(event) => setSearch(event.target.value)} />
      {loading ? <p className="text-sm text-[#718074]">Memuat katalog…</p> : <div className="max-h-[30rem] space-y-2 overflow-y-auto">
        {filtered.map((item) => {
          const key=`medicine:${item.id}`,line=lines[key],medicineBatches=batches.filter(batch=>batch.medicineId===item.id);
          return <div key={item.id} className="space-y-2 rounded-xl bg-[#F7F9F5] p-3">
            <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_8rem_minmax(12rem,1fr)] md:items-center"><div><p className="font-semibold">{item.name} · total</p><p className="text-xs text-[#718074]">Sistem: {item.totalStock} {item.unit||''} {item.barcode?`· ${item.barcode}`:''}</p></div><input aria-label={`Hasil hitung ${item.name}`} type="number" min="0" step="1" placeholder="Belum dihitung" value={line?.counted??''} onChange={event=>setCount(item,event.target.value)} className="rounded-lg border p-2"/><input aria-label={`Alasan selisih ${item.name}`} placeholder="Alasan jika ada selisih" value={line?.reason||''} onChange={event=>setReason(item,event.target.value)} className="rounded-lg border p-2"/></div>
            {medicineBatches.map(batch=>{const batchKey=`batch:${batch.id}`,batchLine=lines[batchKey];return <div key={batch.id} className="grid gap-2 rounded-lg border border-[#E5EAE3] bg-white p-2 md:grid-cols-[minmax(0,1fr)_8rem_minmax(12rem,1fr)] md:items-center"><div><p className="text-sm font-semibold">Batch {batch.batchNumber}</p><p className="text-xs text-[#718074]">Sistem: {batch.quantity} · kedaluwarsa {batch.expiryDate||'—'}</p></div><input aria-label={`Hasil hitung ${item.name} batch ${batch.batchNumber}`} type="number" min="0" step="1" placeholder="Belum dihitung" value={batchLine?.counted??''} onChange={event=>setCount(item,event.target.value,batch)} className="rounded-lg border p-2"/><input aria-label={`Alasan selisih batch ${batch.batchNumber}`} placeholder="Alasan jika ada selisih" value={batchLine?.reason||''} onChange={event=>setReason(item,event.target.value,batch)} className="rounded-lg border p-2"/></div>;})}
          </div>;
        })}
      </div>}
      <label className="block text-sm font-semibold">Catatan opname<textarea className="mt-1 w-full rounded-xl border p-3 font-normal" rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Contoh: opname rak depan shift pagi" /></label>
      <button disabled={busy || !Object.keys(lines).length} onClick={() => void submit()} className="rounded-xl bg-[#315B43] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Menyimpan…' : `Simpan opname (${Object.keys(lines).length} item dihitung)`}</button>
    </section>
    <section className="space-y-4 rounded-2xl border border-[#E5EAE3] bg-white p-5"><h3 className="text-lg font-bold">Barang rusak atau kedaluwarsa</h3><p className="text-sm text-[#718074]">Keluarkan barang dari stok jual dengan alasan wajib. Untuk barang kedaluwarsa pilih batch yang telah lewat tanggal kedaluwarsanya.</p><div className="grid gap-3 md:grid-cols-2"><label className="text-sm">Obat<select className="mt-1 w-full rounded-xl border p-2" value={disposalForm.medicineId} onChange={event=>setDisposalForm({...disposalForm,medicineId:event.target.value,batchId:''})}><option value="">Pilih obat</option>{items.map(item=><option key={item.id} value={item.id}>{item.name} · stok {item.totalStock}</option>)}</select></label><label className="text-sm">Batch (opsional)<select className="mt-1 w-full rounded-xl border p-2" value={disposalForm.batchId} onChange={event=>setDisposalForm({...disposalForm,batchId:event.target.value})}><option value="">Tidak ditentukan</option>{batches.filter(batch=>batch.medicineId===disposalForm.medicineId).map(batch=><option key={batch.id} value={batch.id}>{batch.batchNumber} · qty {batch.quantity} · exp {batch.expiryDate||'—'}</option>)}</select></label><label className="text-sm">Jenis<select className="mt-1 w-full rounded-xl border p-2" value={disposalForm.disposition} onChange={event=>setDisposalForm({...disposalForm,disposition:event.target.value})}><option value="damaged">Rusak</option><option value="expired">Kedaluwarsa</option></select></label><label className="text-sm">Jumlah<input className="mt-1 w-full rounded-xl border p-2" type="number" min="1" step="1" value={disposalForm.quantity} onChange={event=>setDisposalForm({...disposalForm,quantity:event.target.value})}/></label><label className="text-sm md:col-span-2">Alasan / detail<input className="mt-1 w-full rounded-xl border p-2" value={disposalForm.reason} onChange={event=>setDisposalForm({...disposalForm,reason:event.target.value})} placeholder="Contoh: kemasan bocor, disaksikan petugas"/></label></div><button disabled={busy||!disposalForm.medicineId||!disposalForm.reason.trim()} onClick={()=>void dispose()} className="rounded-xl border border-red-200 px-4 py-2.5 font-semibold text-red-700 disabled:opacity-50">Catat pengeluaran stok</button><div className="divide-y">{disposals.slice(0,20).map((entry,index)=><p key={String(entry.id||index)} className="py-2 text-sm">{String(entry.medicine_name)}{entry.batch_number?` · ${String(entry.batch_number)}`:''} · {entry.disposition==='expired'?'Kedaluwarsa':'Rusak'} · {String(entry.quantity)} · {String(entry.reason)} · {String(entry.created_at)}</p>)}</div></section>
    <section className="rounded-2xl border border-[#E5EAE3] bg-white p-5"><h3 className="mb-3 text-lg font-bold">Riwayat opname</h3>
      {!history.length ? <p className="text-sm text-[#718074]">Belum ada riwayat.</p> : <div className="divide-y">{history.map((record) => <details key={record.id} className="py-3">
        <summary className="cursor-pointer font-semibold">{new Date(record.created_at).toLocaleString('id-ID')} · {record.item_count} item · {record.changed_count} disesuaikan</summary>
        <p className="mt-1 text-xs text-[#718074]">{record.notes || 'Tanpa catatan'} · ID {record.id}</p>
        <div className="mt-2 space-y-1">{(record.items || []).map((line, index) => <p key={index} className="text-sm">{String(line.medicine_name)}: {String(line.system_quantity)} → {String(line.counted_quantity)} (selisih {String(line.difference)}){line.reason ? ` · ${String(line.reason)}` : ''}</p>)}</div>
      </details>)}</div>}
    </section>
  </div>;
};
