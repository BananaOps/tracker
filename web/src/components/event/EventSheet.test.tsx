import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../../test/renderWithProviders'
import { apiError } from '../../test/formMocks'
import EventSheet from './EventSheet'
import { eventsApi } from '../../lib/api'
import { Environment, EventType, Priority, Status, type Event } from '../../types/api'

vi.mock('../../contexts/auth', async () => (await import('../../test/formMocks')).authMock())
vi.mock('../../lib/api', async () => (await import('../../test/formMocks')).apiMock())

const event: Event = {
  title: 'checkout-api v2',
  attributes: { message: 'New flow', source: 'tracker', type: EventType.DEPLOYMENT, priority: Priority.P3, service: 'checkout-api', status: Status.PLANNED, environment: Environment.PRODUCTION, owner: 'alice', startDate: new Date().toISOString() },
  metadata: { id: 'ev-1', createdAt: new Date().toISOString() },
}

beforeEach(() => {
  vi.mocked(eventsApi.update).mockReset().mockImplementation(async (_id, sent) => ({ ...event, ...sent }) as never)
  vi.mocked(eventsApi.delete).mockReset().mockResolvedValue(undefined)
})

describe('EventSheet', () => {
  it('deletes the event once confirmed', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(<EventSheet event={event} mode="drawer" onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Delete the event' }))
    expect(eventsApi.delete).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(eventsApi.delete).toHaveBeenCalledWith('ev-1')
  })

  it('goes back to the timeline from the full page, and says why a deletion failed', async () => {
    const user = userEvent.setup()
    vi.mocked(eventsApi.delete).mockRejectedValueOnce(apiError(7, 'not allowed'))
    renderWithProviders(<EventSheet event={event} mode="page" />, { route: '/events/ev-1' })
    await user.click(screen.getByRole('button', { name: 'Delete the event' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('not allowed')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete the event' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/events/timeline'))
  })

  it('edits what the event is about', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EventSheet event={event} mode="drawer" onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.selectOptions(screen.getByLabelText('Type'), EventType.OPERATION)
    await user.selectOptions(screen.getByLabelText('Environment'), Environment.UAT)
    await user.clear(screen.getByLabelText('Service'))
    await user.type(screen.getByLabelText('Service'), 'payments')
    await user.clear(screen.getByLabelText('Owner'))
    await user.type(screen.getByLabelText('Owner'), 'bob')
    await user.type(screen.getByLabelText('Informed'), 'team-sre{Enter}')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(eventsApi.update).toHaveBeenCalled())
    const [id, sent] = vi.mocked(eventsApi.update).mock.calls[0]
    expect(id).toBe('ev-1')
    expect(sent.attributes).toMatchObject({ type: 2, environment: 4, service: 'payments', owner: 'bob', stakeHolders: ['team-sre'] })
  })

  it('cannot save an event without a service', async () => {
    const user = userEvent.setup()
    renderWithProviders(<EventSheet event={event} mode="drawer" onClose={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.clear(screen.getByLabelText('Service'))
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })
})
