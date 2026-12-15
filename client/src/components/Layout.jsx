import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import useEscapeKey from '../hooks/useEscapeKey.js';
import CommandPalette from './CommandPalette.jsx';
import { PageTransition } from './MotionPrimitives.jsx';
import QuickLogModal from './QuickLogModal.jsx';
import Sidebar from './Sidebar.jsx';
import ToastContainer from './Toast.jsx';
import TopHeader from './TopHeader.jsx';

export default function Layout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Close mobile/split-screen drawer automatically on route changes
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname, location.search]);

  useEscapeKey(mobileOpen, () => setMobileOpen(false), {
    closeInTextarea: true,
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="min-h-screen w-full overflow-x-hidden flex bg-[var(--dp-canvas)] text-[var(--dp-text)]">
      <Sidebar
        mobileOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
      />

      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <TopHeader
          onOpenSidebar={() => setMobileOpen(true)}
          onOpenCommandPalette={() => setPaletteOpen(true)}
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-5 sm:py-6 max-w-7xl w-full mx-auto min-w-0">
          <AnimatePresence mode="wait">
            <PageTransition key={location.pathname}>
              <Outlet />
            </PageTransition>
          </AnimatePresence>
        </main>
      </div>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <QuickLogModal />
      <ToastContainer />
    </div>
  );
}
