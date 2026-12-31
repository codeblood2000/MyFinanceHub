import { HashRouter, Route, Routes } from "react-router-dom";
import { AccountsPage } from "./app/AccountsPage";
import { AppLayout } from "./app/AppLayout";
import { CategoriesPage } from "./app/CategoriesPage";
import { DashboardPage } from "./app/DashboardPage";
import { ReportsPage } from "./app/reports/ReportsPage";
import { SettingsPage } from "./app/SettingsPage";
import { TransactionsPage } from "./app/TransactionsPage";

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="transactions" element={<TransactionsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/:reportId" element={<ReportsPage />} />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
