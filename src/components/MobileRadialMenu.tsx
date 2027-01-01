import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { BrandLogo } from './BrandLogo';

export interface RadialMenuItem {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  badge?: string;
  variant?: 'primary';
  onSelect: () => void;
}

interface MobileRadialMenuProps {
  items: RadialMenuItem[];
}

const OPEN_STEP_MS = 45;
const OPEN_BASE_MS = 90;
const CLOSE_STEP_MS = 30;
const SWING_DEG = 40;

export function MobileRadialMenu({ items }: MobileRadialMenuProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const count = items.length;

  return (
    <div className={`radial-menu${open ? ' open' : ''}`}>
      <button
        type="button"
        className="radial-menu-backdrop"
        aria-label="Menü schließen"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        onClick={() => setOpen(false)}
      />
      <div className="radial-menu-items" aria-hidden={!open}>
        {items.map((item, index) => {
          const angle = (360 / count) * index;
          const style = {
            '--angle': `${angle}deg`,
            '--swing': `${SWING_DEG}deg`,
            '--open-delay': `${OPEN_BASE_MS + index * OPEN_STEP_MS}ms`,
            '--close-delay': `${(count - 1 - index) * CLOSE_STEP_MS}ms`,
          } as CSSProperties;
          return (
            <div
              key={item.id}
              className={`radial-menu-item${item.active ? ' active' : ''}${item.variant === 'primary' ? ' primary' : ''}`}
              style={style}
            >
              <button
                type="button"
                className="radial-menu-item-btn"
                aria-label={item.label}
                tabIndex={open ? 0 : -1}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <span className="nav-icon-wrap">
                  {item.icon}
                  {item.badge && (
                    <span className="nav-unread-badge" aria-hidden="true">
                      {item.badge}
                    </span>
                  )}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className={`radial-menu-trigger${open ? ' open' : ''}`}
        aria-label={open ? 'Menü schließen' : 'Menü öffnen'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <BrandLogo size={30} className="radial-menu-trigger-logo" />
      </button>
    </div>
  );
}
