import { updateManuscript } from '@papertrack/domain';
import { useNavigate, useParams } from 'react-router';
import { Loading, PageHeader } from '../../components/Layout.tsx';
import { useManuscript } from '../../data/hooks.ts';
import { store } from '../../data/store.ts';
import { manuscriptTitle } from '../../data/summaries.ts';
import { NotFound } from '../../app/RouteError.tsx';
import { ManuscriptForm } from './ManuscriptForm.tsx';

export function EditManuscriptPage() {
  const { manuscriptId = '' } = useParams();
  const navigate = useNavigate();
  const manuscript = useManuscript(manuscriptId);

  if (manuscript === undefined) return <Loading />;
  if (manuscript === null) return <NotFound what="manuscript" />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader eyebrow="Edit manuscript" title={manuscriptTitle(manuscript)} />
      <ManuscriptForm
        initial={manuscript}
        submitLabel="Save changes"
        onCancel={() => void navigate(-1)}
        onSubmit={async (input) => {
          await store.manuscripts.put(updateManuscript(manuscript, input));
          await navigate(`/manuscripts/${manuscript.id}`, { replace: true });
        }}
      />
    </div>
  );
}
