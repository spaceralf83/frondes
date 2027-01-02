import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { BrandLogo } from './BrandLogo';

export interface FernMenuItem {
  id: string;
  label: string;
  icon: ReactNode;
  active?: boolean;
  badge?: string;
  variant?: 'primary';
  onSelect: () => void;
}

interface MobileFernMenuProps {
  items: FernMenuItem[];
}

const OPEN_BASE_MS = 100;
const OPEN_STEP_MS = 95;
const CLOSE_STEP_MS = 55;
const TILT_DEG = 50;
const FOLD_DEG = -70;
const FIRST_NODE_FRACTION = 0.28;

export function MobileFernMenu({ items }: MobileFernMenuProps) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const nodes: FernMenuItem[][] = [];
  for (let index = 0; index < items.length; index += 2) {
    nodes.push(items.slice(index, index + 2));
  }
  const nodeCount = nodes.length;

  return (
    <div className={`fern-menu${open ? ' open' : ''}`}>
      <button
        type="button"
        className="fern-menu-backdrop"
        aria-label="Menü schließen"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        onClick={() => setOpen(false)}
      />
      <div className="fern" aria-hidden={!open}>
        {nodes.map((node, nodeIndex) => {
          const fraction =
            nodeCount === 1
              ? 1
              : FIRST_NODE_FRACTION +
                (1 - FIRST_NODE_FRACTION) * (nodeIndex / (nodeCount - 1));
          return node.map((item, sideIndex) => {
            const side = node.length === 1 ? 0 : sideIndex === 0 ? 1 : -1;
            const style = {
              '--d': String(fraction),
              '--side': String(side),
              '--tilt': `${side === 0 ? 0 : TILT_DEG}deg`,
              '--fold': `${FOLD_DEG}deg`,
              '--open-delay': `${OPEN_BASE_MS + nodeIndex * OPEN_STEP_MS}ms`,
              '--close-delay': `${(nodeCount - 1 - nodeIndex) * CLOSE_STEP_MS}ms`,
            } as CSSProperties;
            return (
              <div
                key={item.id}
                className={`fern-item${item.active ? ' active' : ''}${item.variant === 'primary' ? ' primary' : ''}`}
                style={style}
              >
                <button
                  type="button"
                  className="fern-item-btn"
                  aria-label={item.label}
                  tabIndex={open ? 0 : -1}
                  onClick={() => {
                    setOpen(false);
                    item.onSelect();
                  }}
                >
                  <span className="nav-icon-wrap fern-item-icon">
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
          });
        })}
      </div>
      <button
        type="button"
        className={`fern-menu-trigger${open ? ' open' : ''}`}
        aria-label={open ? 'Menü schließen' : 'Menü öffnen'}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <BrandLogo size={30} className="fern-menu-trigger-logo" />
      </button>
    </div>
  );
}
