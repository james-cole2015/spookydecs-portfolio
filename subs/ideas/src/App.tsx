import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useParams, useLocation } from 'react-router-dom';
import { PageContainer, LoadingState, AppHeader } from '@spookydecs/ui';
import { ErrorBoundary } from './components/ErrorBoundary';

// Lazy-load pages so each route is its own chunk (playbook pattern: mirrors the
// vanilla router's lazy page imports and keeps the initial bundle small).
const LandingPage = lazy(() => import('./pages/LandingPage'));
const ListPage = lazy(() => import('./pages/ListPage'));
const FormPage = lazy(() => import('./pages/FormPage'));
const DetailPage = lazy(() => import('./pages/DetailPage'));
// Stubs owned by #764 until their owners replace them wholesale (#926 edit, #928 review).
const EditPage = lazy(() => import('./pages/EditPage'));
const StaleReviewPage = lazy(() => import('./pages/StaleReviewPage'));
// Acquisitions (/acquisitions/*) rides in the ideas sub deployment (#494, W3).
const AcquisitionsListPage = lazy(() => import('./pages/AcquisitionsListPage'));
const AcquisitionFormPage = lazy(() => import('./pages/AcquisitionFormPage'));
const AcquisitionDetailPage = lazy(() => import('./pages/AcquisitionDetailPage'));

// #597: DetailPage now handles every status, including Workbench. This keeps
// any bookmarked/deep-linked /workbench/:id URL resolving instead of 404ing.
// (#683: /workbench itself is gone — active builds are list?status=Building.)
function WorkbenchIdRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`/${id}`} replace />;
}

export default function App() {
  const { pathname } = useLocation();
  return (
    <>
      <AppHeader pageTitle="Ideas" />
      <PageContainer>
        <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<LoadingState />}>
          {/* URLs preserved verbatim from the vanilla Navigo router. React Router v6
              ranks static segments above the dynamic `/:id`, so `/list`, `/create`
              and `/workbench` win automatically; `/workbench/:id` and `/:id/edit`
              are declared explicitly for clarity and deep-link parity. */}
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/list" element={<ListPage />} />
            <Route path="/create" element={<FormPage />} />
            <Route path="/review" element={<StaleReviewPage />} />
            <Route path="/workbench" element={<Navigate to="/list?status=Building" replace />} />
            <Route path="/workbench/:id" element={<WorkbenchIdRedirect />} />
            {/* Acquisitions (#494). Static `acquisitions` segment ranks above `/:id`. */}
            <Route path="/acquisitions" element={<AcquisitionsListPage />} />
            <Route path="/acquisitions/create" element={<AcquisitionFormPage />} />
            <Route path="/acquisitions/:id/edit" element={<AcquisitionFormPage />} />
            <Route path="/acquisitions/:id" element={<AcquisitionDetailPage />} />
            <Route path="/:id/edit" element={<EditPage />} />
            <Route path="/:id" element={<DetailPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </PageContainer>
    </>
  );
}
