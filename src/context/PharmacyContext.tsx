import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { PharmacyMedicine, StockMovement, PharmacyInfo, User } from '../types';
import { initialPharmacyInfo } from '../data/initialMockData';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';

interface PharmacyStats {
  totalMedicines: number;
  totalStock: number;
  lowStockCount: number;
  nearExpiryCount: number;
  totalCustomers: number;
}

interface PharmacyContextType {
  medicines: PharmacyMedicine[];
  stockMovements: StockMovement[];
  pharmacyInfo: PharmacyInfo;
  customers: User[];
  stats: PharmacyStats;
  addMedicine: (data: Omit<PharmacyMedicine, 'id'>) => Promise<void>;
  updateMedicine: (id: string, data: Partial<PharmacyMedicine>) => Promise<void>;
  adjustStock: (
    medicineId: string,
    quantityChanged: number,
    type: 'in' | 'out' | 'adjustment',
    reason: string,
    staffName: string
  ) => Promise<void>;
  refreshMedicines: () => Promise<void>;
  updatePharmacyInfo: (data: Partial<PharmacyInfo>) => void;
  resetPharmacyData: () => void;
}

const PharmacyContext = createContext<PharmacyContextType | undefined>(undefined);

export const PharmacyProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const { token } = useAuth();

  const [medicines, setMedicines] = useState<PharmacyMedicine[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [pharmacyInfo, setPharmacyInfo] = useState<PharmacyInfo>(initialPharmacyInfo);
  const [customers, setCustomers] = useState<User[]>([]);

  // Load the live medicine catalog from the Supabase PostgreSQL API
  const fetchMedicines = async () => {
    try {
      const res = await fetch('/api/medicines');
      if (!res.ok) throw new Error('Gagal memuat katalog obat.');
      const json = await res.json();
      if (!json.success || !Array.isArray(json.data)) {
        throw new Error(json.message || 'Gagal memuat katalog obat.');
      }
      setMedicines(json.data);
    } catch (err) {
      setMedicines([]);
      console.warn('Failed to fetch medicines from PostgreSQL API:', err);
    }
  };

  const refreshMedicines = async () => {
    await fetchMedicines();
  };

  const fetchUsers = async () => {
    try {
      if (!token) return;
      const headers: Record<string, string> = {};
      headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/users', { headers });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setCustomers(json.data);
        }
      }
    } catch {}
  };

  useEffect(() => {
    fetchMedicines();
    fetchUsers();
  }, [token]);

  // Operational stats
  const stats: PharmacyStats = useMemo(() => {
    const totalMedicines = medicines.length;
    const totalStock = medicines.reduce((sum, m) => sum + m.totalStock, 0);
    const lowStockCount = medicines.filter((m) => m.totalStock <= m.minStock).length;

    // Check near expiry (e.g. within 60 days of Nov 2026)
    const today = new Date('2026-11-03');
    const sixtyDaysLater = new Date(today);
    sixtyDaysLater.setDate(sixtyDaysLater.getDate() + 60);

    const nearExpiryCount = medicines.filter((m) => {
      const exp = new Date(m.expiryDate);
      return exp <= sixtyDaysLater;
    }).length;

    return {
      totalMedicines,
      totalStock,
      lowStockCount,
      nearExpiryCount,
      totalCustomers: customers.length
    };
  }, [medicines, customers]);

  const addMedicine = async (data: Omit<PharmacyMedicine, 'id'>) => {
    try {
      const token = localStorage.getItem('vitaria_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch('/api/medicines', {
        method: 'POST',
        headers,
        body: JSON.stringify(data)
      });

      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.message || 'Gagal menyimpan obat.');
      }
      setMedicines((prev) => [json.data, ...prev]);
      showToast(`Obat katalog "${data.name}" berhasil disimpan di database.`, 'success');
    } catch (err) {
      console.warn('API error adding medicine:', err);
      const message = err instanceof Error ? err.message : 'Gagal menyimpan obat.';
      showToast(message, 'danger');
      throw err;
    }
  };

  const updateMedicine = async (id: string, data: Partial<PharmacyMedicine>) => {
    try {
      const token = localStorage.getItem('vitaria_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/medicines/${id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memperbarui obat.');
      }
      await fetchMedicines();
      showToast('Data obat katalog berhasil diperbarui di database.', 'success');
    } catch (err) {
      console.warn('API error updating medicine:', err);
      const message = err instanceof Error ? err.message : 'Gagal memperbarui obat.';
      showToast(message, 'danger');
      throw err;
    }
  };

  const adjustStock = async (
    medicineId: string,
    quantityChanged: number,
    type: 'in' | 'out' | 'adjustment',
    reason: string,
    _staffName: string
  ) => {
    const med = medicines.find((m) => m.id === medicineId);
    if (!med) return;

    const delta = type === 'out' ? -Math.abs(quantityChanged) : type === 'adjustment' ? quantityChanged : Math.abs(quantityChanged);
    if (!Number.isSafeInteger(delta) || delta === 0) {
      showToast('Jumlah perubahan stok tidak valid.', 'danger');
      return;
    }

    try {
      const token = localStorage.getItem('vitaria_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/medicines/${medicineId}/stock`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ quantityChanged: type === 'adjustment' ? Math.abs(quantityChanged) : Math.abs(delta), type, reason })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Gagal memperbarui stok.');
      }
    } catch (err) {
      console.warn('API error adjusting stock:', err);
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui stok.', 'danger');
      return;
    }

    await fetchMedicines();
    showToast(`Stok ${med.name} berhasil diperbarui di database.`, 'success');
  };

  const updatePharmacyInfo = (data: Partial<PharmacyInfo>) => {
    setPharmacyInfo((prev) => ({ ...prev, ...data }));
    showToast('Informasi resmi apotek berhasil disimpan.', 'success');
  };

  const resetPharmacyData = () => {
    fetchMedicines();
    setStockMovements([]);
    setPharmacyInfo(initialPharmacyInfo);
    showToast('Katalog apotek disinkronkan ulang dengan database cloud.', 'info');
  };

  return (
    <PharmacyContext.Provider
      value={{
        medicines,
        stockMovements,
        pharmacyInfo,
        customers,
        stats,
        addMedicine,
        updateMedicine,
        adjustStock,
        refreshMedicines,
        updatePharmacyInfo,
        resetPharmacyData
      }}
    >
      {children}
    </PharmacyContext.Provider>
  );
};

export const usePharmacy = () => {
  const context = useContext(PharmacyContext);
  if (!context) {
    throw new Error('usePharmacy must be used within a PharmacyProvider');
  }
  return context;
};
