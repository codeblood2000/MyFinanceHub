import { HashRouter, Route, Routes } from "react-router-dom";
import { AccountsPage } from "./app/AccountsPage";
import { AppLayout } from "./app/AppLayout";
import { CategoriesPage } from "./app/CategoriesPage";
import { PlaceholderPage } from "./app/PlaceholderPage";
import { SettingsPage } from "./app/SettingsPage";
import { TransactionsPage } from "./app/TransactionsPage";

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route
            index
            element={
              <PlaceholderPage
                title="Dashboard"
                description="Income vs expense, top categories and account balances."
                phase="Phase 4"
              />
            }
          />
          <Route path="transactions" element={<TransactionsPage />} />
          <Route
            path="reports"
            element={
              <PlaceholderPage
                title="Reports"
                description="Custom reports by category, tag and timeframe."
                phase="Phase 4"
              />
            }
          />
          <Route path="accounts" element={<AccountsPage />} />
          <Route path="categories" element={<CategoriesPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
