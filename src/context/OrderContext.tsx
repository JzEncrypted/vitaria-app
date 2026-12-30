import React, { createContext, useContext, useState, useEffect } from 'react';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';

export type PaymentMethod = 'qris' | 'bank_transfer' | 'cash_on_delivery' | 'cash_in_store';
export type PaymentStatus = 'pending' | 'verifying' | 'paid' | 'failed' | 'refunded';
export type OrderStatus =
  | 'pending_prescription'
  | 'prescription_rejected'
  | 'pending'
  | 'processing'
  | 'shipped'
  | 'ready_for_pickup'
  | 'completed'
  | 'cancelled';
export type DeliveryMethod = 'delivery' | 'pickup';

export interface OrderItem {
  medicineId: string;
  medicineName: string;
  dosageForm: string;
  strength: string;
  category?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  requiresPrescription: boolean;
  instructions?: string;
}

export interface OrderTransaction {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  discount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentProofUrl?: string;
  prescriptionUrl?: string;
  paidAt?: string;
  deliveryMethod: DeliveryMethod;
  shippingAddress?: string;
  courierNotes?: string;
  orderStatus: OrderStatus;
  staffVerifierName?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

interface OrderContextType {
  orders: OrderTransaction[];
  isLoading: boolean;
  createOrder: (payload: {
    items: OrderItem[];
    deliveryMethod: DeliveryMethod;
    shippingAddress?: string;
    courierNotes?: string;
    paymentMethod: PaymentMethod;
    paymentProofUrl?: string;
    prescriptionUrl?: string;
    customerName?: string;
    customerPhone?: string;
  }) => Promise<OrderTransaction>;
  verifyPayment: (orderId: string, isAccepted: boolean, reason?: string) => Promise<void>;
  verifyPrescription: (orderId: string, isAccepted: boolean, reason?: string) => Promise<void>;
  updateOrderStatus: (orderId: string, status: OrderStatus) => Promise<void>;
  refreshOrders: () => Promise<void>;
  exportExcel: () => void;
}

const OrderContext = createContext<OrderContextType | undefined>(undefined);

export const OrderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const { token } = useAuth();
  const [orders, setOrders] = useState<OrderTransaction[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const getAuthHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('vitaria_token');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  const requireAuthToken = () => {
    const token = localStorage.getItem('vitaria_token');
    if (!token) throw new Error('Silakan masuk sebelum melanjutkan.');
    return token;
  };

  // Fetch orders from API with Bearer token
  const refreshOrders = async () => {
    if (!token) {
      setOrders([]);
      return;
    }
    try {
      setIsLoading(true);
      const res = await fetch('/api/orders', { headers: getAuthHeaders() });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !Array.isArray(json.data)) throw new Error(json.message || 'Tidak dapat memuat pesanan.');
      setOrders(json.data);
    } catch (err) {
      console.warn('Failed to load orders from API:', err);
      setOrders([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.removeItem('vitaria_orders');
    } catch {}
    refreshOrders();
  }, [token]);

  const createOrder = async (payload: {
    items: OrderItem[];
    deliveryMethod: DeliveryMethod;
    shippingAddress?: string;
    courierNotes?: string;
    paymentMethod: PaymentMethod;
    paymentProofUrl?: string;
    prescriptionUrl?: string;
    customerName?: string;
    customerPhone?: string;
  }): Promise<OrderTransaction> => {
    const token = requireAuthToken();
    try {
      const res = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !json.data) {
        const msg = json.message || json.error || 'Gagal memproses pesanan di server.';
        showToast(msg, 'danger');
        throw new Error(msg);
      }
      setOrders((prev) => [json.data, ...prev]);
      showToast(`Pesanan ${json.data.invoiceNumber} berhasil disimpan.`, 'success');
      return json.data;
    } catch (err: any) {
      console.error('Checkout error:', err);
      throw err;
    }

    throw new Error('Gagal memproses pesanan');
  };

  const verifyPayment = async (orderId: string, isAccepted: boolean, reason = '') => {
    requireAuthToken();
    const res = await fetch(`/api/orders/${orderId}/verify-payment`, {
      method: 'POST', headers: getAuthHeaders(), body: JSON.stringify({ isAccepted, reason })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) throw new Error(body.message || 'Verifikasi pembayaran gagal disimpan.');
    await refreshOrders();
    showToast(isAccepted ? 'Pembayaran berhasil diverifikasi.' : 'Bukti pembayaran ditolak.', isAccepted ? 'success' : 'warning');
  };

  const verifyPrescription = async (orderId: string, isAccepted: boolean, reason = '') => {
    requireAuthToken();
    const res = await fetch(`/api/orders/${orderId}/verify-prescription`, {
      method: 'POST', headers: getAuthHeaders(),
      body: JSON.stringify({ isAccepted, reason })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) throw new Error(body.message || 'Verifikasi resep gagal disimpan.');
    await refreshOrders();
    showToast(isAccepted ? 'Resep berhasil disetujui.' : 'Resep ditolak.', isAccepted ? 'success' : 'warning');
  };

  const updateOrderStatus = async (orderId: string, status: OrderStatus) => {
    requireAuthToken();
    const res = await fetch(`/api/orders/${orderId}/status`, {
      method: 'PATCH', headers: getAuthHeaders(), body: JSON.stringify({ orderStatus: status })
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.success) throw new Error(body.message || 'Status pesanan gagal disimpan.');
    await refreshOrders();
    showToast(`Status pesanan diperbarui menjadi: ${status}`, 'success');
  };

  const exportExcel = () => {
    window.open('/api/reports/export-excel', '_blank');
  };

  return (
    <OrderContext.Provider
      value={{
        orders,
        isLoading,
        createOrder,
        verifyPayment,
        verifyPrescription,
        updateOrderStatus,
        refreshOrders,
        exportExcel
      }}
    >
      {children}
    </OrderContext.Provider>
  );
};

export const useOrder = () => {
  const context = useContext(OrderContext);
  if (!context) {
    throw new Error('useOrder must be used within an OrderProvider');
  }
  return context;
};
