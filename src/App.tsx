import { HashRouter, Route, Routes } from "react-router-dom";
import { AppLayout } from "./app/AppLayout";
import { PlaceholderPage } from "./app/PlaceholderPage";
import { SettingsPage } from "./app/SettingsPage";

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
          <Route
            path="transactions"
            element={
              <PlaceholderPage
                title="Transactions"
                description="Record, search and filter your income, expenses and transfers."
                phase="Phases 2–3"
              />
            }
          />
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
          <Route
            path="accounts"
            element={
              <PlaceholderPage
                title="Accounts"
                description="Bank, cash, credit card, wallet and investment accounts."
                phase="Phase 2"
              />
            }
          />
          <Route
            path="categories"
            element={
              <PlaceholderPage
                title="Categories & Tags"
                description="Manage your custom category tree and tags."
                phase="Phase 2"
              />
            }
          />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
