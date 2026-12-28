import type { Status } from '../types/mastodon';

export interface OptimisticThreadContext {
  ancestors: Status[];
  descendants: Status[];
}

/**
 * Re-partitions already-loaded thread statuses around a newly tapped target post
 * so the UI can smoothly transition immediately before the fresh context request
 * finishes.
 */
export function buildOptimisticThreadContext(
  currentStatuses: Status[],
  target: Status,
  fallbackAncestors: Status[] = [],
): OptimisticThreadContext {
  const byId = new Map<string, Status>();
  for (const status of currentStatuses) {
    byId.set(status.id, status);
  }
  byId.set(target.id, target);

  // Walk in_reply_to_id upwards to build the known ancestor chain.
  const walkedAncestors: Status[] = [];
  const visitedAncestors = new Set<string>([target.id]);
  let parentId = target.in_reply_to_id;
  while (parentId && !visitedAncestors.has(parentId)) {
    visitedAncestors.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    walkedAncestors.push(parent);
    parentId = parent.in_reply_to_id;
  }
  walkedAncestors.reverse();

  const ancestors =
    walkedAncestors.length > 0
      ? walkedAncestors
      : fallbackAncestors.filter((st) => st.id !== target.id);

  // Collect all statuses whose reply chain reaches target.id, preserving order.
  const descendantMemo = new Map<string, boolean>();
  function isDescendantOfTarget(status: Status): boolean {
    if (status.id === target.id) return false;
    const cached = descendantMemo.get(status.id);
    if (cached !== undefined) return cached;

    const trail: string[] = [];
    const seen = new Set<string>([status.id]);
    let currParentId = status.in_reply_to_id;
    let matches = false;

    while (currParentId) {
      if (currParentId === target.id) {
        matches = true;
        break;
      }
      const memoized = descendantMemo.get(currParentId);
      if (memoized !== undefined) {
        matches = memoized;
        break;
      }
      if (seen.has(currParentId)) break;
      seen.add(currParentId);
      const parent = byId.get(currParentId);
      if (!parent) break;
      trail.push(currParentId);
      currParentId = parent.in_reply_to_id;
    }

    descendantMemo.set(status.id, matches);
    for (const id of trail) {
      descendantMemo.set(id, matches);
    }
    return matches;
  }

  const seenDescendants = new Set<string>();
  const descendants: Status[] = [];
  for (const status of currentStatuses) {
    if (seenDescendants.has(status.id)) continue;
    if (isDescendantOfTarget(status)) {
      seenDescendants.add(status.id);
      descendants.push(status);
    }
  }

  return { ancestors, descendants };
}

export interface RevealScrollParams {
  viewportTop: number;
  viewportBottom: number;
  stickyHeaderHeight: number;
  focalTop: number;
  composerBottom: number;
  padding?: number;
}

/**
 * Computes a gentle vertical scroll delta so the focused post and its inline
 * composer sit comfortably within the visible viewport without clipping behind
 * the sticky header or bottom navigation bar.
 */
export function computeComposerRevealScrollDelta({
  viewportTop,
  viewportBottom,
  stickyHeaderHeight,
  focalTop,
  composerBottom,
  padding = 12,
}: RevealScrollParams): number {
  const safeTop = viewportTop + stickyHeaderHeight + padding;
  const safeBottom = viewportBottom - padding;

  if (focalTop < safeTop) {
    return focalTop - safeTop;
  }

  if (composerBottom > safeBottom) {
    const neededDown = composerBottom - safeBottom;
    // Never push the top of the focused post behind the sticky header.
    const maxDown = Math.max(0, focalTop - safeTop);
    return Math.min(neededDown, maxDown);
  }

  return 0;
}
