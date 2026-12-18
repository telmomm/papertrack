import { z } from 'zod';

/**
 * A portal capture: the visible text of a page the author sees in their own
 * signed-in session, sent by the bookmarklet or pasted. It is untrusted input:
 * size-limited, treated as plain text, parsed in the browser and discarded.
 */

/** Large enough for a long submissions list, small enough to parse instantly. */
export const MAX_CAPTURE_TEXT = 1_000_000;

export const CaptureSchema = z.object({
  /** Origin of the portal page (e.g. `https://mc.manuscriptcentral.com`), when known. */
  origin: z.string().max(200).nullable(),
  /** Page path, without query or fragment (they may hold session data). */
  path: z.string().max(2000).nullable(),
  title: z.string().max(1000).nullable(),
  text: z.string().min(1).max(MAX_CAPTURE_TEXT),
  capturedAt: z.iso.datetime(),
  via: z.enum(['bookmarklet', 'paste']),
});
export type PortalCapture = z.infer<typeof CaptureSchema>;

/** Messages between the bookmarklet (portal tab) and PaperTrack's import page. */
export const READY_MESSAGE = 'papertrack:capture-ready';
export const CAPTURE_MESSAGE_TYPE = 'papertrack:capture';

/** What the bookmarklet posts. `origin` is taken from the message event, never from the payload. */
export const CaptureMessageSchema = z.object({
  type: z.literal(CAPTURE_MESSAGE_TYPE),
  path: z.string().max(2000).nullable(),
  title: z.string().max(1000).nullable(),
  text: z.string().min(1).max(MAX_CAPTURE_TEXT),
});

export function captureFromPaste(text: string, now: Date = new Date()): PortalCapture {
  return CaptureSchema.parse({
    origin: null,
    path: null,
    title: null,
    text: text.slice(0, MAX_CAPTURE_TEXT),
    capturedAt: now.toISOString(),
    via: 'paste',
  });
}

/** Validate a bookmarklet message; `null` if it is not one. */
export function captureFromMessage(
  data: unknown,
  origin: string,
  now: Date = new Date(),
): PortalCapture | null {
  const parsed = CaptureMessageSchema.safeParse(data);
  if (!parsed.success) return null;
  return {
    origin,
    path: parsed.data.path,
    title: parsed.data.title,
    text: parsed.data.text,
    capturedAt: now.toISOString(),
    via: 'bookmarklet',
  };
}

/**
 * Source of the "Send to PaperTrack" bookmarklet for a PaperTrack origin.
 *
 * It only reads the visible text of the current page (no cookies, storage or
 * form fields), loads no code and makes no network request. It opens
 * PaperTrack's import page and, once that page says it is ready, posts the
 * text to it, addressed to PaperTrack's exact origin only.
 */
export function bookmarkletSource(appOrigin: string): string {
  const origin = JSON.stringify(new URL(appOrigin).origin);
  const code = `(()=>{const o=${origin};const t=(document.body&&document.body.innerText||'').slice(0,${MAX_CAPTURE_TEXT});if(!t.trim()){alert('PaperTrack: this page has no text to send.');return}const w=window.open(o+'/import','papertrack-import');if(!w){alert('PaperTrack: allow pop-ups for this site and try again.');return}const h=e=>{if(e.source===w&&e.origin===o&&e.data===${JSON.stringify(READY_MESSAGE)}){removeEventListener('message',h);w.postMessage({type:${JSON.stringify(CAPTURE_MESSAGE_TYPE)},path:location.pathname,title:document.title,text:t},o)}};addEventListener('message',h);setTimeout(()=>removeEventListener('message',h),60000)})()`;
  return `javascript:${encodeURIComponent(code)}`;
}
