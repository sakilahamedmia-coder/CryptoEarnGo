import React, { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AndroidFrame } from './components/AndroidFrame';
import { ToastContainer } from './components/ToastContainer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingApkInstallBanner } from './components/mobile/FloatingApkInstallBanner';

const MainLayout: React.FC = () => {
  const { theme } = useApp();

  useEffect(() => {
    document.title = 'Crypto Earn Go — Android App';
  }, []);

  return (
    <div
      className={`min-h-[100dvh] flex flex-col ${
        theme === 'dark' ? 'dark bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
      }`}
    >
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 overflow-y-auto bg-slate-950 flex flex-col items-center justify-center sm:py-4">
          <AndroidFrame />
        </div>
      </div>

      <FloatingApkInstallBanner />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <MainLayout />
      </AppProvider>
    </ErrorBoundary>
  );
}
