import { FileText } from 'lucide-react'
import EventForm from '../components/event/EventForm'
import type { FormPlace } from '../components/form/Form'
import { EventType, Priority, Status } from '../types/api'

const STATUSES = [Status.PLANNED, Status.WAITING_APPROVAL, Status.OPEN, Status.START, Status.IN_PROGRESS, Status.SUCCESS, Status.DONE, Status.WARNING, Status.FAILURE, Status.CLOSE]

export default function CreateEvent(place: FormPlace) {
  return <EventForm {...place} full icon={<FileText className="h-5 w-5" />} title="New event" subtitle="A deployment, an operation or an incident" submitLabel="Create event" home="/events/timeline" defaults={{ type: EventType.DEPLOYMENT, priority: Priority.P3, status: Status.PLANNED }} statuses={STATUSES} placeholder="checkout-api v2.4.0" />
}
