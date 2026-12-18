import type { RouteObject } from 'react-router';
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx';
import { ManuscriptDetailPage } from '../features/manuscripts/ManuscriptDetailPage.tsx';
import {
  EditManuscriptPage,
  NewManuscriptPage,
} from '../features/manuscripts/ManuscriptFormPage.tsx';
import { ManuscriptsPage } from '../features/manuscripts/ManuscriptsPage.tsx';
import { SettingsPage } from '../features/settings/SettingsPage.tsx';
import { SubmissionDetailPage } from '../features/submissions/SubmissionDetailPage.tsx';
import {
  EditSubmissionPage,
  NewSubmissionPage,
} from '../features/submissions/SubmissionFormPage.tsx';
import { AppLayout } from './AppLayout.tsx';
import { NotFound, RouteError } from './RouteError.tsx';

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'manuscripts', element: <ManuscriptsPage /> },
      { path: 'manuscripts/new', element: <NewManuscriptPage /> },
      { path: 'manuscripts/:manuscriptId', element: <ManuscriptDetailPage /> },
      { path: 'manuscripts/:manuscriptId/edit', element: <EditManuscriptPage /> },
      { path: 'manuscripts/:manuscriptId/submissions/new', element: <NewSubmissionPage /> },
      { path: 'submissions/:submissionId', element: <SubmissionDetailPage /> },
      { path: 'submissions/:submissionId/edit', element: <EditSubmissionPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
