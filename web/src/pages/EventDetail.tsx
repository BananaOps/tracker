import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { eventsApi } from '../lib/api'
import EventSheet from '../components/event/EventSheet'
import { EmptyState, Loading, PageBody } from '../components/ui/panel'

export default function EventDetail() {
  const { eventId } = useParams<{ eventId: string }>()
  const navigate = useNavigate()

  const { data: event, isLoading } = useQuery({
    queryKey: ['event', eventId],
    queryFn: () => eventsApi.get(eventId!),
    enabled: !!eventId,
  })

  if (isLoading) return <Loading label="Loading event" />

  return (
    <PageBody className="w-full max-w-4xl">
      <button type="button" onClick={() => navigate(-1)} className="btn-ghost self-start">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        Back
      </button>
      <div className="border border-rule-strong bg-surface">
        {event ? (
          <EventSheet key={event.metadata?.id} event={event} mode="page" />
        ) : (
          <EmptyState title="Event not found">It does not exist, or it was deleted.</EmptyState>
        )}
      </div>
    </PageBody>
  )
}
