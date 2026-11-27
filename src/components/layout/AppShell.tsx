import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Brain,
  Camera,
  Clock,
  FlaskConical,
  History,
  Info,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  Settings,
  Square,
  Sun,
  User,
  X,
} from 'lucide-react';
import { isHighRiskProfile } from '../../algorithms/recommendationEngine';
import { PausaAppController } from '../../hooks/usePausaApp';
import { DemoScenario, NavRoute } from '../../types';
import {
  ACTIVITY_TYPE_LABELS,
  DEMO_SCENARIO_LABELS,
  RISK_LEVEL_LABELS,
  formatDuration,
} from '../../utils/formatters';

interface AppShellProps {
  app: PausaAppController;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Monitoreo', icon: Camera },
  { id: 'evaluation', label: 'Centro de evaluación', icon: Brain },
  { id: 'profile', label: 'Mi perfil', icon: User },
  { id: 'sessions', label: 'Sesiones', icon: Clock },
  { id: 'history', label: 'Historial', icon: History },
  { id: 'statistics', label: 'Estadísticas', icon: BarChart3 },
  { id: 'settings', label: 'Configuración', icon: Settings },
  { id: 'info', label: 'Información del sistema', icon: Info },
];

const ROUTE_TITLES: Record<NavRoute, string> = {
  dashboard: 'Dashboard',
  monitoring: 'Monitoreo',
  evaluation: 'Centro de evaluación',
  profile: 'Mi perfil',
  sessions: 'Sesiones',
  history: 'Historial',
  statistics: 'Estadísticas',
  settings: 'Configuración',
  info: 'Información del sistema',
};

const ALL_DEMO_SCENARIOS: DemoScenario[] = [
  'low',
  'moderate',
  'elevated',
  'very_high',
  'insufficient_data',
  'unreliable_camera',
  'high_sleepiness_kss',
];

export function AppShell({ app, children }: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavigate = (route: NavRoute) => {
    app.setActiveRoute(route);
    setMobileMenuOpen(false);
  };

  const isSessionActive = app.sessionStatus !== 'idle';
  const isDemo = app.monitoringMode === 'demo';
  const highRisk = isHighRiskProfile(app.settings.profile);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        {/* Brand lockup */}
        <div className="flex items-center justify-between px-5 py-5 border-b border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5E73] rounded-md"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0F5E73] text-white dark:bg-[#167A93]">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              PAUSA
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Cerrar menú de navegación"
            className="lg:hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav aria-label="Navegación principal" className="px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = app.activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap text-left ${
                  active
                    ? 'bg-[#0F5E73]/10 text-[#0F5E73] dark:bg-[#2DD4BF]/12 dark:text-[#2DD4BF]'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Sidebar footer: concise user alias + profile risk + local privacy reminder */}
      <div className="px-5 py-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
            {app.settings.alias || 'Usuario'}
          </span>
          <span className="tabular-nums shrink-0">
            {isSessionActive ? formatDuration(app.activeSeconds) : 'En espera'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => handleNavigate('profile')}
          className="text-left text-[11px] leading-snug text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors block w-full truncate"
        >
          {ACTIVITY_TYPE_LABELS[app.settings.profile.activityType]}
          {' · '}
          <span className={highRisk ? 'font-semibold text-red-700 dark:text-red-400' : ''}>
            {RISK_LEVEL_LABELS[app.settings.profile.riskLevel]}
          </span>
        </button>
        <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Procesamiento 100 % local en tu navegador. Uso orientativo, no médico.
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] text-slate-900 dark:bg-[#0B1320] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white dark:bg-[#111C2E] border-r border-slate-200 dark:border-slate-800 z-20">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-white dark:bg-[#111C2E] border-r border-slate-200 dark:border-slate-800 z-50">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Header */}
        <header className="sticky top-0 z-10 bg-white/95 dark:bg-[#111C2E]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menú de navegación"
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">PAUSA</span>
              <span className="text-slate-300 dark:text-slate-600 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
                {ROUTE_TITLES[app.activeRoute]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={app.toggleTheme}
              aria-label={
                app.settings.theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
              }
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors"
            >
              {app.settings.theme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {isSessionActive ? (
              <button
                type="button"
                onClick={app.finishSession}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Finalizar sesión</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => app.startSession()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-[#0F5E73] text-white hover:bg-[#0C4B5D] dark:bg-[#167A93] dark:hover:bg-[#1B8FA9] transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Iniciar sesión</span>
              </button>
            )}
          </div>
        </header>

        {/* Explicit Permanent Simulated Data Banner (always visible in Simulation Mode) */}
        {isDemo && (
          <div
            role="status"
            className="bg-amber-50 dark:bg-amber-950/55 border-b border-amber-300 dark:border-amber-800/80 px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm text-amber-950 dark:text-amber-100 min-w-0">
              <FlaskConical className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span className="leading-snug">
                <strong className="font-bold uppercase tracking-wide">SIMULACIÓN ACTIVA:</strong>{' '}
                datos ficticios. No se guardan en tu historial real ni modifican tus referencias.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label htmlFor="sim-scenario-quick" className="sr-only">
                Escenario simulado
              </label>
              <select
                id="sim-scenario-quick"
                value={app.demoScenario}
                onChange={(e) => app.setDemoScenario(e.target.value as DemoScenario)}
                className="rounded-md border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {ALL_DEMO_SCENARIOS.map((sc) => (
                  <option key={sc} value={sc}>
                    {DEMO_SCENARIO_LABELS[sc]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={app.exitDemoMode}
                className="px-3 py-1 rounded-md text-xs font-medium bg-amber-900 text-white hover:bg-amber-800 dark:bg-amber-400 dark:text-slate-950 dark:hover:bg-amber-300 transition-colors whitespace-nowrap"
              >
                Salir de simulación
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
