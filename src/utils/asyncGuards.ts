export interface SingleFlight<T> {
  key: string;
  promise: Promise<T>;
}

export function getOrCreateSingleFlight<T>(
  current: SingleFlight<T> | null,
  key: string,
  create: () => Promise<T>,
): SingleFlight<T> {
  if (current?.key === key) return current;
  return { key, promise: create() };
}

export function createAccountRequestGuard(
  expectedKey: string,
  expectedEpoch: number,
  getCurrentKey: () => string | null,
  getCurrentEpoch: () => number,
): () => boolean {
  return () => getCurrentKey() === expectedKey && getCurrentEpoch() === expectedEpoch;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
