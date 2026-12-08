'use client';

import { Terminal } from 'lucide-react';

export function AppSwitcher() {
  return (
    <div className="app-switcher">
      <div aria-label="Uygulama">
        <Terminal size={20} />
        <span>
          TERMINAL / X<small>Opsiyon masası</small>
        </span>
      </div>
    </div>
  );
}
