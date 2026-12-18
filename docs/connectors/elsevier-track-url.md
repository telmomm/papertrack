# Elsevier — Track your submission

|              |                                                                        |
| ------------ | ---------------------------------------------------------------------- |
| Connector id | `elsevier-track-url`                                                   |
| Package      | [`connectors/elsevier-track-url`](../../connectors/elsevier-track-url) |
| Runtime      | Server `worker` when signed in; the browser without an account         |
| Source type  | `official_tracking_url`                                                |
| Status       | Working, verified against a real submission (December 2026)            |

## How Elsevier's tracking works

After submission, Elsevier emails the author a personal link:

```
https://track.authorhub.elsevier.com/?uuid=<uuid>
```

The page is a static app. It reads a public JSON endpoint keyed by the link's `uuid`:

```
GET https://tnlkuelk67.execute-api.us-east-1.amazonaws.com/tracker/<uuid>
```

No sign-in, cookies or API key are involved. The endpoint answers with
`Access-Control-Allow-Origin: *`. Without an account, the web app calls it **directly from the
user's browser** and the link stays in the browser. Signed in, the server's `worker` calls it every
6 hours (and on "Check now", at most every 10 minutes), so the status updates even when the app is
closed. An unknown `uuid` returns `404`.

The `uuid` works as an access credential: anyone with the link can see the submission. PaperTrack
shows only the link's host and never logs it (worker logs carry user and submission ids only). On
the server it is stored in the user's data; Milestone S5 seals it at rest like portal
credentials.

## Fields

| Response field                            | Example (fictitious)         | Used as                                                                              |
| ----------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------ |
| `JournalName`                             | `Journal of Example Studies` | Journal name, if still empty                                                         |
| `ManuscriptTitle`                         | `An example manuscript`      | Manuscript title, if still empty                                                     |
| `PubdNumber`                              | `JEXAMPLE-D-26-00001`        | Manuscript number, if still empty                                                    |
| `SubmissionDate`                          | `1790000000` (Unix seconds)  | Submission date; `submission_received` event                                         |
| `Status`                                  | `3`                          | Current status (see below)                                                           |
| `LatestRevisionNumber`                    | `0`                          | Revision; `revision_submitted` event when > 0                                        |
| `LastUpdated`                             | `1791000000` (Unix seconds)  | "Last review activity" (reviewer invited, accepted or completed — not a status date) |
| `ReviewSummary.ReviewInvitationsSent`     | `"2+"` (text)                | Reviewer activity                                                                    |
| `ReviewSummary.ReviewInvitationsAccepted` | `"1"`                        | Reviewer activity                                                                    |
| `ReviewSummary.ReviewsCompleted`          | `"0"`                        | Reviewer activity                                                                    |
| `CorrespondingAuthor`, `FirstAuthor`      | names                        | **Ignored, never stored**                                                            |
| `Uuid`, `DocumentId`, `JournalAcronym`    |                              | Not used                                                                             |

Fields filled from Elsevier are only filled while empty: PaperTrack never overwrites what the
user wrote.

## Status mapping

The codes and wording are those of Elsevier's own tracking page.

| `Status`  | Elsevier shows            | Normalized                                             |
| --------- | ------------------------- | ------------------------------------------------------ |
| `3`, `23` | Under Review              | `under_review`                                         |
| `4`       | Required Reviews Complete | `review_round_completed`                               |
| any other | Review Complete           | none (kept as "Review Complete", confidence `unknown`) |

A status event is added when the status (code and revision) differs from the previous check, so
repeated checks do not fill the timeline. Reviewer counters and the last review activity are
kept in the snapshot evidence and shown on the submission page.

## Limitations

- The tracker covers peer review. Decisions (accept, revise, reject) and production are not
  exposed: codes outside the table are shown with Elsevier's generic "Review Complete" wording.
- The endpoint is undocumented and may change. Responses are validated; an unexpected shape
  produces an `unexpected_response` error, never invented data.
- Checks run when the user opens the submission (if the last check is over 6 hours old), right
  after the link is added, and on "Check now". Background tracking needs the cloud mode (Phase 2).

## Tests

Unit tests use an anonymized fixture with the same shape and types as a real response
([`under-review.json`](../../connectors/elsevier-track-url/src/fixtures/under-review.json)). Tests
never call the network.
