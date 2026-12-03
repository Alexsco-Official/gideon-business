import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useParams,
} from 'react-router-dom';

import { AuthProvider } from '../features/auth/AuthContext';
import {
  LoginPage,
  SignupPage,
} from '../features/auth/AuthPages';
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from '../features/auth/PasswordPages';
import {
  ConversationsPage,
  ConversationDetailPage,
} from '../features/conversations/ConversationsPage';
import { CustomersPage } from '../features/customers/CustomersPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { KnowledgePage } from '../features/knowledge/KnowledgePage';
import { InvoiceDetailPage } from '../features/invoices/InvoiceDetailPage';
import { InvoicesPage } from '../features/invoices/InvoicesPage';
import { LeadsPage } from '../features/leads/LeadsPage';
import { OnboardingPage } from '../features/onboarding/OnboardingPage';
import { ProductsPage } from '../features/products/ProductsPage';
import { RecordsPage } from '../features/records/RecordsPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { SuppliersPage } from '../features/suppliers/SuppliersPage';

import { ProtectedLayout } from '../layouts/ProtectedLayout';
import { InventoryPage } from '../features/inventory/InventoryPage';

function OldChatRedirect() {
  const { id } = useParams();

  return (
    <Navigate to={id ? `/assistant/${id}` : '/assistant'} replace />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public routes */}
          <Route
            path="/login"
            element={<LoginPage />}
          />

          <Route
            path="/signup"
            element={<SignupPage />}
          />

          <Route
            path="/forgot-password"
            element={<ForgotPasswordPage />}
          />

          <Route
            path="/reset-password"
            element={<ResetPasswordPage />}
          />

          <Route
            path="/onboarding"
            element={<OnboardingPage />}
          />

          {/* Protected application */}
          <Route element={<ProtectedLayout />}>
            <Route
              path="/dashboard"
              element={<DashboardPage />}
            />

            <Route
              path="/leads"
              element={<LeadsPage />}
            />

            <Route
              path="/customers"
              element={<CustomersPage />}
            />

            <Route
              path="/invoices"
              element={<InvoicesPage />}
            />

            <Route
              path="/invoices/:id"
              element={<InvoiceDetailPage />}
            />

            <Route
              path="/suppliers"
              element={<SuppliersPage />}
            />

            <Route
              path="/assistant"
              element={<ConversationsPage />}
            />

            <Route
              path="/assistant/:id"
              element={<ConversationDetailPage />}
            />

            {/* The page used to live at /conversations. Old links and
                bookmarks still work. */}
            <Route
              path="/conversations"
              element={<OldChatRedirect />}
            />

            <Route
              path="/conversations/:id"
              element={<OldChatRedirect />}
            />

            <Route
              path="/knowledge"
              element={<KnowledgePage />}
            />

            <Route
              path="/records"
              element={<RecordsPage />}
            />

            <Route
              path="/products"
              element={<ProductsPage />}
            />

            <Route
  path="/inventory"
  element={<InventoryPage />}
/>

            <Route
              path="/settings"
              element={<SettingsPage />}
            />
          </Route>

          {/* Fallback */}
          <Route
            path="*"
            element={
              <Navigate
                to="/dashboard"
                replace
              />
            }
          />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
