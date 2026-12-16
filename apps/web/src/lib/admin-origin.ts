/**
 * The admin panel's origin (ADMIN_URL): the only site allowed to frame the editor's live preview and to
 * send it a draft. 'none' when ADMIN_URL is missing or broken, so nothing can frame it then.
 */
export function adminOrigin(): string {
  try {
    return new URL(process.env.ADMIN_URL ?? '').origin;
  } catch {
    return 'none';
  }
}
