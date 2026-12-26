/**
 * Everyone signs in once each calendar day, on each device. This is a shift routine that
 * keeps updates under the right name on shared devices; the server session and its
 * capability checks remain the security authority.
 */
const KEY = "vitros-sign-in-day";

const pad = (value: number) => String(value).padStart(2, "0");
export const localDay = (at = new Date()) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

/** True when nobody has signed in on this device today. */
export const isSignInDue = (at = new Date()) => localStorage.getItem(KEY) !== localDay(at);
export const recordSignIn = (at = new Date()) => localStorage.setItem(KEY, localDay(at));

/** Signing out now would not discard anything: no open dialog and nothing typed. */
export function isPageIdle(root: ParentNode = document): boolean {
  if (root.querySelector('[role="dialog"],[role="alertdialog"]')) return false;
  const fields = root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=search]),textarea",
  );
  return [...fields].every((field) => !field.value);
}
