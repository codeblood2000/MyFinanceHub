import { NavLink, Outlet } from "react-router-dom";
import { cn } from "@/lib/utils";
import { navItems } from "./nav";

export function AppLayout() {
  return (
    <div className="bg-background text-foreground flex h-screen print:block print:h-auto">
      <aside className="bg-sidebar text-sidebar-foreground flex w-60 shrink-0 flex-col border-r print:hidden">
        <div className="px-5 py-4 text-lg font-semibold">MyFinanceHub</div>
        <nav className="flex flex-col gap-1 px-3">
          {navItems.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              className={({ isActive }) =>
                cn(
                  "hover:bg-sidebar-accent flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                  isActive && "bg-sidebar-accent text-sidebar-accent-foreground font-medium",
                )
              }
            >
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="flex-1 overflow-auto p-8 print:overflow-visible print:p-0">
        <Outlet />
      </main>
    </div>
  );
}
