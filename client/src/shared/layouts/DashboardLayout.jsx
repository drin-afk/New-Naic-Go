import { Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BarChart3, Bell, Bus, CarFront, ClipboardCheck, ClipboardList, Construction, FileWarning, Flag, Home, Link2, LogOut, Map, Menu, Radio, ScrollText, Search, Settings, ShieldCheck, Tag, UserCircle, Users, X } from 'lucide-react';
import { useDialogFocus } from '@/shared/hooks/useDialogFocus';
import Logo from '@/shared/components/Logo';
import { Loading } from '@/shared/components/ui/Loading';
import { useAuth } from '@/shared/context/AuthContext';

const MENUS = {
  commuter: [
    { to: '/commuter/dashboard', label: 'Dashboard', icon: Home },
    { to: '/routes', label: 'Find a Route', icon: Search },
    { to: '/commuter/reports/new', label: 'Report a Driver', icon: Flag },
    { to: '/commuter/reports', label: 'My Reports', icon: FileWarning, end: true },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/commuter/profile', label: 'Profile & Security', icon: UserCircle },
  ],
  driver: [
    { to: '/driver/dashboard', label: 'Dashboard', icon: Home },
    { to: '/driver/vehicles', label: 'My Vehicles', icon: CarFront },
    { to: '/driver/assignments', label: 'Assignments', icon: Map },
    { to: '/driver/update-requests', label: 'Update Requests', icon: ClipboardList },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/driver/profile', label: 'Profile & Security', icon: UserCircle },
  ],
  admin: [
    { to: '/admin/dashboard', label: 'Dashboard', icon: Home },
    { section: 'Transportation' },
    { to: '/admin/terminals', label: 'Terminals', icon: Map },
    { to: '/admin/routes', label: 'Routes', icon: Activity },
    { to: '/admin/fares', label: 'Fares', icon: Tag },
    { to: '/admin/transportation-types', label: 'Transportation Types', icon: Bus },
    { to: '/admin/vehicles', label: 'Vehicles', icon: Bus },
    { to: '/admin/assignments', label: 'Assignments', icon: Link2 },
    { section: 'User Management' },
    { to: '/admin/drivers', label: 'Drivers', icon: ShieldCheck },
    { to: '/admin/users?role=commuter', label: 'Commuters', icon: Users },
    { to: '/admin/users?role=admin', label: 'Administrator Accounts', icon: ShieldCheck },
    { section: 'Monitoring' },
    { to: '/admin/availability', label: 'Vehicle Availability', icon: Radio },
    { to: '/admin/obstructions', label: 'Road Advisories', icon: Construction },
    { to: '/admin/reports', label: 'Driver Reports', icon: FileWarning },
    { to: '/admin/update-requests', label: 'Update Requests', icon: ClipboardCheck },
    { section: 'System Administration' },
    { to: '/admin/analytics', label: 'Reports & Analytics', icon: BarChart3 },
    { to: '/admin/audit-logs', label: 'Activity Logs', icon: ScrollText },
    { to: '/admin/research', label: 'Data Review', icon: Search },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/admin/profile', label: 'Account Security', icon: Settings },
  ],
};

export default function DashboardLayout() {
  const { user, logout, loggingOut, unread, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const drawer = useDialogFocus(open, () => setOpen(false));
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => { setOpen(false); refresh(); }, [location.pathname, location.search, refresh]);

  const menu = MENUS[user?.role] || [];
  const roleLabel = { commuter: 'Commuter', driver: 'Driver', admin: 'Administrator' }[user?.role];
  const doLogout = async () => { if (await logout()) navigate('/', { replace: true }); };

  const Sidebar = (
    <nav className="workspace-nav flex h-full flex-col" aria-label="Dashboard">
      <div className="flex h-16 items-center border-b border-gray-200 px-5"><Logo to="/" /></div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {menu.map((m, i) => m.section ? (
          <p key={i} className="px-3 pb-1 pt-4 text-[11px] font-bold uppercase tracking-wider text-muted">{m.section}</p>
        ) : (
          <NavLink key={m.to} to={m.to} end={m.end}
            className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive && (!m.to.includes('?') || new URLSearchParams(location.search).get('role')===new URLSearchParams(m.to.split('?')[1]).get('role')) ? 'bg-maroon-50 text-maroon ring-1 ring-maroon/10' : 'text-muted hover:bg-warm hover:text-ink'}`}>
            <m.icon className="h-[18px] w-[18px] shrink-0" aria-hidden /> <span className="flex-1">{m.label}</span>
            {m.to === '/notifications' && unread > 0 && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] text-white">{unread}</span>}
          </NavLink>
        ))}
      </div>
      <div className="border-t border-gray-200 p-3">
        <button onClick={doLogout} disabled={loggingOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-muted hover:bg-warm hover:text-maroon">
          <LogOut className="h-[18px] w-[18px]" aria-hidden /> Log out
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen bg-warm">
      <a href="#dash-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-gray-200 bg-white lg:block">{Sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <aside ref={drawer} role="dialog" aria-modal="true" aria-label="Account navigation" tabIndex={-1} className="absolute inset-y-0 left-0 w-72 max-w-[90vw] bg-white shadow-lift">
            <button className="icon-button absolute right-2 top-2 text-muted" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
            {Sidebar}
          </aside>
        </div>
      )}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-black/5 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-2">
            <button className="icon-button lg:hidden" aria-expanded={open} onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-6 w-6" /></button>
            <span className="hidden text-sm font-semibold text-muted md:inline">NaicGo workspace</span><span className="rounded-full bg-maroon-50 px-3 py-1 text-xs font-bold text-maroon">{roleLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/notifications" className="icon-button relative text-ink/70" aria-label={`Notifications (${unread} unread)`}>
              <Bell className="h-5 w-5" />
              {unread > 0 && <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-white" />}
            </Link>
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold leading-tight">{user?.full_name}</p>
              <p className="text-xs text-muted">@{user?.username}</p>
            </div>
          </div>
        </header>
        <main id="dash-main" className="mx-auto w-full min-w-0 max-w-[1600px] px-4 py-6 sm:px-6 lg:px-8"><Suspense fallback={<Loading rows={3} />}><Outlet /></Suspense></main>
      </div>
    </div>
  );
}
