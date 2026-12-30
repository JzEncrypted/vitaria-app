import React from 'react';
import { NimbusIcons } from '../ui/liquid-glass-navbar';
import { VitariaBottomNav } from './VitariaBottomNav';

export type StaffTab = 'dashboard' | 'medicines' | 'customers' | 'reports' | 'profile';

interface StaffBottomNavProps {
  activeTab: StaffTab;
  onTabChange: (tab: StaffTab) => void;
  lowStockCount?: number;
}

export const StaffBottomNav: React.FC<StaffBottomNavProps> = ({
  activeTab,
  onTabChange,
  lowStockCount = 0
}) => {
  const items = [
    { id: 'dashboard', label: 'Dashboard', icon: NimbusIcons.dashboard, fx: 'glow' as const },
    { 
      id: 'medicines',
      label: 'Obat', 
      icon: NimbusIcons.pill, 
      fx: 'drop' as const,
      badge: lowStockCount > 0 ? lowStockCount : undefined
    },
    { id: 'customers', label: 'Pelanggan', icon: NimbusIcons.users, fx: 'wave' as const },
    { id: 'reports', label: 'Laporan', icon: NimbusIcons.report, fx: 'pop' as const },
    { id: 'profile', label: 'Profil', icon: NimbusIcons.user, fx: 'spin' as const },
  ];

  return (
    <VitariaBottomNav
      activeId={activeTab}
      onChange={(id) => onTabChange(id as StaffTab)}
      items={items}
      ariaLabel="Navigasi Petugas Mobile"
      sound
    />
  );
};

export default StaffBottomNav;
