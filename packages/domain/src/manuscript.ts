import { type DomainContext, nowIso, systemContext } from './context.ts';
import { parseWith } from './parse.ts';
import { type Manuscript, ManuscriptSchema } from './schemas.ts';

/** User-editable fields of a manuscript. */
export interface ManuscriptInput {
  title?: string | null;
  shortTitle?: string | null;
  authors?: readonly string[];
  doi?: string | null;
}

export type ManuscriptPatch = Partial<ManuscriptInput>;

/** Create a new manuscript. Text is trimmed; empty optional fields become `null`. */
export function createManuscript(
  input: ManuscriptInput,
  ctx: DomainContext = systemContext,
): Manuscript {
  const now = nowIso(ctx);
  return parseWith(
    ManuscriptSchema,
    {
      title: null,
      shortTitle: null,
      authors: [],
      doi: null,
      ...input,
      id: ctx.newId(),
      createdAt: now,
      updatedAt: now,
      revision: 0,
    },
    'Invalid manuscript',
  );
}

/** Apply a patch to a manuscript, bumping `updatedAt` and `revision`. */
export function updateManuscript(
  current: Manuscript,
  patch: ManuscriptPatch,
  ctx: DomainContext = systemContext,
): Manuscript {
  return parseWith(
    ManuscriptSchema,
    {
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: nowIso(ctx),
      revision: current.revision + 1,
    },
    'Invalid manuscript',
  );
}
