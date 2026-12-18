import { createManuscript, updateManuscript } from '@papertrack/domain';
import { useNavigate, useParams } from 'react-router';
import { Loading, PageHeader } from '../../components/Layout.tsx';
import { useManuscript } from '../../data/hooks.ts';
import { requestPersistentStorage, store } from '../../data/store.ts';
import { NotFound } from '../../app/RouteError.tsx';
import { ManuscriptForm } from './ManuscriptForm.tsx';

export function NewManuscriptPage() {
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader eyebrow="Manuscripts" title="New manuscript" />
      <ManuscriptForm
        submitLabel="Create manuscript"
        onCancel={() => void navigate(-1)}
        onSubmit={async (input) => {
          const manuscript = createManuscript(input);
          await store.manuscripts.put(manuscript);
          void requestPersistentStorage();
          await navigate(`/manuscripts/${manuscript.id}`, { replace: true });
        }}
      />
    </div>
  );
}

export function EditManuscriptPage() {
  const { manuscriptId = '' } = useParams();
  const navigate = useNavigate();
  const manuscript = useManuscript(manuscriptId);

  if (manuscript === undefined) return <Loading />;
  if (manuscript === null) return <NotFound what="manuscript" />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader eyebrow="Edit manuscript" title={manuscript.title} />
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
