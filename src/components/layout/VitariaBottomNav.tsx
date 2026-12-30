import React from 'react';
import { LiquidNavbar, LiquidNavItem } from '../ui/liquid-glass-navbar';

export type VitariaBottomNavItem = LiquidNavItem & { id: string };

interface VitariaBottomNavProps {
  activeId: string;
  items: VitariaBottomNavItem[];
  onChange: (id: string) => void;
  ariaLabel: string;
  sound?: boolean;
}

/** Shared mobile navigation shell for every Vitaria role. */
export const VitariaBottomNav: React.FC<VitariaBottomNavProps> = ({
  activeId,
  items,
  onChange,
  ariaLabel,
  sound = false
}) => {
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId));

  return (
    <div
      aria-label={ariaLabel}
      className="fixed sm:absolute bottom-1.5 left-0 right-0 z-40 flex justify-center pointer-events-none px-2 select-none safe-bottom"
    >
      <div className="pointer-events-auto max-w-full overflow-x-auto no-scrollbar">
        <LiquidNavbar
          active={activeIndex}
          onChange={(index) => {
            const item = items[index];
            if (item) onChange(item.id);
          }}
          items={items}
          tone="light"
          sound={sound}
        />
      </div>
    </div>
  );
};

export default VitariaBottomNav;
