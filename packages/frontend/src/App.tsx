import { useMemo } from 'react';
import { getAppConfig } from './config';
import { resetNoticeFromLocation, resetTokenFromLocation, useRoute } from './lib/routing';
import { useSession } from './lib/session';
import { AuthGate } from './components/AuthGate';
import { Dashboard } from './components/Dashboard';
import { EditorPage } from './components/EditorPage';
import { ProfilePage } from './components/ProfilePage';
import { ResetPassword } from './components/ResetPassword';

export function App() {
  const config = useMemo(getAppConfig, []);
  const route = useRoute();
  const session = useSession();
  const resetToken = resetTokenFromLocation(window.location.pathname, window.location.search);

  if (resetToken !== null) {
    return <ResetPassword apiUrl={config.apiUrl} token={resetToken} />;
  }

  if (!session) {
    return <AuthGate apiUrl={config.apiUrl} notice={resetNoticeFromLocation(window.location.search)} />;
  }

  if (route.view === 'profile') {
    return <ProfilePage apiUrl={config.apiUrl} session={session} />;
  }

  if (route.view === 'dashboard') {
    return <Dashboard apiUrl={config.apiUrl} session={session} />;
  }

  return (
    <EditorPage
      key={route.documentId}
      documentId={route.documentId}
      token={session.token}
      user={session.user}
      share={route.share}
    />
  );
}
