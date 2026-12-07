import { Suspense, useState, type ComponentType } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { isToday } from 'date-fns'
import {
  AlignLeft, BarChart3, BookOpen, Bot, Braces, CalendarDays, ChartGantt, Circle, ExternalLink, GitBranch, LayoutDashboard,
  Link as LinkIcon, Lock, MessageSquare, Network, Orbit, PanelLeftClose, PanelLeftOpen, Plus, Blend,
} from 'lucide-react'
import ThemeToggle from './ThemeToggle'
import OpenSourceBanner from './OpenSourceBanner'
import StaticModeBanner from './StaticModeBanner'
import DemoBanner from './DemoBanner'
import Footer from './Footer'
import ImpactBanner from './ImpactBanner'
import LinksSearch from './LinksSearch'
import Logo from './Logo'
import CreatePanelHost from './CreatePanelHost'
import { Menu, MenuItem } from './ui/menu'
import { LiveDot, Loading } from './ui/panel'
import { useCreatePanel, type CreatePanelType } from '../contexts/createPanel'
import { EventSheetProvider } from '../contexts/EventSheetContext'
import { useNow } from '../hooks/useNow'
import { useRecentEvents } from '../hooks/useRecentEvents'
import { getSlackEventsChannelUrl } from '../config'
import { eventWindow, findConflicts } from '../lib/events'
import { catalogListQuery } from '../lib/queries'
import { cn } from '../lib/utils'

type Icon = ComponentType<{ className?: string; strokeWidth?: number }>

interface NavItem {
  name: string
  href: string
  icon: Icon
  /** Opens outside the application, in a new tab. */
  external?: boolean
}

const USER_GUIDE = 'https://github.com/BananaOps/tracker/blob/main/docs/USER_GUIDE.md'

const navigation: { label: string; items: NavItem[] }[] = [
  {
    label: 'Operations',
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { name: 'Timeline', href: '/events/timeline', icon: AlignLeft },
      { name: 'Streamline', href: '/events/streamline', icon: ChartGantt },
      { name: 'Calendar', href: '/events/calendar', icon: CalendarDays },
      { name: 'Overlaps', href: '/events/overlaps', icon: Blend },
      { name: 'Insights', href: '/insights', icon: BarChart3 },
    ],
  },
  {
    label: 'Services',
    items: [
      { name: 'Catalog', href: '/catalog', icon: Orbit },
      { name: 'Architecture', href: '/catalog/dependencies', icon: Network },
    ],
  },
  {
    label: 'Infrastructure',
    items: [
      { name: 'Drifts', href: '/drifts', icon: GitBranch },
      { name: 'RPA usage', href: '/rpa', icon: Bot },
      { name: 'Locks', href: '/locks', icon: Lock },
    ],
  },
  {
    label: 'Resources',
    items: [
      { name: 'Links', href: '/links', icon: LinkIcon },
      { name: 'Docs', href: USER_GUIDE, icon: BookOpen, external: true },
      // The static demo has no backend to serve Swagger.
      ...(import.meta.env.VITE_STATIC_MODE === 'true' ? [] : [{ name: 'API', href: '/docs', icon: Braces, external: true }]),
    ],
  },
]

const pages = navigation.flatMap((section) => section.items)

const creations: { panel: CreatePanelType; label: string }[] = [
  { panel: 'event', label: 'Event' },
  { panel: 'drift', label: 'Drift' },
  { panel: 'rpa', label: 'RPA operation' },
  { panel: 'lock', label: 'Lock' },
  { panel: 'service', label: 'Service' },
]

