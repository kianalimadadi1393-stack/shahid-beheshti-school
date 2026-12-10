/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicPortal } from './components/PublicPortal';
import { DashboardShell } from './components/DashboardShell';

function SchoolRoot() {
  const { authReady, profile } = useAuth();
  const [viewMode, setViewMode] = useState<'public' | 'workspace'>('workspace');

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        در حال بارگذاری سامانه هوشمند مدرسه شهید بهشتی گرمسار...
      </div>
    );
  }

  if (!profile || viewMode === 'public') {
    return <PublicPortal onEnterWorkspace={() => setViewMode('workspace')} />;
  }

  return <DashboardShell onBackToPublic={() => setViewMode('public')} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SchoolRoot />
      </AuthProvider>
    </ErrorBoundary>
  );
}
