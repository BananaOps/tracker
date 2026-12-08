import { Link } from 'react-router-dom'
import { EmptyState } from '../ui/panel'

export default function AccessDenied() {
  return (
    <div className="flex flex-1 items-center justify-center">
      <EmptyState title="Access denied">
        <h1 className="sr-only">Access denied</h1>
        <p className="max-w-md">Your account does not have the permission this page needs. Ask an administrator to add you to a team that grants it.</p>
        <Link to="/dashboard" className="btn-secondary mt-3 inline-flex">Back to the dashboard</Link>
      </EmptyState>
    </div>
  )
}