function Clock() {
  const now = useNow(10_000)
  return (
    <span className="hidden items-center gap-1.5 whitespace-nowrap text-xs text-muted md:flex">
      <LiveDot />
      Live · <span className="font-mono">{now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
    </span>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(() => {
    const stored = localStorage.getItem('sidebarCollapsed')
    return stored ? stored === 'true' : window.innerWidth < 1024
  })
  const { open } = useCreatePanel()
  const { data: recent } = useRecentEvents()
  const { data: catalog } = useQuery(catalogListQuery)
  const events = recent?.events ?? []
  const slackUrl = getSlackEventsChannelUrl()

  const overlaps = findConflicts(events.filter((event) => { const span = eventWindow(event); return !!span && isToday(span.start) })).length
  const counts: Record<string, { value: number; hot?: boolean } | undefined> = {
    '/events/overlaps': overlaps ? { value: overlaps, hot: true } : undefined,
    '/catalog': catalog ? { value: catalog.totalCount ?? catalog.catalogs.length } : undefined,
  }

  const toggleSidebar = () => {
    localStorage.setItem('sidebarCollapsed', String(!collapsed))
    setCollapsed(!collapsed)
  }

  const page = pages.find((item) => item.href === pathname)
  const navItem = cn('flex h-[34px] shrink-0 items-center gap-2.5 rounded-xs px-2.5 text-[13.5px] transition-colors', collapsed && 'justify-center px-0')
  const SidebarIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <EventSheetProvider>
      <div className="flex h-screen flex-col bg-mission text-ink">
        <div className="shrink-0">
          <DemoBanner />
          <OpenSourceBanner />
          <StaticModeBanner />
        </div>

        <div className="flex min-h-0 flex-1">
          <nav aria-label="Main" className={cn('flex shrink-0 flex-col border-r border-rule bg-sidebar', collapsed ? 'w-rail-w' : 'w-sidebar-w')}>
            <Link to="/dashboard" aria-label="Tracker, dashboard" className={cn('flex h-[60px] shrink-0 items-center gap-2.5 px-4', collapsed && 'justify-center px-0')}>
              <Logo />
              {!collapsed && <span className="text-display tracking-[0.04em]">Tracker</span>}
            </Link>

            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2.5 py-2 no-scrollbar">
              {navigation.map((section) => (
                <div key={section.label} className="flex flex-col gap-0.5">
                  {!collapsed && <p className="px-2.5 pb-1 text-label text-muted">{section.label}</p>}
                  {section.items.map(({ name, href, icon: ItemIcon, external }) => {
                    if (external) {
                      return (
                        <a key={href} href={href} target="_blank" rel="noopener noreferrer" title={collapsed ? name : undefined} aria-label={`${name}, opens in a new tab`} className={cn(navItem, 'text-ink-2 hover:bg-raised hover:text-ink')}>
                          <ItemIcon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.8} />
                          {!collapsed && <>{name}<ExternalLink aria-hidden="true" className="ml-auto h-3 w-3 text-muted" /></>}
                        </a>
                      )
                    }
                    const active = pathname === href
                    const count = counts[href]
                    return (
                      <Link
                        key={href}
                        to={href}
                        title={collapsed ? name : undefined}
                        aria-label={collapsed ? name : undefined}
                        aria-current={active ? 'page' : undefined}
                        className={cn(navItem, active ? 'bg-action font-semibold text-on-action' : 'text-ink-2 hover:bg-raised hover:text-ink')}
                      >
                        <span className="relative flex">
                          <ItemIcon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.8} />
                          {collapsed && count?.hot && <Circle aria-hidden="true" className="absolute -right-1 -top-1 h-2 w-2 fill-critical text-critical" />}
                        </span>
                        {!collapsed && <span className="truncate">{name}</span>}
                        {!collapsed && count && (
                          <span title={count.hot ? 'Overlaps today' : undefined} className={cn('ml-auto px-1.5 text-[11px] font-semibold', count.hot ? 'bg-critical text-on-critical' : active ? '' : 'text-muted')}>{count.value}</span>
                        )}
                      </Link>
                    )
                  })}
                </div>
              ))}
            </div>

            <div className="flex shrink-0 flex-col gap-0.5 border-t border-rule px-2.5 py-2">
              {slackUrl && (
                <a href={slackUrl} target="_blank" rel="noopener noreferrer" title="Events channel" className={cn(navItem, 'text-ink-2 hover:bg-raised hover:text-ink')}>
                  <MessageSquare aria-hidden="true" className="h-[17px] w-[17px] shrink-0" strokeWidth={1.8} />
                  {!collapsed && 'Events channel'}
                </a>
              )}
              <button type="button" onClick={toggleSidebar} aria-label={collapsed ? 'Expand the navigation' : 'Collapse the navigation'} className={cn(navItem, 'cursor-pointer text-ink-2 hover:bg-raised hover:text-ink')}>
                <SidebarIcon aria-hidden="true" className="h-[17px] w-[17px] shrink-0" strokeWidth={1.8} />
                {!collapsed && 'Collapse'}
              </button>
            </div>
          </nav>

          <div className="flex min-w-0 flex-1 flex-col">
            <ImpactBanner events={events} />
            <header className="relative z-30 flex min-h-[60px] shrink-0 items-center gap-3.5 border-b border-rule px-4 lg:px-space-7">
              {page && <h1 className="truncate text-display-lg">{page.name}</h1>}
              <Clock />
              <div className="ml-auto flex items-center gap-2">
                <LinksSearch />
                <ThemeToggle />
                <Menu className="btn-primary" align="end" label={<><Plus aria-hidden="true" className="h-4 w-4" />New</>}>
                  {(close) => creations.map(({ panel, label }) => (
                    <MenuItem key={panel} onClick={() => { close(); open(panel) }}>{label}</MenuItem>
                  ))}
                </Menu>
              </div>
            </header>

            <main className="flex min-h-0 flex-1 flex-col overflow-auto">
              <Suspense fallback={<Loading label="Loading page" />}>
                <Outlet />
              </Suspense>
            </main>
            <Footer />
          </div>
        </div>

        <CreatePanelHost />
      </div>
    </EventSheetProvider>
  )
}
