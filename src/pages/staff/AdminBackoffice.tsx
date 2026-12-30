import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { BackofficeAdminForms } from './BackofficeAdminForms';
import { BackofficePurchasingForms } from './BackofficePurchasingForms';
import { BackofficeMedicinePanel } from './BackofficeMedicinePanel';
import { BackofficeStocktakePanel } from './BackofficeStocktakePanel';
import { NimbusIcons } from '../../components/ui/liquid-glass-navbar';
import { VitariaBottomNav, VitariaBottomNavItem } from '../../components/layout/VitariaBottomNav';

type Section = 'overview' | 'manage' | 'users' | 'orders' | 'inventory' | 'stocktakes' | 'movements' | 'suppliers' | 'purchases' | 'prescriptions' | 'cashier' | 'reports' | 'audit' | 'medicineManage' | 'purchasingManage' | 'pos' | 'reportDetail' | 'backups';
type RecordItem = Record<string, unknown>;

const SECTIONS: { id: Section; label: string; endpoint?: string; description: string }[] = [
  { id: 'overview', label: 'Ringkasan', description: 'Ikhtisar operasional back-office apotek.' },
  { id: 'manage', label: 'Kelola master data', description: 'Kelola akun pengguna, kategori obat, dan pemasok.' },
  { id: 'medicineManage', label: 'Kelola obat', description: 'Cari, tambah, ubah, hapus obat dan sesuaikan stok.' },
  { id: 'purchasingManage', label: 'Input stok & pembelian', description: 'Catat barang masuk, batch, dan faktur pembelian.' },
  { id: 'pos', label: 'Kasir / POS', endpoint: '/api/pos/sales', description: 'Catat penjualan langsung dengan pengurangan stok dan bukti transaksi.' },
  { id: 'users', label: 'Pengguna', endpoint: '/api/admin/users', description: 'Akun pelanggan dan petugas yang terdaftar.' },
  { id: 'orders', label: 'Pesanan', endpoint: '/api/orders', description: 'Tinjau pembayaran, resep, dan status pesanan pelanggan.' },
  { id: 'inventory', label: 'Stok & batch', endpoint: '/api/inventory/batches', description: 'Batch persediaan, tanggal kedaluwarsa, dan ketersediaan stok.' },
  { id: 'stocktakes', label: 'Stok opname', endpoint: '/api/stocktakes', description: 'Catat hitung fisik dan sesuaikan stok dengan alasan serta jejak audit.' },
  { id: 'movements', label: 'Mutasi stok', endpoint: '/api/stock-movements', description: 'Riwayat pergerakan stok masuk dan keluar.' },
  { id: 'suppliers', label: 'Pemasok', endpoint: '/api/suppliers', description: 'Daftar pemasok dan informasi hubungan pemasok.' },
  { id: 'purchases', label: 'Pembelian', endpoint: '/api/purchases', description: 'Penerimaan barang dan riwayat pembelian.' },
  { id: 'prescriptions', label: 'Resep', endpoint: '/api/prescriptions', description: 'Resep yang menunggu peninjauan atau pemenuhan.' },
  { id: 'cashier', label: 'Kasir & kas', endpoint: '/api/cash-sessions', description: 'Kelola sesi kas sendiri dan pantau transaksi kas.' },
  { id: 'reports', label: 'Laporan', endpoint: '/api/reports/backoffice', description: 'Laporan operasional back-office.' },
  { id: 'reportDetail', label: 'Laporan detail', endpoint: '/api/reports/backoffice', description: 'Stok minimum, kedaluwarsa, kas dan obat terlaris.' },
  { id: 'audit', label: 'Audit aktivitas', endpoint: '/api/audit-log', description: 'Riwayat tindakan dan perubahan penting oleh pengguna.' },
  { id: 'backups', label: 'Backup & restore', endpoint: '/api/admin/backups', description: 'Buat backup database dan pulihkan backup dengan konfirmasi eksplisit.' }
];

const LABELS: Record<string, string> = {
  id: 'ID', name: 'Nama', email: 'Email', phone: 'Telepon', role: 'Peran', status: 'Status',
  createdAt: 'Dibuat', updatedAt: 'Diperbarui', medicineName: 'Nama obat', batchNumber: 'Nomor batch',
  quantity: 'Jumlah', stock: 'Stok', expiryDate: 'Kedaluwarsa', supplierName: 'Pemasok',
  total: 'Total', date: 'Tanggal', customerName: 'Pelanggan', prescriptionNumber: 'Nomor resep',
  sessionStatus: 'Status sesi', openedAt: 'Dibuka', closedAt: 'Ditutup', amount: 'Jumlah',
};

function getRows(payload: unknown): RecordItem[] {
  if (Array.isArray(payload)) return payload.filter((item): item is RecordItem => !!item && typeof item === 'object');
  if (!payload || typeof payload !== 'object') return [];
  const object = payload as Record<string, unknown>;
  for (const key of ['data', 'items', 'users', 'batches', 'suppliers', 'purchases', 'prescriptions', 'sessions', 'reports']) {
    if (Array.isArray(object[key])) return (object[key] as unknown[]).filter((item): item is RecordItem => !!item && typeof item === 'object');
  }
  return [object];
}

const formatValue = (value: unknown) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

