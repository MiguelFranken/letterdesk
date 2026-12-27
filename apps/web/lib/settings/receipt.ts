const key = "letterdesk-erasure-receipt";

// Transfer a one-time receipt across the hard navigation without putting a
// request identifier into a URL or retaining any workspace content.
export function saveReceipt({ id, queued }: { id: string; queued: boolean }) {
  try {
    const status = queued
      ? "Workspace deletion requested. Access has ended. Keep this reference for support."
      : "Workspace access has ended. Deletion needs follow-up. Contact support with this reference.";

    sessionStorage.setItem(key, status + " " + id);
  } catch {
    // A browser storage restriction must not prevent clearing the inbox.
  }
}

export function takeReceipt() {
  try {
    const receipt = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);

    return receipt;
  } catch {
    return null;
  }
}
