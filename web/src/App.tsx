import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { lazy, type ReactNode } from 'react'
import Layout from './components/Layout'
import { RequirePasswordChanged, RequirePermission } from './components/auth/RequirePermission'
import { AuthProvider } from './contexts/AuthContext'
import Login from './pages/Login'
import ChangePassword from './pages/account/ChangePassword'
import type { Permission } from './types/auth'

// Each page is its own chunk, loaded on first visit (Layout shows a spinner
// meanwhile): the dashboard no longer downloads recharts, reactflow or the
// catalog pages.
const Dashboard = lazy(() => import('./pages/Dashboard'))
const EventsTimeline = lazy(() => import('./pages/EventsTimeline'))
const EventsStreamline = lazy(() => import('./pages/EventsStreamline'))
const EventsCalendar = lazy(() => import('./pages/EventsCalendar'))
const EventsOverlaps = lazy(() => import('./pages/EventsOverlaps'))
const CreateEvent = lazy(() => import('./pages/CreateEvent'))
const EventDetail = lazy(() => import('./pages/EventDetail'))
const CatalogTable = lazy(() => import('./pages/CatalogTable'))
const CreateCatalog = lazy(() => import('./pages/CreateCatalog'))
const CatalogDetail = lazy(() => import('./pages/CatalogDetail'))
const Architecture = lazy(() => import('./pages/Architecture'))
const DriftsList = lazy(() => import('./pages/DriftsList'))
const RpaUsage = lazy(() => import('./pages/RpaUsage'))
const CreateDrift = lazy(() => import('./pages/CreateDrift'))
const CreateRpaOperation = lazy(() => import('./pages/CreateRpaOperation'))
const Freezes = lazy(() => import('./pages/Freezes'))
const Locks = lazy(() => import('./pages/Locks'))
const CreateLock = lazy(() => import('./pages/CreateLock'))
const Insights = lazy(() => import('./pages/Insights'))
const ThemeTest = lazy(() => import('./pages/ThemeTest'))
const Links = lazy(() => import('./pages/Links'))
const UsersPage = lazy(() => import('./pages/admin/UsersPage'))
const TeamsPage = lazy(() => import('./pages/admin/TeamsPage'))
const ApiKeysPage = lazy(() => import('./pages/admin/ApiKeysPage'))

const guard = (perm: Permission, page: ReactNode) => <RequirePermission perm={perm}>{page}</RequirePermission>

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/account/password" element={<RequirePermission><ChangePassword /></RequirePermission>} />
        <Route path="/" element={<RequirePasswordChanged><Layout /></RequirePasswordChanged>}>
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={guard('event:read', <Dashboard />)} />
          <Route path="events/timeline" element={guard('event:read', <EventsTimeline />)} />
          <Route path="events/streamline" element={guard('event:read', <EventsStreamline />)} />
          <Route path="events/calendar" element={guard('event:read', <EventsCalendar />)} />
          <Route path="events/overlaps" element={guard('event:read', <EventsOverlaps />)} />
          <Route path="events/create" element={guard('event:write', <CreateEvent />)} />
          <Route path="events/:eventId" element={guard('event:read', <EventDetail />)} />
          <Route path="documentation" element={<Navigate to="/dashboard" replace />} />
          <Route path="catalog" element={guard('catalog:read', <CatalogTable />)} />
          <Route path="catalog/create" element={guard('catalog:write', <CreateCatalog />)} />
          <Route path="catalog/edit/:name" element={guard('catalog:write', <CreateCatalog />)} />
          <Route path="catalog/dependencies" element={guard('catalog:read', <Architecture />)} />
          <Route path="catalog/version-compliance" element={<Navigate to="/catalog" replace />} />
          <Route path="catalog/:serviceName" element={guard('catalog:read', <CatalogDetail />)} />
          <Route path="catalog/:serviceName/events" element={guard('catalog:read', <CatalogDetail />)} />
          <Route path="drifts" element={guard('event:read', <DriftsList />)} />
          <Route path="drifts/all" element={<Navigate to="/drifts" replace />} />
          <Route path="drifts/create" element={guard('event:write', <CreateDrift />)} />
          <Route path="rpa" element={guard('event:read', <RpaUsage />)} />
          <Route path="rpa/create" element={guard('event:write', <CreateRpaOperation />)} />
          <Route path="freezes" element={guard('event:read', <Freezes />)} />
          <Route path="locks" element={guard('lock:read', <Locks />)} />
          <Route path="locks/create" element={guard('lock:write', <CreateLock />)} />
          <Route path="insights" element={guard('event:read', <Insights />)} />
          <Route path="links" element={guard('links:read', <Links />)} />
          <Route path="admin" element={<Navigate to="/admin/users" replace />} />
          <Route path="admin/users" element={guard('access:manage', <UsersPage />)} />
          <Route path="admin/teams" element={guard('access:manage', <TeamsPage />)} />
          <Route path="admin/api-keys" element={guard('access:manage', <ApiKeysPage />)} />
          <Route path="theme-test" element={<ThemeTest />} />
        </Route>
      </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
