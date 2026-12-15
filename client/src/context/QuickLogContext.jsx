import { createContext, useCallback, useContext, useState } from 'react';

const QuickLogContext = createContext(null);

const VALID_TABS = new Set(['dsa', 'note', 'task']);

export function QuickLogProvider({ children }) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTabState] = useState('dsa');
  const [quickLogContext, setQuickLogContext] = useState(null);

  const openQuickLog = useCallback((tab = 'dsa', context = null) => {
    setActiveTabState(VALID_TABS.has(tab) ? tab : 'dsa');
    setQuickLogContext(context || null);
    setIsOpen(true);
  }, []);

  const closeQuickLog = useCallback(() => {
    setIsOpen(false);
    setQuickLogContext(null);
  }, []);

  const setActiveTab = useCallback((tab) => {
    if (VALID_TABS.has(tab)) {
      setActiveTabState(tab);
    }
  }, []);

  return (
    <QuickLogContext.Provider
      value={{
        isOpen,
        activeTab,
        quickLogContext,
        setActiveTab,
        openQuickLog,
        closeQuickLog,
      }}
    >
      {children}
    </QuickLogContext.Provider>
  );
}

export function useQuickLog() {
  const ctx = useContext(QuickLogContext);
  if (!ctx) {
    throw new Error('useQuickLog must be used within QuickLogProvider');
  }
  return ctx;
}
