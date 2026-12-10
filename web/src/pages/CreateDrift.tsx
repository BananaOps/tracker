import { GitBranch } from 'lucide-react'
import EventForm from '../components/event/EventForm'
import type { FormPlace } from '../components/form/Form'
import { EventType, Priority, Status } from '../types/api'

const STATUSES = [Status.OPEN, Status.IN_PROGRESS, Status.DONE, Status.CLOSE]

export default function CreateDrift(place: FormPlace) {
  return <EventForm {...place} icon={<GitBranch className="h-5 w-5" />} title="New drift" subtitle="A resource that no longer matches its code" submitLabel="Create drift" home="/drifts" defaults={{ type: EventType.DRIFT, priority: Priority.P2, status: Status.OPEN }} statuses={STATUSES} placeholder="Load balancer changed by hand" />
}
