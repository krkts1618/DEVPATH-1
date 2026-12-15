import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { QuickLogProvider } from './context/QuickLogContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { TimerProvider } from './context/TimerContext.jsx';
import AnalyticsPage from './pages/AnalyticsPage.jsx';
import CalendarPage from './pages/CalendarPage.jsx';
import DailyPlannerPage from './pages/DailyPlannerPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import DsaVaultPage from './pages/DsaVaultPage.jsx';
import FocusTimerPage from './pages/FocusTimerPage.jsx';
import NotesPage from './pages/NotesPage.jsx';
import ProjectDetailPage from './pages/ProjectDetailPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import RevisionPage from './pages/RevisionPage.jsx';
import RoadmapDetailPage from './pages/RoadmapDetailPage.jsx';
import RoadmapsPage from './pages/RoadmapsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

export default function App() {
  return (
    <ThemeProvider>
      <TimerProvider>
        <QuickLogProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<Layout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/planner" element={<DailyPlannerPage />} />
                <Route path="/roadmaps" element={<RoadmapsPage />} />
                <Route path="/roadmaps/:id" element={<RoadmapDetailPage />} />
                <Route path="/dsa-vault" element={<DsaVaultPage />} />
                <Route path="/revision" element={<RevisionPage />} />
                <Route path="/notes" element={<NotesPage />} />
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/:id" element={<ProjectDetailPage />} />
                <Route path="/focus" element={<FocusTimerPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </QuickLogProvider>
      </TimerProvider>
    </ThemeProvider>
  );
}
