# Portal capture

For portals that require signing in (ScholarOne, SNAPP, Editorial Manager…). A web app cannot read
another site with the user's session, and PaperTrack has no extension and asks for no passwords.
Instead, the author sends PaperTrack what they see. Code:
[`packages/portal-capture`](../../packages/portal-capture); page: `/import`.

## Channels

1. **Bookmarklet "Send to PaperTrack"** (desktop). Installed by dragging the button on the
   import or track page to the bookmarks bar. On the portal page it:
   - reads `document.body.innerText` (visible text only — no cookies, storage or form fields);
   - opens `<PaperTrack origin>/import`;
   - waits for that page to answer `papertrack:capture-ready`, checking the message comes from the
     window it opened and from PaperTrack's exact origin;
   - posts `{ type: 'papertrack:capture', path, title, text }` addressed to that origin only.

   It loads no code and makes no request. The URL fragment is not used, because browsers keep
   full URLs in their history.

2. **Paste the page**: select all, copy, paste into the import page. Works anywhere, including
   portals that block bookmarklets or pop-ups.

## Import page rules

- Accepts messages only from `window.opener`; the portal origin is taken from the message event,
  never from its content. Payload validated (Zod), text capped at 1,000,000 characters.
- The text is untrusted: rendered only as text, never as HTML, and kept only in memory until it
  is read. It is never stored.
- A **portal reader** recognizes the page and extracts, per submission: manuscript number, title,
  journal, status as worded by the portal, normalized status when reliable, status date and
  submission date. Unknown pages raise `portal_format_unrecognized`; readers never guess.
- A preview lists what was found, marking each item **New** or **Update** (matched by manuscript
  number). Nothing is saved until the user confirms.
- Saved data uses source type `official_portal_capture`, with a snapshot per submission and a
  status event when the status changed since the previous capture.

## Readers

| Portal                 | Publishers                     | Status                               |
| ---------------------- | ------------------------------ | ------------------------------------ |
| ScholarOne Manuscripts | IEEE, Wiley, Taylor & Francis… | Pending: needs anonymized real pages |
| SNAPP                  | Springer Nature                | Pending: needs anonymized real pages |

A reader implements `PortalReader` (`recognizes`, `read`) and ships with anonymized fixtures of
real pages and regression tests.

## Known limitations

- Each update needs a click in the portal: there is no background tracking for these portals.
- Pop-up blockers must allow the portal to open PaperTrack.
- Portals that send `Cross-Origin-Opener-Policy` or block bookmarklets break the bookmarklet
  channel; pasting still works. Results per portal will be documented here.
