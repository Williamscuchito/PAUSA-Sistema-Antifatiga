import { EvaluationResultModal } from './components/common/EvaluationResultModal';
import { BreakTimerModal } from './components/dashboard/BreakTimerModal';
import { SelfAssessmentModal } from './components/dashboard/SelfAssessmentModal';
import { ToastStack } from './components/dashboard/ToastStack';
import { AppShell } from './components/layout/AppShell';
import { usePausaApp } from './hooks/usePausaApp';
import { DashboardPage } from './pages/DashboardPage';
import { EvaluationCenterPage } from './pages/EvaluationCenterPage';
import { HistoryPage } from './pages/HistoryPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { ProfilePage } from './pages/ProfilePage';
import { SessionsPage } from './pages/SessionsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { SystemInfoPage } from './pages/SystemInfoPage';
import { WelcomePage } from './pages/WelcomePage';

export default function App() {
  const app = usePausaApp();

  if (app.showWelcome) {
    return (
      <WelcomePage
        theme={app.settings.theme}
        onToggleTheme={app.toggleTheme}
        onSelectMode={app.enterApp}
      />
    );
  }

  const isCurrentlyDriving = Boolean(
    app.settings.profile.activityType === 'driving' &&
      app.settings.profile.isCurrentlyDriving
  );

  return (
    <>
      <AppShell app={app}>
        {app.activeRoute === 'dashboard' && <DashboardPage app={app} />}
        {app.activeRoute === 'monitoring' && <MonitoringPage app={app} />}
        {app.activeRoute === 'evaluation' && <EvaluationCenterPage app={app} />}
        {app.activeRoute === 'profile' && <ProfilePage app={app} />}
        {app.activeRoute === 'sessions' && <SessionsPage app={app} />}
        {app.activeRoute === 'history' && <HistoryPage app={app} />}
        {app.activeRoute === 'statistics' && <StatisticsPage app={app} />}
        {app.activeRoute === 'settings' && <SettingsPage app={app} />}
        {app.activeRoute === 'info' && <SystemInfoPage />}
      </AppShell>

      <EvaluationResultModal
        payload={app.evaluationPopup}
        isCurrentlyDriving={isCurrentlyDriving}
        onClose={app.dismissEvaluationPopup}
        onOpenProfile={() => app.setActiveRoute('profile')}
        onPrimaryAction={(action, guidance) => {
          if (action === 'start_break') {
            const breakSec =
              guidance.suggestedMinutesMin >= 10
                ? 720
                : guidance.suggestedMinutesMin >= 5
                  ? 420
                  : 180;
            app.startBreak(app.currentRecommendation ?? undefined, breakSec);
          } else if (action === 'open_assessment') {
            app.openAssessmentModal();
          } else if (action === 'go_monitoring') {
            app.setActiveRoute('monitoring');
          } else if (action === 'start_session') {
            app.startSession();
          } else if (action === 'go_evaluation') {
            app.setActiveRoute('evaluation');
          }
        }}
      />

      <SelfAssessmentModal
        open={app.isAssessmentModalOpen}
        onClose={app.closeAssessmentModal}
        onSubmit={app.submitSelfAssessment}
      />

      <BreakTimerModal
        activeBreak={app.activeBreak}
        onTogglePause={app.togglePauseBreak}
        onComplete={() => app.completeActiveBreak(true)}
        onCancel={app.cancelActiveBreak}
      />

      <ToastStack
        notifications={app.notifications}
        onDismiss={app.dismissNotification}
        onAction={(actionType, id) => {
          app.dismissNotification(id);
          if (actionType === 'open_assessment') {
            app.openAssessmentModal();
          } else if (actionType === 'start_break') {
            app.startBreak();
          } else if (actionType === 'go_monitoring') {
            app.setActiveRoute('monitoring');
          }
        }}
      />
    </>
  );
}
