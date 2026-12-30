import React from 'react';
import { NimbusIcons } from '../ui/liquid-glass-navbar';
import { VitariaBottomNav } from './VitariaBottomNav';

export type CustomerTab = 'home' | 'medications' | 'reminders' | 'history' | 'profile';

interface CustomerBottomNavProps {
  activeTab: CustomerTab;
  onTabChange: (tab: CustomerTab) => void;
  unresolvedRemindersCount?: number;
}

export const CustomerBottomNav: React.FC<CustomerBottomNavProps> = ({
  activeTab,
  onTabChange,
  unresolvedRemindersCount = 0
}) => {
  const items = [
    { id: 'home', label: 'Beranda', icon: NimbusIcons.home, fx: 'glow' as const },
    { id: 'medications', label: 'Obat', icon: NimbusIcons.pill, fx: 'drop' as const },
    { 
      id: 'reminders',
      label: 'Reminder', 
      icon: NimbusIcons.bell, 
      fx: 'pop' as const,
      badge: unresolvedRemindersCount > 0 ? unresolvedRemindersCount : undefined
    },
    { id: 'history', label: 'Riwayat', icon: NimbusIcons.history, fx: 'spin' as const },
    { id: 'profile', label: 'Profil', icon: NimbusIcons.user, fx: 'wave' as const },
  ];

  return (
    <VitariaBottomNav
      activeId={activeTab}
      onChange={(id) => onTabChange(id as CustomerTab)}
      items={items}
      ariaLabel="Navigasi Pelanggan"
      sound
    />
  );
};

export default CustomerBottomNav;
