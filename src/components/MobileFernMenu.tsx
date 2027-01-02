import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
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
const CURVE = 0.2;
const WRAPPER_DEG = 115;

const curveX = (t: number) => 1.1 * t - 0.1 * t * t;
const curveY = (t: number) => t * t;
const tangentDeg = (t: number) =>
  (Math.atan2(2 * CURVE * t, 1.1 - 0.2 * t) * 180) / Math.PI;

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

  const nodeParams = nodes.map((node, nodeIndex) => {
    const t =
      nodeCount === 1
        ? 1
        : FIRST_NODE_FRACTION + (1 - FIRST_NODE_FRACTION) * (nodeIndex / (nodeCount - 1));
    return { node, nodeIndex, x: curveX(t), y: curveY(t), tangent: tangentDeg(t) };
  });

  const points = [{ x: 0, y: 0 }, ...nodeParams.map((p) => ({ x: p.x, y: p.y }))];
  const segments = points.slice(1).map((point, index) => {
    const prev = points[index];
    const dx = point.x - prev.x;
    const dy = point.y - prev.y;
    return {
      key: `segment-${index}`,
      sx: prev.x,
      sy: prev.y,
      len: Math.hypot(dx, CURVE * dy),
      angle: (Math.atan2(CURVE * dy, dx) * 180) / Math.PI,
      nodeIndex: index - 1,
    };
  });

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
        {segments.map((segment) => (
          <div
            key={segment.key}
            className="fern-segment"
            aria-hidden="true"
            style={
              {
                '--sx': String(segment.sx),
                '--sy': String(segment.sy),
                '--seg-len': String(segment.len),
                '--seg-angle': `${segment.angle}deg`,
                '--open-delay': `${Math.max(0, OPEN_BASE_MS + segment.nodeIndex * OPEN_STEP_MS - 80)}ms`,
                '--close-delay': `${(nodeCount - 1 - segment.nodeIndex) * CLOSE_STEP_MS}ms`,
              } as CSSProperties
            }
          />
        ))}
        {nodeParams.map(({ node, nodeIndex, x, y, tangent }) => {
          const nodeStyle = {
            '--fx': String(x),
            '--fy': String(y),
            '--open-delay': `${Math.max(0, OPEN_BASE_MS + nodeIndex * OPEN_STEP_MS - 40)}ms`,
            '--close-delay': `${(nodeCount - 1 - nodeIndex) * CLOSE_STEP_MS}ms`,
          } as CSSProperties;
          return (
            <Fragment key={`node-${nodeIndex}`}>
              <div className="fern-node" aria-hidden="true" style={nodeStyle} />
              {node.map((item, sideIndex) => {
                const side = node.length === 1 ? 0 : sideIndex === 0 ? 1 : -1;
            const angle = tangent + side * TILT_DEG;
            const radians = (angle * Math.PI) / 180;
            const foldAngle = side * FOLD_DEG;
            const delays = {
              '--open-delay': `${OPEN_BASE_MS + nodeIndex * OPEN_STEP_MS}ms`,
              '--close-delay': `${(nodeCount - 1 - nodeIndex) * CLOSE_STEP_MS}ms`,
            };
            const veinStyle = {
              '--fx': String(x),
              '--fy': String(y),
              '--angle': `${angle}deg`,
              ...delays,
            } as CSSProperties;
            const itemStyle = {
              '--fx': String(x),
              '--fy': String(y),
              '--vx': String(Math.cos(radians)),
              '--vy': String(Math.sin(radians)),
              '--angle': `${angle}deg`,
              '--fold-angle': `${foldAngle}deg`,
              '--icon-open': `${WRAPPER_DEG - angle}deg`,
              '--icon-closed': `${WRAPPER_DEG - foldAngle}deg`,
              ...delays,
            } as CSSProperties;
            return (
              <Fragment key={item.id}>
                <div className="fern-vein" aria-hidden="true" style={veinStyle} />
                <div
                  className={`fern-item${item.active ? ' active' : ''}${item.variant === 'primary' ? ' primary' : ''}`}
                  style={itemStyle}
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
              </Fragment>
            );
              })}
            </Fragment>
          );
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
