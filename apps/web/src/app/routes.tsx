import type { RouteObject } from 'react-router';
import { AccountPage } from '../features/account/AccountPage.tsx';
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx';
import { ManuscriptDetailPage } from '../features/manuscripts/ManuscriptDetailPage.tsx';
import { EditManuscriptPage } from '../features/manuscripts/ManuscriptFormPage.tsx';
import { ManuscriptsPage } from '../features/manuscripts/ManuscriptsPage.tsx';
import { SettingsPage } from '../features/settings/SettingsPage.tsx';
import { SubmissionDetailPage } from '../features/submissions/SubmissionDetailPage.tsx';
import { EditSubmissionPage } from '../features/submissions/SubmissionFormPage.tsx';
import { TrackSubmissionPage } from '../features/submissions/TrackSubmissionPage.tsx';
import { AppLayout } from './AppLayout.tsx';
import { NotFound, RouteError } from './RouteError.tsx';

export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'manuscripts', element: <ManuscriptsPage /> },
      { path: 'track', element: <TrackSubmissionPage /> },
      { path: 'manuscripts/:manuscriptId', element: <ManuscriptDetailPage /> },
      { path: 'manuscripts/:manuscriptId/edit', element: <EditManuscriptPage /> },
      { path: 'submissions/:submissionId', element: <SubmissionDetailPage /> },
      { path: 'submissions/:submissionId/edit', element: <EditSubmissionPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'account', element: <AccountPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
