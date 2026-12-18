# Export format (version 2)

PaperTrack can export all local data to a single JSON file and import it back, in the same or
another browser. The file never leaves the device unless the user moves it.

```json
{
  "format": "papertrack-export",
  "version": 2,
  "exportedAt": "2026-03-20T10:15:00.000Z",
  "data": {
    "manuscripts": [],
    "submissions": [],
    "events": [],
    "snapshots": []
  }
}
```

Each array contains entities exactly as described in the [data model](README.md).

## Import rules

An import **replaces all local data**, atomically: if the file is invalid or anything fails, the
existing data is left untouched. Before importing, the file is validated:

- `format` must be `papertrack-export`.
- `version` must be supported. Files from a newer version are rejected with a clear message.
- Every entity must satisfy its schema.
- References must resolve: submissions → manuscripts; events and snapshots → submissions.
- Ids must be unique within each collection, and event idempotency keys must be unique.

## Versioning

The format version changes only when an existing reader could misinterpret a file. Newer
PaperTrack versions keep reading older format versions, migrating them on import.

| Version | Changes                                                                                   |
| ------- | ----------------------------------------------------------------------------------------- |
| 1       | Initial format                                                                            |
| 2       | Submissions gain `trackingUrl` (`null` when importing v1); title and journal are optional |

## Privacy

A backup may contain manuscript titles, author names and tracking URLs, which can act as access
credentials. Store and share backups accordingly.

The schema is implemented in
[`export-format.ts`](../../packages/domain/src/export-format.ts).
