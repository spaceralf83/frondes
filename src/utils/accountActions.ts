import type { Status } from '../types/mastodon';

export type ArmedAccountAction = 'unfollow' | 'block' | 'unblock' | null;

export const CONFIRM_RESET_DELAY_MS = 5000;

export interface TapResolution<TAction extends string> {
  nextArmed: ArmedAccountAction;
  execute: TAction | null;
}

/**
 * Resolves a tap on the follow/unfollow button.
 * - Following an account executes immediately on the first tap.
 * - Unfollowing (or canceling a pending follow request) requires two taps:
 *   first tap arms confirmation, second tap executes the unfollow.
 */
export function resolveFollowTap(
  currentlyFollowingOrRequested: boolean,
  armedAction: ArmedAccountAction,
): TapResolution<'follow' | 'unfollow'> {
  if (!currentlyFollowingOrRequested) {
    return { nextArmed: null, execute: 'follow' };
  }
  if (armedAction === 'unfollow') {
    return { nextArmed: null, execute: 'unfollow' };
  }
  return { nextArmed: 'unfollow', execute: null };
}

/**
 * Resolves a tap on the block/unblock button using the same two-step logic:
 * - First tap arms confirmation ('block' or 'unblock').
 * - Second tap executes the action.
 */
export function resolveBlockTap(
  currentlyBlocking: boolean,
  armedAction: ArmedAccountAction,
): TapResolution<'block' | 'unblock'> {
  const requiredArmed = currentlyBlocking ? 'unblock' : 'block';
  if (armedAction === requiredArmed) {
    return { nextArmed: null, execute: requiredArmed };
  }
  return { nextArmed: requiredArmed, execute: null };
}

/**
 * Removes statuses authored or boosted by a blocked account (or whose boosted author is blocked).
 */
export function removeAccountStatuses(statuses: Status[], accountId: string): Status[] {
  return statuses.filter(
    (status) =>
      status.account.id !== accountId &&
      (!status.reblog || status.reblog.account.id !== accountId),
  );
}
