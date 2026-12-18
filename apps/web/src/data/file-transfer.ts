/** Offer `value` to the user as a downloadable JSON file. Nothing leaves the device. */
export function downloadJson(filename: string, value: unknown): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  // Give the browser a moment to start the download before revoking the URL.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class InvalidJsonFileError extends Error {
  override name = 'InvalidJsonFileError';
}

/** Read and parse a user-selected JSON file. */
export async function readJsonFile(file: File): Promise<unknown> {
  const text = await file.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new InvalidJsonFileError('The selected file is not valid JSON.');
  }
}

/** `papertrack-backup-2026-01-31.json` */
export function backupFileName(date = new Date()): string {
  return `papertrack-backup-${date.toISOString().slice(0, 10)}.json`;
}
