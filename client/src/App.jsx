import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import Navbar from './components/Navbar';
import Sidebar from './components/Sidebar';
import ErrorBoundary from './components/ErrorBoundary';
import GlobalSearchableSelect from './components/GlobalSearchableSelect';
import { ShieldAlert } from 'lucide-react';

// Lazy-loaded pages for faster initial load (Code Splitting)
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Settings = lazy(() => import('./pages/Settings'));
const NeedsRequest = lazy(() => import('./pages/NeedsRequest'));
const Tenders = lazy(() => import('./pages/Tenders'));
const EnvelopeOpening = lazy(() => import('./pages/EnvelopeOpening'));
const Evaluation = lazy(() => import('./pages/Evaluation'));
const Awarding = lazy(() => import('./pages/Awarding'));
const VendorRegistry = lazy(() => import('./pages/VendorRegistry'));
const OfficialReports = lazy(() => import('./pages/OfficialReports'));
const Archive = lazy(() => import('./pages/Archive'));
const AuditTrail = lazy(() => import('./pages/AuditTrail'));
const UserManagement = lazy(() => import('./pages/UserManagement'));
const SubFileDistribution = lazy(() => import('./pages/SubFileDistribution'));

function PageFallback() {
  return (
    <div className="min-h-[240px] flex items-center justify-center text-slate-500">
      <div className="text-center space-y-2">
        <div className="w-6 h-6 border-2 border-[#0f2942] border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="text-xs">جاري تحميل الصفحة...</p>
      </div>
    </div>
  );
}

// Protected Route Component
function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f5f7] text-slate-700">
        <div className="text-center space-y-2.5">
          <div className="w-7 h-7 border-2 border-[#0f2942] border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-xs text-slate-500 font-medium">جاري التحقق من الجلسة والصلاحيات...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Check role permission: IT has unrestricted access; Admin has everything except strictly IT-only routes
  const isItOnly = allowedRoles && allowedRoles.length === 1 && allowedRoles[0] === 'IT';
  const isAllowed =
    !allowedRoles ||
    allowedRoles.length === 0 ||
    user.role === 'IT' ||
    (user.role === 'Admin' && !isItOnly) ||
    allowedRoles.includes(user.role);

  if (!isAllowed) {
    return (
      <div className="p-10 text-center space-y-3 bg-white rounded-lg border border-slate-200 max-w-lg mx-auto mt-12">
        <div className="w-12 h-12 bg-rose-50 text-rose-700 border border-rose-200 rounded-md flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">ليس لديك صلاحية الوصول لهذه الشاشة</h3>
        <p className="text-xs text-slate-500 leading-relaxed">
          {isItOnly
            ? 'هذه الشاشة مخصصة لقسم تقنية المعلومات (IT) فقط.'
            : 'حسابك الحالي غير مصرح له بفتح هذه الصفحة. يرجى مراجعة مسؤول النظام.'}
        </p>
      </div>
    );
  }

  return children;
}

// App Layout with Sidebar and Navbar
function MainLayout({ children }) {
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  React.useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-[#f4f5f7] flex flex-col selection:bg-[#0f2942] selection:text-white">
      <Navbar onToggleSidebar={() => setSidebarOpen((prev) => !prev)} />
      <div className="flex flex-1 relative">
        <Sidebar mobileOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 min-w-0 p-4 sm:p-5 md:p-6 max-w-[1440px] mx-auto w-full overflow-y-auto">
          <div key={location.pathname} className="page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
    <SettingsProvider>
    <AuthProvider>
      <GlobalSearchableSelect />
      <Router>
        <Suspense fallback={<PageFallback />}>
        <Routes>
          {/* Public Login Route */}
          <Route path="/login" element={<Login />} />

          {/* Protected System Routes */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <MainLayout>
                  <Dashboard />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          {/* ===== WORKFLOW PAGES (New) ===== */}
          <Route
            path="/needs-request"
            element={
              <ProtectedRoute>
                <MainLayout>
                  <NeedsRequest />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/financial-review"
            element={<Navigate to="/needs-request" replace />}
          />

          <Route
            path="/authority-approval"
            element={<Navigate to="/needs-request" replace />}
          />

          {/* ===== EXISTING PAGES ===== */}
          <Route
            path="/tenders"
            element={
              <ProtectedRoute allowedRoles={['TenderOfficer']}>
                <MainLayout>
                  <Tenders />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/envelope-opening"
            element={
              <ProtectedRoute allowedRoles={['CommitteeMember']}>
                <MainLayout>
                  <EnvelopeOpening />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/evaluation"
            element={
              <ProtectedRoute allowedRoles={['CommitteeMember']}>
                <MainLayout>
                  <Evaluation />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/awarding"
            element={
              <ProtectedRoute allowedRoles={['FinancialAuditor']}>
                <MainLayout>
                  <Awarding />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/vendors"
            element={
              <ProtectedRoute allowedRoles={['VendorManager']}>
                <MainLayout>
                  <VendorRegistry />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/sub-files"
            element={
              <ProtectedRoute allowedRoles={['TenderOfficer', 'FinancialAuditor']}>
                <MainLayout>
                  <SubFileDistribution />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/reports"
            element={
              <ProtectedRoute>
                <MainLayout>
                  <OfficialReports />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/archive"
            element={
              <ProtectedRoute allowedRoles={['IT']}>
                <MainLayout>
                  <Archive />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/audit-trail"
            element={
              <ProtectedRoute allowedRoles={['IT']}>
                <MainLayout>
                  <AuditTrail />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/users"
            element={
              <ProtectedRoute allowedRoles={['Admin', 'IT']}>
                <MainLayout>
                  <UserManagement />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <MainLayout>
                  <Settings />
                </MainLayout>
              </ProtectedRoute>
            }
          />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </Router>
    </AuthProvider>
    </SettingsProvider>
    </ErrorBoundary>
  );
}
