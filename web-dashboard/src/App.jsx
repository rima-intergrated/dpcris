import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import SetPassword from "./pages/SetPassword";
// Dashboard pulls in Recharts; lazy-loading keeps its parse cost off the
// consumer PWA's first load (and off every other route's initial bundle).
const Dashboard = lazy(() => import("./pages/Dashboard"));
import Operators from "./pages/Operators";
import Users from "./pages/Users";
import Permissions from "./pages/Permissions";
import OperatorApplications from "./pages/OperatorApplications";
import OperatorApplicationForm from "./pages/OperatorApplicationForm";
import Parcels from "./pages/Parcels";
import Guardrails from "./pages/Guardrails";
import Complaints from "./pages/Complaints";
import Tariffs from "./pages/Tariffs";
import ServiceStandards from "./pages/ServiceStandards";
import AuditLogs from "./pages/AuditLogs";
import ConsumerLayout from "./consumer/ConsumerLayout";
import TrackPage from "./consumer/TrackPage";
import AssistantPage from "./consumer/AssistantPage";
import ComplaintsPage from "./consumer/ComplaintsPage";
import AccountPage from "./consumer/AccountPage";
import { Spinner } from "./components/ui";

const COMMAND_ROLES = ["MACRA_ADMIN", "MACRA_OFFICER", "OPERATOR_ADMIN"];

function RequireAuth({ children, roles = COMMAND_ROLES }) {
  const { user, loading, hasRole } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Spinner label="Checking your session…" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles.length && !hasRole(...roles)) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="max-w-md rounded-2xl border border-gray-300 bg-macra-red/10 p-6 text-center">
          <h1 className="text-lg font-bold text-gray-900">Access restricted</h1>
          <p className="mt-2 text-sm text-gray-700">
            The MACRA Command Centre is for MACRA officers and operator administrators. Your role ({user.role}) cannot
            access this console — consumers use the consumer portal at /consumer/track, field agents use the field app.
          </p>
          <a href="/login" className="mt-4 inline-block text-sm font-semibold text-macra-redDark underline">
            Back to sign in
          </a>
        </div>
      </div>
    );
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/consumer" element={<ConsumerLayout />}>
          <Route index element={<Navigate to="track" replace />} />
          <Route path="track" element={<TrackPage />} />
          <Route path="assistant" element={<AssistantPage />} />
          <Route path="complaints" element={<ComplaintsPage />} />
          <Route path="account" element={<AccountPage />} />
        </Route>
        <Route path="/set-password" element={<SetPassword />} />
        <Route path="/operator-application" element={<OperatorApplicationForm />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route
            index
            element={
              <Suspense
                fallback={
                  <div className="flex min-h-[50vh] items-center justify-center">
                    <Spinner label="Loading command overview…" />
                  </div>
                }
              >
                <Dashboard />
              </Suspense>
            }
          />
          <Route path="operators" element={<Operators />} />
          <Route path="users" element={<Users />} />
          <Route path="roles" element={<Permissions />} />
          <Route path="operator-applications" element={<OperatorApplications />} />
          <Route path="parcels" element={<Parcels />} />
          <Route path="guardrails" element={<Guardrails />} />
          <Route path="complaints" element={<Complaints />} />
          <Route path="tariffs" element={<Tariffs />} />
          <Route path="service-standards" element={<ServiceStandards />} />
          <Route path="audit" element={<AuditLogs />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
