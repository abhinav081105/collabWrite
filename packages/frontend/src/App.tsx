import { useMemo } from 'react';
import { getAppConfig } from './config';
import { useHealth } from './hooks/useHealth';
import { useRoute } from './lib/routing';
import { useSession } from './lib/session';
import { AuthGate } from './components/AuthGate';
import { Dashboard } from './components/Dashboard';
import { EditorPage } from './components/EditorPage';

export function App() {
  const config = useMemo(getAppConfig, []);
  const route = useRoute();
  const session = useSession();
  const health = useHealth(config.apiUrl);
  const aiEnabled = health?.features.ai ?? false;

  if (!session) {
    return <AuthGate apiUrl={config.apiUrl} />;
  }

  if (route.view === 'dashboard') {
    return <Dashboard aiEnabled={aiEnabled} apiUrl={config.apiUrl} session={session} />;
  }

  return (
    <EditorPage
      key={route.documentId}
      documentId={route.documentId}
      aiEnabled={aiEnabled}
      token={session.token}
      user={session.user}
      share={route.share}
    />
  );
}
