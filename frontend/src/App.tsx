import { Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { I18nProvider } from "@/lib/i18n";
import AppShell from "@/components/AppShell";
import Dashboard from "@/pages/Dashboard";
import Intake from "@/pages/Intake";
import SearchPage from "@/pages/Search";
import Loads from "@/pages/Loads";
import Lab from "@/pages/Lab";
import SettingsPage from "@/pages/Settings";
import Clients from "@/pages/Clients";
import Reports from "@/pages/Reports";
import Certificate from "@/pages/Certificate";
import SmsLog from "@/pages/SmsLog";
import Cancellations from "@/pages/Cancellations";
import TvScreen from "@/pages/TvScreen";
import TvAdmin from "@/pages/TvAdmin";
import Factures from "@/pages/Factures";
import Commercial from "@/pages/Commercial";
import CommercialCertificate from "@/pages/CommercialCertificate";
import Audit from "@/pages/Audit";
import Comptabilite from "@/pages/Comptabilite";
import Login from "@/pages/Login";
import Help from "@/pages/Help";
import Workforce from "@/pages/Workforce";
import ManagerDashboard from "@/pages/ManagerDashboard";
import Analytics from "@/pages/Analytics";

export default function App() {
  return (
    <I18nProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/tv" element={<TvScreen />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/intake" element={<Intake />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/loads" element={<Loads />} />
          <Route path="/lab" element={<Lab />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/manager" element={<ManagerDashboard />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/workforce" element={<Workforce />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/factures" element={<Factures />} />
          <Route path="/comptabilite" element={<Comptabilite />} />
          <Route path="/commercial" element={<Commercial />} />
          <Route path="/help" element={<Help />} />
          <Route path="/audit" element={<Audit />} />
          <Route path="/commercial/certificate/:id" element={<CommercialCertificate />} />
          <Route path="/certificate/:id" element={<Certificate />} />
          <Route path="/sms" element={<SmsLog />} />
          <Route path="/cancellations" element={<Cancellations />} />
          <Route path="/tv-admin" element={<TvAdmin />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors />
    </I18nProvider>
  );
}
