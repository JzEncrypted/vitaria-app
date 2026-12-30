import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { 
  UserMedication, 
  MedicationScheduleItem, 
  MedicationLog, 
  AppNotification, 
  ScheduleStatus 
} from '../types';
import { useToast } from './ToastContext';
import { useAuth } from './AuthContext';

interface MedicationContextType {
  medications: UserMedication[];
  schedules: MedicationScheduleItem[];
  logs: MedicationLog[];
  notifications: AppNotification[];
  complianceRate: number;
  todayStats: {
    total: number;
    taken: number;
    remaining: number;
    activeMeds: number;
  };
  addMedication: (data: Omit<UserMedication, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  updateMedication: (id: string, data: Partial<UserMedication>) => Promise<void>;
  deleteMedication: (id: string) => Promise<void>;
  markSchedule: (scheduleId: string, status: 'taken' | 'snoozed' | 'missed', note?: string) => Promise<void>;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  deleteNotification: (id: string) => void;
  resetToInitial: () => void;
}

const MedicationContext = createContext<MedicationContextType | undefined>(undefined);

export const MedicationProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const { token } = useAuth();

  const [medications, setMedications] = useState<UserMedication[]>([]);
  const [schedules, setSchedules] = useState<MedicationScheduleItem[]>([]);
  const [logs, setLogs] = useState<MedicationLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  // Real Database Sync with Supabase PostgreSQL
  const fetchCloudMedications = async () => {
    try {
      if (!token) return;

      const res = await fetch('/api/medications', {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.medications)) {
          setMedications(json.medications);

          // Regenerate today's schedules from user's active cloud medications
          const today = new Date().toISOString().split('T')[0];
          const generatedSchedules: MedicationScheduleItem[] = [];

          json.medications.forEach((med: UserMedication) => {
            (med.times || ['08:00']).forEach((time: string, idx: number) => {
              generatedSchedules.push({
                id: `sch-${med.id}-${idx}`,
                userMedicationId: med.id,
                medicationName: med.name,
                dosage: `${med.dosePerTake || '1'} ${med.doseUnit || 'Tablet'} (${med.strength || ''})`,
                dosageForm: med.dosageForm || 'tablet',
                scheduledTime: time,
                date: today,
                instructions: med.instructions || 'Sesudah Makan',
                status: 'upcoming' as ScheduleStatus
              });
            });
          });

          setSchedules(generatedSchedules);

          if (Array.isArray(json.logs)) {
            setLogs(
              json.logs.map((l: any) => ({
                id: l.id,
                userMedicationId: l.medicationId,
                medicationName: '',
                dosage: '',
                dosageForm: 'tablet',
                scheduledTime: l.scheduleTime,
                actionTime: l.actualTime,
                status: l.status,
                date: today,
                note: l.note
              }))
            );
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch cloud medications:', err);
    }
  };

  useEffect(() => {
    fetchCloudMedications();
  }, [token]);

  // Calculations
  const todayStats = useMemo(() => {
    const total = schedules.length;
    const taken = schedules.filter((s) => s.status === 'taken').length;
    const remaining = total - taken;
    const activeMeds = medications.filter((m) => m.status === 'active').length;
    return { total, taken, remaining, activeMeds };
  }, [schedules, medications]);

  const complianceRate = useMemo(() => {
    if (logs.length === 0) return 100;
    const takenCount = logs.filter((l) => l.status === 'taken').length;
    return Math.round((takenCount / logs.length) * 100);
  }, [logs]);

  // Actions
  const addMedication = async (data: Omit<UserMedication, 'id' | 'userId' | 'createdAt'>) => {
    const token = localStorage.getItem('vitaria_token');
    if (!token) {
      showToast('Obat tidak dapat disimpan: silakan masuk kembali.', 'danger');
      return;
    }

    try {
      const res = await fetch('/api/medications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data?.id) {
        showToast(json.message || 'Obat gagal disimpan ke server.', 'danger');
        return;
      }

      const savedMed: UserMedication = { ...data, ...json.data };
      const today = new Date().toISOString().split('T')[0];
      setMedications((prev) => [savedMed, ...prev]);

      const newSchedules: MedicationScheduleItem[] = (savedMed.times || ['08:00']).map((time, idx) => ({
        id: `sch-${savedMed.id}-${idx}`,
        userMedicationId: savedMed.id,
        medicationName: savedMed.name,
        dosage: `${savedMed.dosePerTake} ${savedMed.doseUnit} (${savedMed.strength})`,
        dosageForm: savedMed.dosageForm,
        scheduledTime: time,
        date: today,
        instructions: savedMed.instructions,
        status: 'upcoming' as ScheduleStatus
      }));
      setSchedules((prev) => [...prev, ...newSchedules]);
      showToast(`Obat "${data.name}" tersimpan di server. Jadwal pengingat ditampilkan secara lokal dan tidak disimpan sebagai notifikasi server.`, 'success');
    } catch (err) {
      console.warn('Failed to save medication:', err);
      showToast('Obat gagal disimpan karena server tidak dapat dijangkau.', 'danger');
    }
  };

  const updateMedication = async (_id: string, _data: Partial<UserMedication>) => {
    // The server currently has no medication update endpoint. Do not imply this
    // change was saved by applying it only to in-memory state.
    showToast('Perubahan obat belum dapat disimpan: server belum mendukung pembaruan obat.', 'danger');
  };

  const deleteMedication = async (id: string) => {
    const target = medications.find((m) => m.id === id);
    const token = localStorage.getItem('vitaria_token');
    if (!token) {
      showToast('Obat tidak dapat dihapus: silakan masuk kembali.', 'danger');
      return;
    }

    try {
      const res = await fetch(`/api/medications/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(json.message || 'Obat gagal dihapus dari server.', 'danger');
        return;
      }

      setMedications((prev) => prev.filter((m) => m.id !== id));
      setSchedules((prev) => prev.filter((s) => s.userMedicationId !== id));
      showToast(`Obat ${target ? `"${target.name}"` : ''} berhasil dihapus.`, 'success');
    } catch (err) {
      console.warn('Failed to delete medication:', err);
      showToast('Obat gagal dihapus karena server tidak dapat dijangkau.', 'danger');
    }
  };

  const markSchedule = async (
    scheduleId: string, 
    status: 'taken' | 'snoozed' | 'missed', 
    note?: string
  ) => {
    const targetSchedule = schedules.find((s) => s.id === scheduleId);
    if (!targetSchedule) return;

    const now = new Date();
    const actionTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const todayStr = now.toISOString().split('T')[0];

    const logNote = note || (status === 'taken' ? 'Diminum sesuai petunjuk' : status === 'snoozed' ? 'Pengingat ditunda' : 'Jadwal terlewat');
    const token = localStorage.getItem('vitaria_token');
    if (!token) {
      showToast('Status jadwal tidak dapat dicatat: silakan masuk kembali.', 'danger');
      return;
    }

    try {
      const res = await fetch('/api/medications/log', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          medicationId: targetSchedule.userMedicationId,
          scheduleTime: targetSchedule.scheduledTime,
          status,
          note: logNote
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data?.id) {
        showToast(json.message || 'Status jadwal gagal dicatat ke server.', 'danger');
        return;
      }

      setSchedules((prev) => prev.map((s) => s.id === scheduleId
        ? { ...s, status, takenAt: status === 'taken' ? actionTimeStr : undefined }
        : s
      ));

      const newLog: MedicationLog = {
        id: json.data.id,
        userMedicationId: targetSchedule.userMedicationId,
        medicationName: targetSchedule.medicationName,
        dosage: targetSchedule.dosage,
        dosageForm: targetSchedule.dosageForm,
        scheduledTime: targetSchedule.scheduledTime,
        actionTime: json.data.actualTime || actionTimeStr,
        status,
        date: todayStr,
        note: json.data.note || logNote
      };
      setLogs((prev) => [newLog, ...prev]);
    } catch (err) {
      console.warn('Failed to log medication schedule:', err);
      showToast('Status jadwal gagal dicatat karena server tidak dapat dijangkau.', 'danger');
      return;
    }

    if (status === 'taken') {
      showToast(`${targetSchedule.medicationName} dicatat sudah diminum.`, 'success');
    } else if (status === 'snoozed') {
      showToast(`Pengingat ${targetSchedule.medicationName} ditunda.`, 'warning');
    } else {
      showToast(`${targetSchedule.medicationName} ditandai terlewat.`, 'danger');
    }
  };

  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  };

  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    showToast('Semua notifikasi ditandai telah dibaca.', 'info');
  };

  const deleteNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const resetToInitial = () => {
    fetchCloudMedications();
    showToast('Jadwal obat disinkronkan ulang dengan database cloud.', 'info');
  };

  return (
    <MedicationContext.Provider
      value={{
        medications,
        schedules,
        logs,
        notifications,
        complianceRate,
        todayStats,
        addMedication,
        updateMedication,
        deleteMedication,
        markSchedule,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        deleteNotification,
        resetToInitial
      }}
    >
      {children}
    </MedicationContext.Provider>
  );
};

export const useMedication = () => {
  const context = useContext(MedicationContext);
  if (!context) {
    throw new Error('useMedication must be used within a MedicationProvider');
  }
  return context;
};