export const AdminBackoffice: React.FC = () => {
  const { token, currentUser, logout, role } = useAuth();
  const [section, setSection] = useState<Section>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cashSession, setCashSession] = useState<RecordItem | null>(null);
  const [cashTransactions, setCashTransactions] = useState<RecordItem[]>([]);
  const [cashSessions, setCashSessions] = useState<RecordItem[]>([]);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [openFloat, setOpenFloat] = useState('');
  const [closingCount, setClosingCount] = useState('');
  const [transactionType, setTransactionType] = useState<'in' | 'out'>('in');
  const [transactionAmount, setTransactionAmount] = useState('');
  const [transactionNote, setTransactionNote] = useState('');
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [posSales, setPosSales] = useState<RecordItem[]>([]);
  const canManageCash = ['cashier', 'staff', 'admin', 'owner'].includes(role || '');
  const availableSections = useMemo(() => SECTIONS.filter((item) => ((role === 'admin' || role === 'owner') ? ['overview','manage','medicineManage','purchasingManage','pos','audit','users','orders','inventory','stocktakes','movements','suppliers','purchases','prescriptions','cashier','reports','reportDetail','backups'].includes(item.id) : false) || (role === 'pharmacist' && ['overview','medicineManage','orders','prescriptions','inventory','stocktakes','movements'].includes(item.id)) || (role === 'cashier' && ['overview','cashier','pos'].includes(item.id)) || (role === 'staff' && ['overview','medicineManage','purchasingManage','pos','orders','inventory','stocktakes','movements','suppliers','purchases','prescriptions','cashier'].includes(item.id)) || (role === 'ttk' && ['overview','medicineManage','inventory','stocktakes','movements'].includes(item.id))), [role]);
  const active = availableSections.find((item) => item.id === section) || availableSections[0];
  const mobileNavSections=useMemo(()=>{const preferred:Section[]=['overview','pos','medicineManage','purchasingManage','manage'];return preferred.map(id=>availableSections.find(item=>item.id===id)).filter((item):item is typeof availableSections[number]=>Boolean(item));},[availableSections]);
  const mobileNavItems: VitariaBottomNavItem[] = mobileNavSections.map(item => ({
    id: item.id,
    label: item.id === 'overview' ? 'Beranda' : item.id === 'pos' ? 'Kasir' : item.id === 'medicineManage' ? 'Obat' : item.id === 'purchasingManage' ? 'Stok' : 'Kelola',
    icon: item.id === 'overview' ? NimbusIcons.home : item.id === 'pos' ? NimbusIcons.report : item.id === 'medicineManage' ? NimbusIcons.pill : item.id === 'purchasingManage' ? NimbusIcons.history : NimbusIcons.users,
    fx: 'glow'
  }));

  const load = useCallback(async () => {
    if (!active?.endpoint) return;
    setLoading(true);
    setError('');
    setRecords([]);
    try {
      const response = await fetch(active.endpoint, {
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(response.status === 404 ? 'Endpoint belum tersedia di server.' : `Gagal memuat data (HTTP ${response.status}).`);
      const payload = await response.json();
      if (payload?.success === false) throw new Error(payload.message || 'Server tidak dapat memuat data.');
      if (section === 'cashier' && payload && typeof payload === 'object') {
        const data = payload as Record<string, unknown>;
        setCashSession(data.openSession && typeof data.openSession === 'object' ? data.openSession as RecordItem : null);
        setCashSessions(Array.isArray(data.sessions) ? data.sessions.filter((item): item is RecordItem => !!item && typeof item === 'object') : []);
        setCashTransactions(Array.isArray(data.transactions) ? data.transactions.filter((item): item is RecordItem => !!item && typeof item === 'object') : []);
      }
      setRecords(getRows(payload));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat terhubung ke server.');
    } finally {
      setLoading(false);
    }
  }, [active?.endpoint, token]);

  const apiAction = useCallback(async (path: string, method: 'POST' | 'PATCH' | 'PUT', body: Record<string, unknown>, success: string) => {
    setActionLoading(true);
    setActionError('');
    setActionSuccess('');
    try {
      const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success === false) throw new Error(payload?.message || `Gagal menyimpan perubahan (HTTP ${response.status}).`);
      setActionSuccess(payload?.message || success);
      await load();
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Tidak dapat terhubung ke server.'); }
    finally { setActionLoading(false); }
  }, [load, token]);

  const cashAction = useCallback(async (path: string, body: Record<string, unknown>, success: string) => {
    setActionLoading(true);
    setActionError('');
    setActionSuccess('');
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), Accept: 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success === false) throw new Error(payload?.message || `Gagal menyimpan perubahan (HTTP ${response.status}).`);
      setActionSuccess(payload?.message || success);
      await load();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Tidak dapat terhubung ke server.');
    } finally {
      setActionLoading(false);
    }
  }, [load, token]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!availableSections.some((item) => item.id === section)) {
      setSection(availableSections[0]?.id || 'overview');
    }
  }, [availableSections, section]);

  if (!active) return null;

  const columns = useMemo(() => {
    if (!records.length) return [];
    const keys = Object.keys(records[0]).filter((key) => !['password', 'passwordHash', 'token'].includes(key));
    return keys.slice(0, 6);
  }, [records]);

  return (
    <div className="min-h-full vitaria-app-shell text-[#26382B]">
      <header className="sticky top-0 z-20 border-b border-[#E6EBE3] bg-white/95 px-4 py-3 backdrop-blur sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#315B43] text-lg font-bold text-white">V</div>
            <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#76917B]">Vitaria · Back-office</p><h1 className="truncate text-lg font-bold">Panel administrasi</h1></div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block"><p className="text-sm font-semibold">{currentUser.name}</p><p className="text-xs text-[#7B897D]">{role}</p></div>
            <button onClick={logout} className="rounded-xl border border-[#E2E8E0] px-3 py-2 text-sm font-semibold text-[#526454] transition hover:bg-[#F5F8F3]">Keluar</button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-5 pb-28 sm:px-8 sm:py-8 lg:grid-cols-[230px_minmax(0,1fr)] lg:pb-8">
        <aside className="hidden -mx-4 gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:block lg:space-y-1 lg:overflow-visible lg:px-0">
          <p className="hidden px-3 pb-2 text-xs font-bold uppercase tracking-widest text-[#849186] lg:block">Operasional</p>
          {availableSections.map((item) => <button key={item.id} onClick={() => setSection(item.id)} className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold transition lg:flex lg:w-full lg:items-center lg:gap-3 lg:px-3 ${section === item.id ? 'bg-[#315B43] text-white shadow-sm' : 'text-[#536456] hover:bg-white'}`}><span className="hidden h-2 w-2 rounded-full bg-current opacity-70 lg:block" />{item.label}</button>)}
        </aside>
        <main className="min-w-0">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
            <div><p className="mb-1 text-sm font-medium text-[#78907A]">Administrasi / {active.label}</p><h2 className="text-2xl font-bold tracking-tight">{active.label}</h2><p className="mt-1 max-w-2xl text-sm text-[#718074]">{active.description}</p></div>
            {active.endpoint && <button onClick={() => void load()} disabled={loading} className="rounded-xl border border-[#DDE5DC] bg-white px-4 py-2.5 text-sm font-semibold text-[#385944] shadow-sm transition hover:bg-[#F8FAF7] disabled:opacity-50">{loading ? 'Memuat…' : 'Perbarui data'}</button>}
          </div>
          {section === 'overview' ? <Overview onNavigate={setSection} /> : section === 'manage' ? <BackofficeAdminForms token={token} role={role || ''} onDone={() => { void load(); }} /> : section === 'medicineManage' ? <BackofficeMedicinePanel token={token} role={role || ''} onDone={() => { void load(); }} /> : section === 'stocktakes' ? <BackofficeStocktakePanel token={token} /> : section === 'purchasingManage' || section === 'inventory' || section === 'purchases' || section === 'suppliers' ? <BackofficePurchasingForms token={token} role={role || ''} onDone={() => { void load(); }} /> : section === 'cashier' ? (
            <CashierPanel
              loading={loading} error={error} sessions={cashSessions} session={cashSession} transactions={cashTransactions}
              canManage={canManageCash} actionError={actionError} actionSuccess={actionSuccess} actionLoading={actionLoading}
              openFloat={openFloat} setOpenFloat={setOpenFloat} closingCount={closingCount} setClosingCount={setClosingCount}
              transactionType={transactionType} setTransactionType={setTransactionType} transactionAmount={transactionAmount}
              setTransactionAmount={setTransactionAmount} transactionNote={transactionNote} setTransactionNote={setTransactionNote}
              refresh={() => void load()} onOpen={() => void cashAction('/api/cash-sessions/open', { openingFloat: Number(openFloat) }, 'Sesi kas berhasil dibuka.')}
              onClose={() => sessionId(cashSession) && void cashAction(`/api/cash-sessions/${encodeURIComponent(sessionId(cashSession))}/close`, { closingCount: Number(closingCount) }, 'Sesi kas berhasil ditutup.')}
              onTransaction={() => void cashAction('/api/cash-sessions/transactions', { type: transactionType, amount: Number(transactionAmount), description: transactionNote }, 'Transaksi kas berhasil disimpan.')}
            />
          ) : section === 'pos' ? <PointOfSale token={token} sales={posSales} setSales={setPosSales} /> : section === 'backups' ? <BackupPanel token={token} /> : section === 'reportDetail' ? (
            <ReportDetailPanel loading={loading} error={error} records={records} />
          ) : section === 'orders' ? (
            <OrdersPanel records={records} loading={loading} error={error} busyId={reviewing} onAction={(id, action, body) => {
              setReviewing(id);
              const path = action === 'payment' ? `/api/orders/${encodeURIComponent(id)}/verify-payment` : action === 'prescription' ? `/api/orders/${encodeURIComponent(id)}/verify-prescription` : `/api/orders/${encodeURIComponent(id)}/status`;
              void apiAction(path, action === 'status' ? 'PATCH' : 'POST', body, 'Perubahan pesanan tersimpan.').finally(() => setReviewing(null));
            }} />
          ) : (
            <section className="overflow-hidden rounded-2xl border border-[#E5EAE3] bg-white shadow-[0_4px_18px_rgba(38,56,43,.04)]">
              <div className="flex items-center justify-between border-b border-[#EDF0EB] px-5 py-4"><div><h3 className="font-bold">Data {active.label.toLowerCase()}</h3><p className="mt-0.5 text-xs text-[#829084]">Sumber: {active.endpoint}</p></div>{!error && !loading && <span className="rounded-full bg-[#F0F5EF] px-3 py-1 text-xs font-semibold text-[#57765C]">{records.length} data</span>}</div>
              {loading ? <div className="p-12 text-center text-sm text-[#78877A]">Menghubungkan ke server…</div> : error ? <div className="m-5 rounded-xl border border-amber-200 bg-amber-50 p-5"><p className="font-semibold text-amber-900">Data belum dapat ditampilkan</p><p className="mt-1 text-sm text-amber-800">{error} Tampilan akan terisi otomatis setelah endpoint tersedia.</p></div> : records.length === 0 ? <div className="px-6 py-14 text-center"><div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F1F5EF] text-xl text-[#6D8B70]">—</div><p className="font-semibold">Belum ada data</p><p className="mt-1 text-sm text-[#829084]">Server mengembalikan daftar kosong untuk bagian ini.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#F8FAF7] text-xs uppercase tracking-wide text-[#78877A]"><tr>{columns.map((key) => <th key={key} className="px-5 py-3 font-semibold">{LABELS[key] || key}</th>)}</tr></thead><tbody className="divide-y divide-[#EDF0EB]">{records.map((record, index) => <tr key={String(record.id ?? index)} className="hover:bg-[#FBFCFA]">{columns.map((key) => <td key={key} className="max-w-[260px] truncate px-5 py-3.5 text-[#48564A]">{formatValue(record[key])}</td>)}</tr>)}</tbody></table></div>}
            </section>
          )}
        </main>
      </div>
       <div className="lg:hidden"><VitariaBottomNav activeId={section} onChange={(id) => setSection(id as Section)} items={mobileNavItems} ariaLabel="Navigasi back-office" /><button type="button" aria-label="Buka semua menu owner" onClick={()=>setMobileMenuOpen(value=>!value)} className="fixed right-2 bottom-5 z-50 rounded-full border border-white/70 bg-white/90 px-3 py-2 text-xs font-bold text-[#315B43] shadow-lg safe-bottom">Menu</button></div>
      {mobileMenuOpen&&<div className="fixed inset-x-3 bottom-20 z-50 max-h-[60vh] overflow-y-auto rounded-2xl border border-[#E5EAE3] bg-white p-3 shadow-2xl lg:hidden"><div className="mb-2 flex items-center justify-between px-2"><p className="font-bold">Semua menu</p><button type="button" onClick={()=>setMobileMenuOpen(false)} className="rounded-lg px-3 py-1 text-sm">Tutup</button></div><div className="grid grid-cols-2 gap-2">{availableSections.map(item=><button key={item.id} type="button" onClick={()=>{setSection(item.id);setMobileMenuOpen(false);}} className={`rounded-xl px-3 py-3 text-left text-sm font-semibold ${section===item.id?'bg-[#315B43] text-white':'bg-[#F5F8F3] text-[#315B43]'}`}>{item.label}</button>)}</div></div>}
    </div>
  );
};

const BackupPanel: React.FC<{ token: string | null }> = ({ token }) => {
  const [backups,setBackups]=useState<RecordItem[]>([]),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[confirmRestore,setConfirmRestore]=useState(''),[schedule,setSchedule]=useState({enabled:false,timeOfDay:'02:00',lastRunAt:'',lastError:''});
  const headers={...(token?{Authorization:`Bearer ${token}`}:{})};
  const load=async()=>{setLoading(true);setError('');try{const response=await fetch('/api/admin/backups',{headers});const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Gagal memuat backup.');setBackups(payload.data||[]);}catch(e){setError(e instanceof Error?e.message:'Gagal memuat backup.');}finally{setLoading(false);}};
  useEffect(()=>{void load();void fetch('/api/admin/backups/schedule',{headers}).then(r=>r.json()).then(p=>{if(p.success)setSchedule(p.data);}).catch(()=>{});},[]);
  const saveSchedule=async(next:typeof schedule)=>{setSchedule(next);setBusy(true);setError('');try{const response=await fetch('/api/admin/backups/schedule',{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({enabled:next.enabled,timeOfDay:next.timeOfDay})});const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Gagal menyimpan jadwal.');setMessage(next.enabled?'Backup harian otomatis aktif.':'Backup otomatis dinonaktifkan.');}catch(e){setError(e instanceof Error?e.message:'Gagal menyimpan jadwal.');}finally{setBusy(false);}};
  const create=async()=>{setBusy(true);setError('');setMessage('');try{const response=await fetch('/api/admin/backups',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}'});const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Backup gagal dibuat.');setMessage(payload.message||'Backup berhasil dibuat.');await load();}catch(e){setError(e instanceof Error?e.message:'Backup gagal.');}finally{setBusy(false);}};
  const restore=async(name:string)=>{if(confirmRestore!=='RESTORE'){setError('Ketik RESTORE untuk konfirmasi.');return;}if(!window.confirm(`Pulihkan ${name}? Data aktif akan diganti; safety backup dibuat sebelum restore.`))return;setBusy(true);setError('');setMessage('');try{const response=await fetch('/api/admin/backups/restore',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({name,confirmation:confirmRestore})});const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Restore gagal.');setMessage(`${payload.message} Restart server diperlukan.`);setConfirmRestore('');}catch(e){setError(e instanceof Error?e.message:'Restore gagal.');}finally{setBusy(false);}};
  return <section className="space-y-5"><div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[#E5EAE3] bg-white p-5"><div><h3 className="text-lg font-bold">Perlindungan database</h3><p className="text-sm text-[#718074]">Restore membuat safety backup sebelum mengganti database. Lakukan saat aplikasi tidak menerima transaksi.</p></div><button disabled={busy} onClick={()=>void create()} className="rounded-xl bg-[#315B43] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?'Memproses…':'Buat backup sekarang'}</button></div><div className="flex flex-wrap items-end gap-4 rounded-2xl border border-[#E5EAE3] bg-white p-5"><div className="min-w-52 flex-1"><h3 className="font-bold">Backup harian otomatis</h3><p className="text-sm text-[#718074]">Server harus tetap aktif pada waktu yang dipilih. Backup yang terlewat akan dibuat ketika server kembali online.</p><label className="mt-3 block text-sm">Waktu lokal server<input type="time" value={schedule.timeOfDay} onChange={e=>setSchedule({...schedule,timeOfDay:e.target.value})} className="mt-1 block rounded-xl border p-2"/></label>{schedule.lastRunAt&&<p className="mt-2 text-xs text-[#718074]">Terakhir: {new Date(schedule.lastRunAt).toLocaleString('id-ID')}</p>}{schedule.lastError&&<p role="alert" className="mt-2 text-xs text-red-700">Backup terakhir gagal: {schedule.lastError}</p>}</div><label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={schedule.enabled} onChange={e=>setSchedule({...schedule,enabled:e.target.checked})}/>Aktifkan</label><button disabled={busy} onClick={()=>void saveSchedule(schedule)} className="rounded-xl border px-4 py-2 text-sm font-semibold">Simpan jadwal</button></div>{error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}{message&&<p role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{message}</p>}<div className="rounded-2xl border border-[#E5EAE3] bg-white p-5"><h3 className="mb-3 font-bold">Backup tersedia</h3>{loading?<p className="text-sm text-[#718074]">Memuat…</p>:!backups.length?<p className="text-sm text-[#718074]">Belum ada backup.</p>:<div className="divide-y divide-[#EDF0EB]">{backups.map((backup,index)=><div key={String(backup.name||index)} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-semibold">{String(backup.name)}</p><p className="text-xs text-[#718074]">{new Date(String(backup.createdAt)).toLocaleString('id-ID')} · {(Number(backup.size)/1024/1024).toFixed(2)} MB</p></div><button disabled={busy} onClick={()=>void restore(String(backup.name))} className="rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">Pulihkan</button></div>)}</div>}<label className="mt-5 block max-w-sm text-sm font-semibold">Ketik RESTORE sebelum pemulihan<input className="mt-1 w-full rounded-xl border border-[#DDE5DC] px-3 py-2.5" value={confirmRestore} onChange={event=>setConfirmRestore(event.target.value)}/></label></div></section>;
};

const PointOfSale: React.FC<{  token: string | null; sales: RecordItem[]; setSales: React.Dispatch<React.SetStateAction<RecordItem[]>> }> = ({ token, sales, setSales }) => {
  const [medicines,setMedicines]=useState<RecordItem[]>([]),[search,setSearch]=useState(''),[cart,setCart]=useState<Record<string,number>>({}),[cameraOn,setCameraOn]=useState(false),[cameraError,setCameraError]=useState(''),[payment,setPayment]=useState('cash'),[discount,setDiscount]=useState('0'),[rx,setRx]=useState(''),[returnMedicine,setReturnMedicine]=useState(''),[returnQuantity,setReturnQuantity]=useState('1'),[returnReason,setReturnReason]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  const videoRef=useRef<HTMLVideoElement|null>(null),streamRef=useRef<MediaStream|null>(null);
  useEffect(()=>{if(!cameraOn)return;let cancelled=false;let frame=0;const stop=()=>{cancelled=true;if(frame)cancelAnimationFrame(frame);streamRef.current?.getTracks().forEach(track=>track.stop());streamRef.current=null;if(videoRef.current)videoRef.current.srcObject=null;};void (async()=>{try{if(!navigator.mediaDevices?.getUserMedia)throw new Error('Kamera tidak tersedia; gunakan input barcode manual.');if(!('BarcodeDetector' in window))throw new Error('Browser tidak mendukung pemindaian barcode; gunakan input manual.');const Detector=(window as Window & {BarcodeDetector:new(options:{formats:string[]})=>{detect(source:HTMLVideoElement):Promise<Array<{rawValue:string}>>}}).BarcodeDetector;const detector=new Detector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf','qr_code']});const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});if(cancelled){stream.getTracks().forEach(track=>track.stop());return;}streamRef.current=stream;if(videoRef.current){videoRef.current.srcObject=stream;await videoRef.current.play();}const scan=async()=>{if(cancelled||!videoRef.current)return;try{const codes=await detector.detect(videoRef.current);if(codes[0]?.rawValue){const code=codes[0].rawValue.trim();const match=medicines.find(item=>String(item.barcode||'').toLowerCase()===code.toLowerCase());if(match){setCart(current=>({...current,[String(match.id)]:Math.min(Number(match.totalStock),Number(current[String(match.id)]||0)+1)}));setSearch('');setNotice(`Barcode cocok: ${String(match.name)} ditambahkan.`);}else{setSearch(code);setCameraError(`Barcode ${code} belum cocok dengan obat. Silakan periksa SKU.`);}setCameraOn(false);return;}}catch{}frame=requestAnimationFrame(()=>{void scan();});};void scan();}catch(e){if(!cancelled)setCameraError(e instanceof Error?e.message:'Kamera gagal dibuka; gunakan input manual.');}})();return stop;},[cameraOn,medicines]);
  const refresh = async () => { const response=await fetch('/api/medicines');const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Gagal memuat katalog');setMedicines(payload.data||[]); };
  useEffect(()=>{void refresh().catch(e=>setError(e.message));void fetch('/api/pos/sales',{headers}).then(r=>r.json()).then(p=>{if(p.success)setSales(p.data||[]);}).catch(()=>{});},[]);
  const selected=medicines.filter(m=>cart[String(m.id)]);const needsRx=selected.some(m=>Boolean(m.requiresPrescription));
  const submit=async()=>{setBusy(true);setError('');setNotice('');try{const response=await fetch('/api/pos/sales',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({items:selected.map(m=>({medicineId:m.id,quantity:cart[String(m.id)]})),paymentMethod:payment,discount:Number(discount),...(needsRx?{prescriptionId:rx}:{})})});const payload=await response.json();if(!response.ok||!payload.success)throw new Error(payload.message||'Transaksi gagal disimpan.');setNotice(`Transaksi ${payload.data.invoiceNumber} berhasil. Total Rp ${Number(payload.data.total).toLocaleString('id-ID')}`);setCart({});setRx('');await refresh();const latest=await fetch('/api/pos/sales',{headers});const latestPayload=await latest.json();if(latest.ok&&latestPayload.success)setSales(latestPayload.data||[]);}catch(e){setError(e instanceof Error?e.message:'Transaksi gagal');}finally{setBusy(false);}};
  const filtered=medicines.filter(m=>String(m.name).toLowerCase().includes(search.toLowerCase())||String(m.barcode||'').toLowerCase().includes(search.toLowerCase()));
  return <div className="grid gap-5 xl:grid-cols-2"><section className="space-y-4 rounded-2xl border border-[#E5EAE3] bg-white p-5"><h3 className="text-lg font-bold">Kasir penjualan</h3>{error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}<div className="flex gap-2"><input autoFocus className="min-w-0 flex-1 rounded-xl border p-3" placeholder="Cari nama atau pindai barcode / SKU" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&filtered.length===1){e.preventDefault();const item=filtered[0];setCart({...cart,[String(item.id)]:Math.min(Number(item.totalStock),Number(cart[String(item.id)]||0)+1)});setSearch('');}}}/><button type="button" onClick={()=>{setCameraError('');setCameraOn(!cameraOn);}} className="shrink-0 rounded-xl border px-3 text-sm font-semibold">{cameraOn?'Tutup kamera':'Pindai kamera'}</button></div>{cameraOn&&<div className="space-y-2 rounded-xl bg-[#F7F9F5] p-3"><video ref={videoRef} playsInline muted className="max-h-64 w-full rounded-lg bg-black"/><p className="text-xs text-[#718074]">Arahkan kamera ke barcode. Pastikan menggunakan HTTPS atau localhost dan izin kamera diberikan.</p></div>}{cameraError&&<p role="status" className="text-xs text-amber-800">{cameraError}</p>}<div className="max-h-72 space-y-2 overflow-y-auto">{filtered.map(m=><div key={String(m.id)} className="flex items-center justify-between gap-2 rounded-xl bg-[#F7F9F5] p-3"><div><p className="font-semibold">{String(m.name)}</p><p className="text-xs">Stok {String(m.totalStock)} · Rp {Number(m.sellingPrice).toLocaleString('id-ID')}</p></div><input aria-label={`Jumlah ${String(m.name)}`} type="number" min="0" max={Number(m.totalStock)} value={cart[String(m.id)]||0} onChange={e=>setCart({...cart,[String(m.id)]:Math.min(Number(m.totalStock),Math.max(0,Number(e.target.value)))})} className="w-20 rounded-lg border p-2"/></div>)}</div><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Pembayaran<select className="mt-1 w-full rounded-xl border p-2" value={payment} onChange={e=>setPayment(e.target.value)}><option value="cash">Tunai</option><option value="card">Kartu</option><option value="qris">QRIS</option><option value="bank_transfer">Transfer bank</option></select></label><label className="text-sm">Diskon<input type="number" min="0" step="1" value={discount} onChange={e=>setDiscount(e.target.value)} className="mt-1 w-full rounded-xl border p-2"/></label></div>{needsRx&&<label className="block text-sm">ID resep yang sudah disetujui<input required value={rx} onChange={e=>setRx(e.target.value)} className="mt-1 w-full rounded-xl border p-2"/></label>}<button disabled={busy||!selected.length||(needsRx&&!rx)} onClick={()=>void submit()} className="rounded-xl bg-[#315B43] px-4 py-3 font-semibold text-white disabled:opacity-50">{busy?'Menyimpan…':'Selesaikan penjualan'}</button></section><section className="rounded-2xl border border-[#E5EAE3] bg-white p-5"><h3 className="mb-3 text-lg font-bold">Penjualan terbaru</h3>{sales.slice(0,10).map((s,i)=><div key={String(s.id||i)} className="border-b py-3 text-sm"><p className="font-semibold">{formatValue(s.invoice_number)} · Rp {formatValue(s.total)}</p><p className="text-xs text-[#718074]">{formatValue(s.sold_at)} · {formatValue(s.payment_method)}</p><div className="mt-2 flex flex-wrap gap-2"><select className="rounded-lg border px-2 py-1" value={returnMedicine} onChange={e=>setReturnMedicine(e.target.value)}><option value="">Pilih item retur</option>{(Array.isArray(s.items)?s.items as RecordItem[]:[]).map((item,j)=><option key={j} value={String(item.medicine_id)}>{String(item.medicine_name)} · qty {String(item.quantity)}</option>)}</select><input className="w-20 rounded-lg border px-2 py-1" type="number" min="1" step="1" value={returnQuantity} onChange={e=>setReturnQuantity(e.target.value)}/><input className="min-w-32 flex-1 rounded-lg border px-2 py-1" placeholder="Alasan retur" value={returnReason} onChange={e=>setReturnReason(e.target.value)}/><button className="rounded-lg border border-red-200 px-2 py-1 font-semibold text-red-700" disabled={busy||!returnMedicine||!returnReason.trim()} onClick={()=>{setBusy(true);setError('');void fetch(`/api/pos/sales/${encodeURIComponent(String(s.id))}/returns`,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({medicineId:returnMedicine,quantity:Number(returnQuantity),reason:returnReason})}).then(async response=>{const result=await response.json();if(!response.ok||!result.success)throw new Error(result.message||'Retur gagal.');setNotice(`Retur tersimpan · refund Rp ${Number(result.data.refundAmount).toLocaleString('id-ID')}`);setReturnMedicine('');setReturnReason('');await refresh();const latest=await fetch('/api/pos/sales',{headers});const p=await latest.json();if(p.success)setSales(p.data||[]);}).catch(e=>setError(e instanceof Error?e.message:'Retur gagal.')).finally(()=>setBusy(false));}}>Retur</button></div></div>)}</section></div>;
};

const ReportDetailPanel: React.FC<{  loading: boolean; error: string; records: RecordItem[] }> = ({ loading, error, records }) => {
  if (loading) return <p className="rounded-xl bg-white p-6 text-sm text-[#78877A]">Memuat laporan…</p>;
  if (error) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">{error}</p>;
  const data = records[0] || {};
  const groups = Object.entries(data);
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{groups.map(([key,value]) => <section key={key} className="rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-sm"><h3 className="mb-3 font-bold capitalize">{key.replace(/([A-Z])/g,' $1')}</h3>{Array.isArray(value) ? value.length ? <div className="space-y-2">{value.map((row,index)=><div key={index} className="rounded-lg bg-[#F7F9F5] p-3 text-sm">{typeof row === 'object' && row !== null ? Object.entries(row).map(([k,v])=><p key={k}><span className="font-semibold">{LABELS[k]||k}:</span> {formatValue(v)}</p>) : formatValue(row)}</div>)}</div> : <p className="text-sm text-[#829084]">Belum ada data.</p> : typeof value === 'object' && value !== null ? <dl className="space-y-2">{Object.entries(value as Record<string,unknown>).map(([k,v])=><div key={k} className="flex justify-between gap-3 text-sm"><dt className="text-[#718074]">{LABELS[k]||k}</dt><dd className="font-semibold">{formatValue(v)}</dd></div>)}</dl> : <p className="text-2xl font-bold text-[#315B43]">{formatValue(value)}</p>}</section>)}</div>;
};

const OrdersPanel: React.FC<{ 
  records: RecordItem[]; loading: boolean; error: string; busyId: string | null;
  onAction: (id: string, action: 'payment' | 'prescription' | 'status', body: Record<string, unknown>) => void;
}> = ({ records, loading, error, busyId, onAction }) => {
  const field = 'rounded-xl border border-[#DDE5DC] bg-white px-3 py-2 text-sm';
  if (loading) return <p className="rounded-xl bg-white p-6 text-sm text-[#78877A]">Memuat pesanan…</p>;
  if (error) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">{error}</p>;
  return <div className="space-y-4">{records.length ? records.map((order) => {
    const id = String(order.id || ''), items = Array.isArray(order.items) ? order.items as RecordItem[] : [];
    const waitingPrescription = order.orderStatus === 'pending_prescription';
    const waitingPayment = order.paymentStatus === 'verifying';
    const busy = busyId === id;
    return <article key={id} className="rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold">{formatValue(order.invoiceNumber)} · {formatValue(order.customerName)}</h3><p className="mt-1 text-xs text-[#718074]">{formatValue(order.customerPhone)} · {formatValue(order.createdAt)}</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold">Bayar: {formatValue(order.paymentStatus)}</span><span className="rounded-full bg-[#F0F5EF] px-3 py-1 text-xs font-semibold">Pesanan: {formatValue(order.orderStatus)}</span></div></div>
      <div className="mt-3 space-y-1 text-sm text-[#526054]">{items.map((item,index)=><p key={index}>{formatValue(item.medicineName)} × {formatValue(item.quantity)}</p>)}<p className="font-bold">Total Rp {formatValue(order.grandTotal)}</p>{Boolean(order.paymentProofUrl) && <a className="text-[#315B43] underline" href={String(order.paymentProofUrl)} target="_blank" rel="noreferrer">Lihat bukti pembayaran</a>}{Boolean(order.prescriptionUrl) && <a className="ml-3 text-[#315B43] underline" href={String(order.prescriptionUrl)} target="_blank" rel="noreferrer">Lihat resep</a>}</div>
      {(waitingPayment || waitingPrescription || !['completed','cancelled','prescription_rejected'].includes(String(order.orderStatus))) && <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EDF0EB] pt-4">
        {waitingPayment && <><button disabled={busy} className="rounded-xl bg-[#315B43] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50" onClick={()=>onAction(id,'payment',{isAccepted:true})}>Setujui pembayaran</button><button disabled={busy} className="rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50" onClick={()=>onAction(id,'payment',{isAccepted:false,reason:'Bukti pembayaran ditolak oleh petugas'})}>Tolak pembayaran</button></>}
        {waitingPrescription && <><button disabled={busy} className="rounded-xl bg-[#315B43] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50" onClick={()=>onAction(id,'prescription',{isAccepted:true})}>Setujui resep</button><button disabled={busy} className="rounded-xl border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50" onClick={()=>onAction(id,'prescription',{isAccepted:false,reason:'Resep ditolak oleh apoteker'})}>Tolak resep</button></>}
        {!waitingPrescription && <><select aria-label="Status pesanan" className={field} defaultValue="" onChange={(event)=>{if(event.target.value)onAction(id,'status',{orderStatus:event.target.value});}}><option value="">Ubah status…</option><option value="processing">Diproses</option><option value="shipped">Dikirim</option><option value="ready_for_pickup">Siap diambil</option><option value="completed">Selesai</option><option value="cancelled">Batalkan</option></select><span className="self-center text-xs text-[#89948A]">{busy?'Menyimpan…':''}</span></>}
      </div>}
    </article>;
  }) : <div className="rounded-2xl border border-[#E5EAE3] bg-white p-10 text-center text-sm text-[#718074]">Belum ada pesanan.</div>}</div>;
};

const sessionId = (session: RecordItem | null) => session ? String(session.id ?? '') : '';
const CashierPanel: React.FC<{
  loading: boolean; error: string; sessions: RecordItem[]; session: RecordItem | null; transactions: RecordItem[];
  canManage: boolean; actionError: string; actionSuccess: string; actionLoading: boolean;
  openFloat: string; setOpenFloat: (value: string) => void; closingCount: string; setClosingCount: (value: string) => void;
  transactionType: 'in' | 'out'; setTransactionType: (value: 'in' | 'out') => void; transactionAmount: string; setTransactionAmount: (value: string) => void;
  transactionNote: string; setTransactionNote: (value: string) => void; refresh: () => void; onOpen: () => void; onClose: () => void; onTransaction: () => void;
}> = (props) => {
  const field = 'w-full rounded-xl border border-[#DDE5DC] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#6D8B70]';
  const button = 'rounded-xl bg-[#315B43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#264936] disabled:cursor-not-allowed disabled:opacity-50';
  const sessionKey = (item: RecordItem, index: number) => String(item.id ?? index);
  const renderList = (rows: RecordItem[], empty: string) => rows.length ? <div className="divide-y divide-[#EDF0EB]">{rows.map((row, index) => <div key={sessionKey(row, index)} className="grid gap-1 px-4 py-3 text-sm sm:grid-cols-3">{Object.entries(row).filter(([key]) => !['password', 'token'].includes(key)).slice(0, 6).map(([key, value]) => <p key={key} className="truncate text-[#526054]"><span className="font-semibold text-[#758276]">{LABELS[key] || key}: </span>{formatValue(value)}</p>)}</div>)}</div> : <p className="px-4 py-8 text-center text-sm text-[#829084]">{empty}</p>;
  return <div className="space-y-5">
    {props.error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{props.error} <button onClick={props.refresh} className="ml-2 font-bold underline">Coba lagi</button></div>}
    {props.actionError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{props.actionError}</div>}
    {props.actionSuccess && <div role="status" className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{props.actionSuccess}</div>}
    {props.loading && <p className="rounded-xl bg-white p-4 text-sm text-[#78877A]">Memuat data kas…</p>}
    {!props.session ? <section className="rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-sm"><h3 className="font-bold">Buka sesi kas</h3><p className="mt-1 text-sm text-[#718074]">Tidak ada sesi kas terbuka milik Anda.</p>{props.canManage ? <form className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); props.onOpen(); }}><label className="flex-1 text-sm font-semibold">Saldo awal / float<input required min="0" step="1" type="number" value={props.openFloat} onChange={(event) => props.setOpenFloat(event.target.value)} className={`${field} mt-1`} /></label><button disabled={props.actionLoading || !props.openFloat} className={button}>{props.actionLoading ? 'Menyimpan…' : 'Buka sesi'}</button></form> : <p className="mt-3 text-sm text-[#829084]">Peran Anda tidak dapat membuka sesi kas.</p>}</section> : <>
      <section className="rounded-2xl border border-[#D9E5D7] bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-[#78907A]">Sesi kas Anda</p><h3 className="mt-1 font-bold">#{sessionId(props.session)}</h3></div><span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-800">Terbuka</span></div>
      {props.canManage && <div className="mt-5 grid gap-5 border-t border-[#EDF0EB] pt-5 lg:grid-cols-2"><form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); props.onTransaction(); }}><div className="grid flex-1 grid-cols-2 gap-2"><label className="text-sm font-semibold">Jenis<select className={`${field} mt-1`} value={props.transactionType} onChange={(event) => props.setTransactionType(event.target.value as 'in' | 'out')}><option value="in">Kas masuk</option><option value="out">Kas keluar</option></select></label><label className="text-sm font-semibold">Jumlah<input required min="1" step="1" type="number" value={props.transactionAmount} onChange={(event) => props.setTransactionAmount(event.target.value)} className={`${field} mt-1`} /></label><label className="col-span-2 text-sm font-semibold">Catatan<input value={props.transactionNote} onChange={(event) => props.setTransactionNote(event.target.value)} className={`${field} mt-1`} /></label></div><button disabled={props.actionLoading || !props.transactionAmount} className={button}>Simpan transaksi</button></form>
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); props.onClose(); }}><label className="flex-1 text-sm font-semibold">Hitung kas akhir<input required min="0" step="1" type="number" value={props.closingCount} onChange={(event) => props.setClosingCount(event.target.value)} className={`${field} mt-1`} /></label><button disabled={props.actionLoading || !props.closingCount} className={button}>Tutup sesi</button></form></div>}</section>
    </>}
    <div className="grid gap-5 xl:grid-cols-2"><section className="overflow-hidden rounded-2xl border border-[#E5EAE3] bg-white"><div className="border-b border-[#EDF0EB] px-4 py-3"><h3 className="font-bold">Transaksi sesi</h3></div>{renderList(props.transactions, 'Belum ada transaksi.')}</section><section className="overflow-hidden rounded-2xl border border-[#E5EAE3] bg-white"><div className="border-b border-[#EDF0EB] px-4 py-3"><h3 className="font-bold">Riwayat sesi kas</h3></div>{renderList(props.sessions, 'Belum ada sesi kas.')}</section></div>
  </div>;
};

const OVERVIEW_CARDS: { title: string; section: Section; endpoint: string; note: string }[] = [
  { title: 'Pengguna', section: 'users', endpoint: '/api/admin/users', note: 'Kelola visibilitas akun' },
  { title: 'Stok & batch', section: 'inventory', endpoint: '/api/inventory/batches', note: 'Pantau persediaan' },
  { title: 'Pembelian', section: 'purchases', endpoint: '/api/purchases', note: 'Pantau penerimaan barang' },
  { title: 'Kasir', section: 'cashier', endpoint: '/api/cash-sessions', note: 'Tinjau sesi kas' },
];

const Overview: React.FC<{ onNavigate: (section: Section) => void }> = ({ onNavigate }) => (
  <>
    <div className="mb-6 rounded-2xl bg-gradient-to-r from-[#315B43] to-[#52795B] p-6 text-white sm:p-8"><p className="text-sm font-medium text-white/75">Ruang kerja administrator</p><h3 className="mt-2 text-2xl font-bold">Operasional apotek, lebih terpantau.</h3><p className="mt-2 max-w-xl text-sm leading-6 text-white/80">Buka modul untuk membaca data terkini dari layanan back-office. Perubahan hanya tersedia bila endpoint server mendukungnya.</p></div>
    <div className="grid gap-4 sm:grid-cols-2">{OVERVIEW_CARDS.map((card) => <button key={card.section} onClick={() => onNavigate(card.section)} className="group rounded-2xl border border-[#E5EAE3] bg-white p-5 text-left shadow-[0_4px_18px_rgba(38,56,43,.04)] transition hover:-translate-y-0.5 hover:border-[#C9D8C8] hover:shadow-md"><div className="flex items-start justify-between"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF4EC] text-lg text-[#52795B]">↗</span><span className="text-[#91A095] transition group-hover:translate-x-1">→</span></div><h4 className="mt-4 font-bold">{card.title}</h4><p className="mt-1 text-sm text-[#7D8A7F]">{card.note}</p><p className="mt-3 text-xs text-[#99A39A]">{card.endpoint}</p></button>)}</div>
    <div className="mt-5 rounded-xl border border-[#E7ECE5] bg-white px-5 py-4 text-sm text-[#718074]"><span className="font-semibold text-[#465A49]">Modul tersedia:</span> pemasok, resep, serta laporan back-office.</div>
  </>
);

export default AdminBackoffice;
