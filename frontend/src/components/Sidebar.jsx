
import { NavLink } from "react-router-dom";

import {
  LayoutDashboard,
  Trees,
  Activity,
  FileText,
  ShieldCheck,
  Coins,
  UserCircle,
  Leaf,
  Map,
  Award,
  Calculator,
  Blocks,
} from "lucide-react";

// ==========================================
// SIDEBAR MENU ITEMS
// ==========================================

const menuItems = [
  {
    name: "Dashboard",
    path: "/",
    icon: LayoutDashboard,
  },
  {
    name: "Projects",
    path: "/projects",
    icon: Trees,
  },
  {
    name: "GIS Dashboard",
    path: "/gis-dashboard",
    icon: Map,
  },
  {
    name: "Monitoring",
    path: "/monitoring",
    icon: Activity,
  },
  {
    name: "Carbon Calculations",
    path: "/carbon-calculations",
    icon: Calculator,
  },
  {
    name: "Blockchain Registry",
    path: "/blockchain",
    icon: Blocks,
  },
  {
    name: "Reports",
    path: "/reports",
    icon: FileText,
  },
  {
    name: "Verification",
    path: "/verification",
    icon: ShieldCheck,
  },
  {
    name: "Carbon Credits",
    path: "/credits",
    icon: Coins,
  },
  {
    name: "Retirement Certificates",
    path: "/certificates",
    icon: Award,
  },
  {
    name: "Profile",
    path: "/profile",
    icon: UserCircle,
  },
];

// ==========================================
// SIDEBAR COMPONENT
// ==========================================

function Sidebar() {
  return (
    <aside className="sidebar">

      {/* BRAND LOGO */}

      <div className="brand">
        <div className="brand-icon">
          <Leaf size={25} />
        </div>

        <div className="brand-text">
          <h2>BlueCarbon</h2>
          <span>REGISTRY &amp; MRV</span>
        </div>
      </div>

      {/* MAIN MENU */}

      <div className="menu-label">
        MAIN MENU
      </div>

      <nav className="sidebar-menu">

        {menuItems.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              className={({ isActive }) =>
                isActive
                  ? "menu-item active"
                  : "menu-item"
              }
            >
              <Icon size={19} strokeWidth={1.8} />

              <span>{item.name}</span>
            </NavLink>
          );
        })}

      </nav>

      {/* SIDEBAR FOOTER */}

      <div className="sidebar-footer">
        <p>Protecting Blue Ecosystems</p>
        <span>Version 1.0.0</span>
      </div>

    </aside>
  );
}

export default Sidebar;
