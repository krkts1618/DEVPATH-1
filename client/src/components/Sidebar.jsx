import { NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Code2,
  Compass,
  FileText,
  FolderKanban,
  Home,
  ListChecks,
  Repeat,
  Settings,
  Timer,
  X,
} from 'lucide-react';
import BrandLogo from './BrandLogo.jsx';
import { EASE_OUT_EXPO } from './MotionPrimitives.jsx';

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/', label: 'Today', icon: Home, end: true },
      { to: '/planner', label: 'Daily Planner', icon: ListChecks },
      { to: '/roadmaps', label: 'Roadmaps', icon: Compass },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    label: 'Mastery',
    items: [
      { to: '/dsa-vault', label: 'DSA Vault', icon: Code2 },
      { to: '/revision', label: 'Revisions', icon: Repeat },
      { to: '/notes', label: 'Notes', icon: FileText },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
    ],
  },
  {
    label: 'Focus & System',
    items: [
      { to: '/focus', label: 'Focus Timer', icon: Timer },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
      { to: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

function SidebarContent({ onClose, layoutGroupId, isDrawer = false }) {
  const location = useLocation();

  return (
    <>
      <div className="h-16 px-5 flex items-center justify-between border-b border-[var(--dp-border)] shrink-0">
        <NavLink
          to="/"
          onClick={onClose}
          className="flex items-center group min-w-0"
        >
          <BrandLogo />
        </NavLink>

        {isDrawer && (
          <button
            type="button"
            onClick={onClose}
            className="lg:hidden p-1.5 rounded-lg text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)] cursor-pointer"
            aria-label="Close navigation drawer"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <LayoutGroup id={layoutGroupId}>
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--dp-text-secondary)]">
                {group.label}
              </p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isRouteActive = item.end
                    ? location.pathname === item.to
                    : location.pathname === item.to ||
                      location.pathname.startsWith(`${item.to}/`);

                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={onClose}
                      className="relative flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors"
                    >
                      {isRouteActive && (
                        <motion.div
                          layoutId={`${layoutGroupId}-indicator`}
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 32,
                          }}
                          className="absolute inset-0 rounded-xl bg-[#3B8266]/15 border border-[#3B8266]/35 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]"
                        />
                      )}
                      <Icon
                        className={`relative z-10 w-4 h-4 shrink-0 transition-colors ${
                          isRouteActive
                            ? 'text-[#52A683]'
                            : 'text-[var(--dp-text-secondary)]'
                        }`}
                      />
                      <span
                        className={`relative z-10 transition-colors ${
                          isRouteActive
                            ? 'text-[#52A683] font-semibold'
                            : 'text-[var(--dp-text-secondary)] hover:text-[var(--dp-text)]'
                        }`}
                      >
                        {item.label}
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </LayoutGroup>

      <div className="p-4 border-t border-[var(--dp-border)] shrink-0">
        <div className="dp-card-alt rounded-xl p-3 flex items-center gap-2.5">
          <BookOpen className="w-4 h-4 text-[#52A683] shrink-0" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--dp-text)] truncate">
              Asia/Kolkata (IST)
            </p>
            <p className="text-[11px] text-[var(--dp-text-secondary)] truncate">
              Mon–Fri Streak • Sat/Sun Review
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

export default function Sidebar({ mobileOpen, onClose }) {
  return (
    <>
      {/* Desktop Fixed Sidebar (>= lg) */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 z-40 w-64 dp-card border-r border-t-0 border-b-0 border-l-0 flex-col">
        <SidebarContent onClose={onClose} layoutGroupId="sidebar-desktop" />
      </aside>

      {/* Mobile & Half-Screen Split Drawer (< lg) */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16 }}
            style={{ pointerEvents: mobileOpen ? 'auto' : 'none' }}
            className="fixed inset-0 z-50 lg:hidden flex"
          >
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              style={{ pointerEvents: mobileOpen ? 'auto' : 'none' }}
              onClick={onClose}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280, transition: { duration: 0.14 } }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              style={{ pointerEvents: mobileOpen ? 'auto' : 'none' }}
              className="relative z-10 w-64 max-w-[82vw] h-full dp-card border-r border-t-0 border-b-0 border-l-0 flex flex-col shadow-2xl"
              role="dialog"
              aria-modal="true"
              aria-label="Mobile navigation menu"
            >
              <SidebarContent
                onClose={onClose}
                layoutGroupId="sidebar-drawer"
                isDrawer
              />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
