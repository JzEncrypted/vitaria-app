import React, { useCallback, useEffect, useState } from 'react';

type Props = { token: string | null; role: string; onDone: () => void };
type Item = Record<string, unknown>;
type Tab = 'users' | 'categories' | 'suppliers';

const supportedRoles = ['customer', 'staff', 'admin', 'ttk', 'pharmacist', 'cashier', 'owner'];
const tabs: { id: Tab; label: string }[] = [
  { id: 'users', label: 'Pengguna' },
  { id: 'categories', label: 'Kategori' },
  { id: 'suppliers', label: 'Pemasok' },
];
const inputClass = 'w-full rounded-xl border border-[#DDE5DC] bg-white px-3 py-2.5 text-sm outline-none transition focus:border-[#6D8B70] focus:ring-2 focus:ring-[#E8F0E5]';
const buttonClass = 'rounded-xl bg-[#315B43] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#264936] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryClass = 'rounded-xl border border-[#DDE5DC] bg-white px-4 py-2.5 text-sm font-semibold text-[#385944] transition hover:bg-[#F5F8F3] disabled:opacity-50';

function rowsFrom(payload: unknown): Item[] {
  if (Array.isArray(payload)) return payload.filter((row): row is Item => !!row && typeof row === 'object');
  if (payload && typeof payload === 'object') {
    const data = (payload as Item).data;
    if (Array.isArray(data)) return data.filter((row): row is Item => !!row && typeof row === 'object');
  }
  return [];
}

const display = (value: unknown) => value === null || value === undefined || value === '' ? '—' : String(value);

export const BackofficeAdminForms: React.FC<Props> = ({ token, role, onDone }) => {
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Item[]>([]);
  const [suppliers, setSuppliers] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [userEdit, setUserEdit] = useState<Item | null>(null);
  const [categoryEdit, setCategoryEdit] = useState<Item | null>(null);
  const [supplierEdit, setSupplierEdit] = useState<Item | null>(null);

  const request = useCallback(async (path: string, method = 'GET', body?: Item) => {
    const response = await fetch(path, {
      method,
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await response.json().catch(() => ({})) as Item;
    if (!response.ok || payload.success === false) {
      throw new Error(typeof payload.message === 'string' ? payload.message : `Permintaan gagal (HTTP ${response.status}).`);
    }
    return payload;
  }, [token]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [userData, categoryData, supplierData] = await Promise.all([
        request('/api/admin/users'), request('/api/categories'), request('/api/suppliers'),
      ]);
      setUsers(rowsFrom(userData));
      setCategories(rowsFrom(categoryData));
      setSuppliers(rowsFrom(supplierData));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat terhubung ke server.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { void refresh(); }, [refresh]);

  const mutate = async (path: string, method: string, body: Item | undefined, success: string) => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = await request(path, method, body);
      setNotice(typeof payload.message === 'string' ? payload.message : success);
      setUserEdit(null);
      setCategoryEdit(null);
      setSupplierEdit(null);
      await refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat terhubung ke server.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const formSubmit = (handler: (form: HTMLFormElement) => Promise<unknown>) => (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handler(event.currentTarget);
  };

  const field = (label: string, name: string, value?: string, type = 'text', required = false) => (
    <label className="block text-sm font-semibold text-[#465A49]">{label}
      <input className={`${inputClass} mt-1.5 font-normal`} name={name} type={type} defaultValue={value} required={required} />
    </label>
  );
  const roleSelect = (value?: string) => (
    <label className="block text-sm font-semibold text-[#465A49]">Peran
      <select name="role" defaultValue={value || 'staff'} className={`${inputClass} mt-1.5 font-normal`} required>
        {supportedRoles.map((item) => <option key={item} value={item}>{item}</option>)}
      </select>
    </label>
  );
  const val = (form: HTMLFormElement, name: string) => String(new FormData(form).get(name) || '').trim();
  const editable = role === 'admin' || role === 'owner';

  return (
    <div className="min-h-full bg-[#F5F7F3] px-4 py-5 text-[#26382B] sm:px-8 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-[.16em] text-[#76917B]">Vitaria · Back-office</p><h1 className="mt-1 text-2xl font-bold tracking-tight">Administrasi data</h1><p className="mt-1 text-sm text-[#718074]">Kelola akun, kategori, dan data pemasok.</p></div>
          <button type="button" onClick={onDone} className={secondaryClass}>Selesai</button>
        </header>
        <nav aria-label="Bagian administrasi" className="mb-5 flex gap-2 overflow-x-auto rounded-2xl border border-[#E5EAE3] bg-white p-2">
          {tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} aria-pressed={tab === item.id} className={`shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${tab === item.id ? 'bg-[#315B43] text-white' : 'text-[#536456] hover:bg-[#F2F6F0]'}`}>{item.label}</button>)}
          <button type="button" onClick={() => void refresh()} disabled={loading} className="ml-auto shrink-0 rounded-xl px-3 py-2 text-sm font-semibold text-[#385944] hover:bg-[#F2F6F0] disabled:opacity-50">{loading ? 'Memuat…' : 'Perbarui'}</button>
        </nav>
        {!editable && <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Akun dan kategori hanya dapat diubah oleh admin. Akses pemasok mengikuti izin server.</p>}
        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="mb-4 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-800">{notice}</div>}
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,.8fr)]">
          {tab === 'users' && <>
            <section className="overflow-hidden rounded-2xl border border-[#E5EAE3] bg-white shadow-sm">
              <div className="border-b border-[#EDF0EB] px-5 py-4"><h2 className="font-bold">Pengguna terdaftar</h2><p className="mt-1 text-xs text-[#829084]">{users.length} akun · Email hanya ditampilkan dan tidak dapat diedit.</p></div>
              {loading ? <p className="p-6 text-sm text-[#78877A]">Memuat akun…</p> : users.length === 0 ? <p className="p-6 text-sm text-[#78877A]">Belum ada data pengguna.</p> : <div className="divide-y divide-[#EDF0EB]">{users.map((user, index) => <article key={String(user.id ?? index)} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div className="min-w-0"><p className="truncate font-semibold">{display(user.name)}</p><p className="truncate text-sm text-[#718074]">{display(user.email)} · {display(user.phone)}</p><span className="mt-1 inline-flex rounded-full bg-[#F0F5EF] px-2.5 py-1 text-xs font-semibold text-[#57765C]">{display(user.role)}</span></div>{editable && <button type="button" onClick={() => { setUserEdit(user); window.setTimeout(() => document.getElementById('user-edit-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0); }} className={secondaryClass}>Ubah</button>}</article>)}</div>}
            </section>
            {editable && <section id="user-edit-form" className="rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-sm"><h2 className="font-bold">{userEdit ? `Ubah pengguna: ${display(userEdit.name)}` : 'Buat pengguna'}</h2><p className="mt-1 text-sm text-[#718074]">{userEdit ? 'Ubah nama, telepon, atau peran.' : 'Email dan kata sandi wajib untuk akun baru.'}</p>
              <form key={userEdit ? `edit-${String(userEdit.id)}` : 'create-user'} className="mt-4 space-y-3" onSubmit={formSubmit(async (form) => {
                const body: Item = { name: val(form, 'name'), phone: val(form, 'phone'), role: val(form, 'role') };
                const id = userEdit?.id;
                if (userEdit) return mutate(`/api/admin/users/${encodeURIComponent(String(id))}`, 'PATCH', body, 'Data pengguna berhasil diperbarui.');
                body.email = val(form, 'email'); body.password = val(form, 'password');
                return mutate('/api/admin/users', 'POST', body, 'Pengguna berhasil dibuat.');
              })}>
                {field('Nama', 'name', String(userEdit?.name || ''), 'text', true)}
                {!userEdit && <>{field('Email', 'email', '', 'email', true)}{field('Kata sandi (minimal 6 karakter)', 'password', '', 'password', true)}</>}
                {field('Telepon', 'phone', String(userEdit?.phone || ''))}{roleSelect(String(userEdit?.role || 'staff'))}
                <div className="flex flex-wrap gap-2 pt-1"><button disabled={saving} className={buttonClass}>{saving ? 'Menyimpan…' : userEdit ? 'Simpan perubahan' : 'Buat akun'}</button>{userEdit && <button type="button" onClick={() => setUserEdit(null)} className={secondaryClass}>Batal</button>}</div>
              </form>
            </section>}
          </>}
          {tab === 'categories' && <>
            <section className="overflow-hidden rounded-2xl border border-[#E5EAE3] bg-white shadow-sm"><div className="border-b border-[#EDF0EB] px-5 py-4"><h2 className="font-bold">Kategori</h2><p className="mt-1 text-xs text-[#829084]">{categories.length} kategori</p></div>
              {loading ? <p className="p-6 text-sm text-[#78877A]">Memuat kategori…</p> : categories.length === 0 ? <p className="p-6 text-sm text-[#78877A]">Belum ada kategori.</p> : <div className="divide-y divide-[#EDF0EB]">{categories.map((item, index) => <article key={String(item.id ?? index)} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-semibold">{display(item.name)}</p><p className="mt-1 text-sm text-[#718074]">{display(item.description)}</p></div>{editable && <div className="flex gap-2"><button type="button" onClick={() => setCategoryEdit(item)} className={secondaryClass}>Ubah</button><button type="button" disabled={saving} onClick={() => { if (window.confirm(`Hapus kategori “${String(item.name)}”?`)) void mutate(`/api/categories/${encodeURIComponent(String(item.id))}`, 'DELETE', undefined, 'Kategori berhasil dihapus.'); }} className="rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">Hapus</button></div>}</article>)}</div>}
            </section>
            {editable && <section className="rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-sm"><h2 className="font-bold">{categoryEdit ? 'Ubah kategori' : 'Tambah kategori'}</h2><form className="mt-4 space-y-3" onSubmit={formSubmit(async (form) => mutate(categoryEdit ? `/api/categories/${encodeURIComponent(String(categoryEdit.id))}` : '/api/categories', categoryEdit ? 'PUT' : 'POST', { name: val(form, 'name'), description: val(form, 'description') }, categoryEdit ? 'Kategori berhasil diperbarui.' : 'Kategori berhasil dibuat.'))}>{field('Nama kategori', 'name', String(categoryEdit?.name || ''), 'text', true)}<label className="block text-sm font-semibold text-[#465A49]">Deskripsi<textarea name="description" defaultValue={String(categoryEdit?.description || '')} rows={3} maxLength={500} className={`${inputClass} mt-1.5 font-normal`} /></label><div className="flex gap-2"><button disabled={saving} className={buttonClass}>{saving ? 'Menyimpan…' : categoryEdit ? 'Simpan perubahan' : 'Tambah kategori'}</button>{categoryEdit && <button type="button" onClick={() => setCategoryEdit(null)} className={secondaryClass}>Batal</button>}</div></form></section>}
          </>}
          {tab === 'suppliers' && <>
            <section className="overflow-hidden rounded-2xl border border-[#E5EAE3] bg-white shadow-sm"><div className="border-b border-[#EDF0EB] px-5 py-4"><h2 className="font-bold">Pemasok</h2><p className="mt-1 text-xs text-[#829084]">{suppliers.length} pemasok</p></div>{loading ? <p className="p-6 text-sm text-[#78877A]">Memuat pemasok…</p> : suppliers.length === 0 ? <p className="p-6 text-sm text-[#78877A]">Belum ada pemasok.</p> : <div className="divide-y divide-[#EDF0EB]">{suppliers.map((item, index) => <article key={String(item.id ?? index)} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{display(item.name)}</p><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.active ? 'bg-green-50 text-green-800' : 'bg-gray-100 text-gray-600'}`}>{item.active ? 'Aktif' : 'Diarsipkan'}</span></div><p className="mt-1 text-sm text-[#718074]">{display(item.contactName)} · {display(item.phone)} · {display(item.email)}</p></div><div className="flex gap-2"><button type="button" onClick={() => setSupplierEdit(item)} className={secondaryClass}>Ubah</button>{Boolean(item.active) && <button type="button" disabled={saving} onClick={() => { if (window.confirm(`Arsipkan pemasok “${String(item.name)}”?`)) void mutate(`/api/suppliers/${encodeURIComponent(String(item.id))}`, 'DELETE', undefined, 'Pemasok berhasil diarsipkan.'); }} className="rounded-xl border border-amber-200 px-3 py-2 text-sm font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50">Arsipkan</button>}</div></article>)}</div>}</section>
            <section className="rounded-2xl border border-[#E5EAE3] bg-white p-5 shadow-sm"><h2 className="font-bold">{supplierEdit ? 'Ubah pemasok' : 'Tambah pemasok'}</h2><form className="mt-4 space-y-3" onSubmit={formSubmit(async (form) => {
              const body: Item = { name: val(form, 'name'), contactName: val(form, 'contactName'), phone: val(form, 'phone'), email: val(form, 'email'), address: val(form, 'address'), notes: val(form, 'notes') };
              return supplierEdit ? mutate(`/api/suppliers/${encodeURIComponent(String(supplierEdit.id))}`, 'PUT', body, 'Data pemasok berhasil diperbarui.') : mutate('/api/suppliers', 'POST', body, 'Pemasok berhasil dibuat.');
            })}>{field('Nama pemasok', 'name', String(supplierEdit?.name || ''), 'text', true)}{field('Nama kontak', 'contactName', String(supplierEdit?.contactName || ''))}{field('Telepon', 'phone', String(supplierEdit?.phone || ''))}{field('Email', 'email', String(supplierEdit?.email || ''), 'email')}{field('Alamat', 'address', String(supplierEdit?.address || ''))}<label className="block text-sm font-semibold text-[#465A49]">Catatan<textarea name="notes" defaultValue={String(supplierEdit?.notes || '')} rows={2} className={`${inputClass} mt-1.5 font-normal`} /></label><div className="flex gap-2"><button disabled={saving} className={buttonClass}>{saving ? 'Menyimpan…' : supplierEdit ? 'Simpan perubahan' : 'Tambah pemasok'}</button>{supplierEdit && <button type="button" onClick={() => setSupplierEdit(null)} className={secondaryClass}>Batal</button>}</div></form></section>
          </>}
        </div>
      </div>
    </div>
  );
};

export default BackofficeAdminForms;
