import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import ServiceSheet from '../components/catalog/ServiceSheet'

/** /catalog/:serviceName, and /catalog/:serviceName/events for its events. */
export default function CatalogDetail() {
  const { serviceName = '' } = useParams<{ serviceName: string }>()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Link to="/catalog" className="flex shrink-0 items-center gap-2 bg-surface px-5 pt-3 text-xs text-ink-2 hover:text-ink"><ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />Catalog</Link>
      <ServiceSheet key={pathname} name={serviceName} initialTab={pathname.endsWith('/events') ? 'events' : 'overview'} onDeleted={() => navigate('/catalog')} />
    </div>
  )
}
