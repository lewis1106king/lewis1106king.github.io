import { lazy, Suspense, useEffect, useState } from 'react';
import { useLook } from './components/LookDialog';
import { selfId } from './sync/identity';
import AppShell, { type NavId } from './shell/AppShell';
import CodePage from './pages/CodePage';
import WorkspacePage from './pages/WorkspacePage';
import HomePage from './pages/HomePage';
const PublicSimPage = lazy(() => import('./pages/PublicSimPage'));
const PresentPage = lazy(() => import('./pages/PresentPage'));
const TechPage = lazy(() => import('./pages/TechPage'));
const BenchPage = lazy(() => import('./pages/BenchPage'));
const ComparePage = lazy(() => import('./pages/ComparePage'));
const RecordsPage = lazy(() => import('./pages/RecordsPage'));
const LabPage = lazy(() => import('./pages/LabPage'));
import MissionScreen from './pages/MissionScreen';
import NamePage from './pages/NamePage';
import SharePage from './pages/SharePage';
import WizardPage from './pages/WizardPage';
import GuidePage from './pages/GuidePage';
import ControlPage from './pages/ControlPage';
import BusinessPage from './pages/BusinessPage';
import { EvidencePage, FleetPage, LogsPage, SettingsPage } from './pages/SupportPages';
import { loadLook, applyLook } from './lib/look-store';
import { listMissions } from './sync/db';

type Route =
  | { name: 'home' }
  | { name: 'workspace' }
  | { name: 'start' }
  | { name: 'join' }
  | { name: 'lab' }
  | { name: 'labPro' }
  | { name: 'tech' }
  | { name: 'guide' }
  | { name: 'bench' }
  | { name: 'control' }
  | { name: 'compare' }
  | { name: 'business' }
  | { name: 'records' }
  | { name: 'present' }
  | { name: 'ops' }
  | { name: 'fleet' }
  | { name: 'evidence' }
  | { name: 'logs' }
  | { name: 'settings' }
  | { name: 'name'; code: string }
  | { name: 'share'; code: string }
  | { name: 'mission'; code: string };

function parseRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  const mission = hash.match(/^\/m\/([A-F0-9]{6})$/i);
  const share = hash.match(/^\/s\/([A-F0-9]{6})$/i);
  const named = hash.match(/^\/j\/([A-F0-9]{6})$/i);
  if (mission) return { name: 'mission', code: mission[1].toUpperCase() };
  if (share) return { name: 'share', code: share[1].toUpperCase() };
  if (named) return { name: 'name', code: named[1].toUpperCase() };
  if (hash.startsWith('/start')) return { name: 'start' };
  if (hash.startsWith('/join')) return { name: 'join' };
  if (hash.startsWith('/lab-pro')) return { name: 'labPro' };
  if (hash.startsWith('/lab')) return { name: 'lab' };
  if (hash.startsWith('/tech')) return { name: 'tech' };
  if (hash.startsWith('/guide')) return { name: 'guide' };
  if (hash.startsWith('/bench')) return { name: 'bench' };
  if (hash.startsWith('/control')) return { name: 'control' };
  if (hash.startsWith('/compare')) return { name: 'compare' };
  if (hash.startsWith('/business')) return { name: 'business' };
  if (hash.startsWith('/records')) return { name: 'records' };
  if (hash.startsWith('/present')) return { name: 'present' };
  if (hash.startsWith('/ops')) return { name: 'ops' };
  if (hash.startsWith('/fleet')) return { name: 'fleet' };
  if (hash.startsWith('/evidence')) return { name: 'evidence' };
  if (hash.startsWith('/logs')) return { name: 'logs' };
  if (hash.startsWith('/settings')) return { name: 'settings' };
  if (hash.startsWith('/workspace')) return { name: 'workspace' };
  return { name: 'home' };
}

function go(path: string) {
  window.location.hash = path;
}

function navOf(route: Route): NavId {
  if (route.name === 'start') return 'plan';
  if (route.name === 'mission' || route.name === 'ops' || route.name === 'share') return 'ops';
  if (route.name === 'labPro') return 'lab';
  if (route.name === 'bench') return 'bench';
  if (route.name === 'fleet') return 'fleet';
  if (route.name === 'evidence') return 'evidence';
  if (route.name === 'logs') return 'logs';
  if (route.name === 'settings') return 'settings';
  return 'workspace';
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseRoute);
  const me = selfId();
  const look = useLook();
  const publicRoute = route.name === 'home' || route.name === 'tech' || route.name === 'guide' || route.name === 'lab' || route.name === 'bench' || route.name === 'control' || route.name === 'compare' || route.name === 'business' || route.name === 'records' || route.name === 'present';

  useEffect(() => {
    if (!publicRoute) applyLook(loadLook());
    const onHash = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [publicRoute, look.night]);

  useEffect(() => {
    if (route.name !== 'ops') return;
    void listMissions().then((rows) => {
      if (rows[0]) go(`/m/${rows[0].mission.joinCode}`);
    });
  }, [route.name]);

  if (route.name === 'home') return <HomePage />;
  if (route.name === 'tech') return <Suspense fallback={<p>불러오는 중</p>}><TechPage /></Suspense>;
  if (route.name === 'guide') return <GuidePage />;
  if (route.name === 'lab') return <Suspense fallback={<p>불러오는 중</p>}><PublicSimPage /></Suspense>;
  if (route.name === 'bench') return <Suspense fallback={<p>불러오는 중</p>}><BenchPage /></Suspense>;
  if (route.name === 'control') return <ControlPage />;
  if (route.name === 'compare') return <Suspense fallback={<p>불러오는 중</p>}><ComparePage /></Suspense>;
  if (route.name === 'business') return <BusinessPage />;
  if (route.name === 'records') return <Suspense fallback={<p>불러오는 중</p>}><RecordsPage /></Suspense>;
  if (route.name === 'present') return <Suspense fallback={<p>불러오는 중</p>}><PresentPage /></Suspense>;

  let screen = <WorkspacePage onStart={() => go('/start')} onJoin={() => go('/join')} onLab={() => go('/lab')} onBench={() => go('/bench')} onOpen={(code) => go(`/m/${code}`)} />;
  if (route.name === 'start') screen = <WizardPage onCreated={(code) => go(`/s/${code}`)} onHome={() => go('/')} />;
  else if (route.name === 'join') screen = <CodePage onBack={() => go('/')} onCode={(code) => go(`/j/${code}`)} />;
  else if (route.name === 'labPro') screen = <Suspense fallback={<p>불러오는 중</p>}><LabPage /></Suspense>;
  else if (route.name === 'fleet') screen = <FleetPage />;
  else if (route.name === 'evidence') screen = <EvidencePage />;
  else if (route.name === 'logs') screen = <LogsPage />;
  else if (route.name === 'settings') screen = <SettingsPage />;
  else if (route.name === 'ops') screen = <main className="workspace"><p>최근 임무를 찾는 중입니다. 없으면 작업공간에서 임무를 여세요.</p><p><a href="#/workspace">작업공간으로 이동</a></p></main>;
  else if (route.name === 'name') screen = <NamePage code={route.code} onBack={() => go('/join')} onJoined={() => go(`/m/${route.code}`)} />;
  else if (route.name === 'share') screen = <SharePage code={route.code} onHome={() => go('/')} onMap={() => go(`/m/${route.code}`)} />;
  else if (route.name === 'mission') screen = <MissionScreen code={route.code} selfId={me} onBack={() => go(`/s/${route.code}`)} />;

  return (
    <AppShell active={navOf(route)}>
      {screen}
    </AppShell>
  );
}
