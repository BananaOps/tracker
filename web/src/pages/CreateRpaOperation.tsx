import { Bot } from 'lucide-react'
import EventForm from '../components/event/EventForm'
import type { FormPlace } from '../components/form/Form'
import { EventType, Priority, Status } from '../types/api'

const STATUSES = [Status.START, Status.SUCCESS, Status.DONE, Status.WARNING, Status.FAILURE, Status.ERROR]

export default function CreateRpaOperation(place: FormPlace) {
  return <EventForm {...place} icon={<Bot className="h-5 w-5" />} title="New RPA operation" subtitle="A run of a robot or an automation script" submitLabel="Create operation" home="/rpa" defaults={{ type: EventType.RPA_USAGE, priority: Priority.P3, status: Status.START }} statuses={STATUSES} placeholder="Invoice processing" />
}
