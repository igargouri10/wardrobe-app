/** Bytes this site uses in the browser and the most it may use, or null when the browser can't say. */
export async function storageUsage(): Promise<{ used: number; quota: number } | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
    const { usage, quota } = await navigator.storage.estimate();
    if (!usage || !quota) return null;
    return { used: usage, quota };
  } catch {
    return null;
  }
}
