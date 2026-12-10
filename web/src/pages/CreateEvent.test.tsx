import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/renderWithProviders'
import { apiError } from '../test/formMocks'
import CreateEvent from './CreateEvent'
import CreateDrift from './CreateDrift'
import CreateRpaOperation from './CreateRpaOperation'
import { eventsApi, freezesApi } from '../lib/api'

vi.mock('../contexts/auth', async () => (await import('../test/formMocks')).authMock())
vi.mock('../lib/api', async () => (await import('../test/formMocks')).apiMock())

const create = vi.mocked(eventsApi.create)

async function fill() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText(/^Title/), 'checkout-api v2')
  await user.type(screen.getByLabelText(/^Service/), 'checkout-api')
  await user.type(screen.getByLabelText(/^Description/), 'New payment flow')
  return user
}

beforeEach(() => {
  create.mockReset().mockResolvedValue({} as never)
  vi.mocked(freezesApi.list).mockResolvedValue([])
})

describe('CreateEvent', () => {
  it('sends the event with its enums as numbers and goes to the timeline', async () => {
    renderWithProviders(<CreateEvent />)
    const user = await fill()
    await user.click(screen.getByRole('radio', { name: /Incident/ }))
    await user.click(screen.getByRole('radio', { name: /P1/ }))
    await user.click(screen.getByLabelText('Users are affected'))
    await user.type(screen.getByLabelText('Informed'), 'team-sre{Enter}')
    await user.click(screen.getByRole('button', { name: 'Create event' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/events/timeline'))
    expect(create).toHaveBeenCalledTimes(1)
    const sent = create.mock.calls[0][0] as { title: string; attributes: Record<string, unknown> }
    expect(sent.title).toBe('checkout-api v2')
    expect(sent.attributes).toMatchObject({ service: 'checkout-api', message: 'New payment flow', owner: 'alice', priority: 1, impact: true, source: 'tracker', stakeHolders: ['team-sre'] })
    expect(typeof sent.attributes.type).toBe('number')
  })

  it('shows the services that depend on the one chosen', async () => {
    renderWithProviders(<CreateEvent />)
    await fill()
    expect(await screen.findByText('Services that depend on it: web-shop')).toBeInTheDocument()
  })

  it('repeats the event every week and does not create twice what was saved', async () => {
    renderWithProviders(<CreateEvent />)
    const user = await fill()
    await user.click(screen.getByLabelText('Repeat'))
    const until = new Date(Date.now() + 15 * 86_400_000)
    const day = `${until.getFullYear()}-${String(until.getMonth() + 1).padStart(2, '0')}-${String(until.getDate()).padStart(2, '0')}`
    fireEvent.change(screen.getByLabelText(/^Last day/), { target: { value: day } })
    create.mockResolvedValueOnce({} as never).mockRejectedValueOnce(apiError(13, 'database down'))
    await user.click(screen.getByRole('button', { name: 'Create event' }))

    expect(await screen.findByText(/1 of 3 events created\. database down/)).toBeInTheDocument()
    expect(create).toHaveBeenCalledTimes(2)
    expect((create.mock.calls[0][0] as { title: string }).title).toMatch(/^checkout-api v2 \(\d\d\/\d\d\/\d{4}\)$/)

    create.mockResolvedValue({} as never)
    await user.click(screen.getByRole('button', { name: 'Create event' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/events/timeline'))
    const titles = create.mock.calls.map(([r]) => (r as { title: string }).title)
    // The first one is not sent again.
    expect(titles).toHaveLength(4)
    expect(titles[2]).toBe(titles[1])
    expect(new Set(titles).size).toBe(3)
  })

  it('asks for a justification when a strict freeze refuses the event', async () => {
    renderWithProviders(<CreateEvent />)
    const user = await fill()
    create.mockRejectedValueOnce(apiError(9, 'checkout-api is frozen until Monday'))
    await user.click(screen.getByRole('button', { name: 'Create event' }))

    const dialog = await screen.findByRole('dialog', { name: 'Freeze in force' })
    expect(dialog).toHaveTextContent('checkout-api is frozen until Monday')
    await user.type(screen.getByLabelText('Justification'), 'Security fix')
    await user.click(screen.getByRole('button', { name: 'Start anyway' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/events/timeline'))
    // Once: the dialog does not submit the form around it.
    expect(create).toHaveBeenCalledTimes(2)
    expect(create.mock.calls[1][0]).toMatchObject({ freeze_justification: 'Security fix', title: 'checkout-api v2' })
  })

  it('warns of a freeze over the event before it is sent', async () => {
    vi.mocked(freezesApi.list).mockResolvedValue([{ id: 'f1', title: 'Black Friday', strict: true, startsAt: new Date(Date.now() - 3_600_000).toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), services: [], environments: [] }] as never)
    renderWithProviders(<CreateEvent />)
    expect(await screen.findByRole('status')).toHaveTextContent(/Strict freeze during this event: Black Friday/)
  })

  it('in a drawer, hands over to its host', async () => {
    const onSuccess = vi.fn()
    const onClose = vi.fn()
    renderWithProviders(<CreateEvent asPanel onSuccess={onSuccess} onClose={onClose} />)
    const user = await fill()
    await user.click(screen.getByRole('button', { name: 'Create event' }))
    await waitFor(() => expect(onSuccess).toHaveBeenCalled())
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })

  it('says why the event was refused', async () => {
    renderWithProviders(<CreateEvent />)
    const user = await fill()
    create.mockRejectedValueOnce(apiError(3, 'title is too long'))
    await user.click(screen.getByRole('button', { name: 'Create event' }))
    expect(await screen.findByText('title is too long')).toBeInTheDocument()
  })
})

describe('CreateDrift and CreateRpaOperation', () => {
  it('records a drift, open, P2, without an end', async () => {
    renderWithProviders(<CreateDrift />)
    const user = await fill()
    expect(screen.queryByRole('radiogroup', { name: 'Type' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Create drift' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/drifts'))
    const sent = create.mock.calls[0][0] as { attributes: Record<string, unknown> }
    expect(sent.attributes).toMatchObject({ type: 3, priority: 2, status: 9 })
    expect(sent.attributes.endDate).toBeUndefined()
  })

  it('records a robot run that lasts an hour', async () => {
    renderWithProviders(<CreateRpaOperation />)
    const user = await fill()
    await user.click(screen.getByRole('button', { name: 'Create operation' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/rpa'))
    const { startDate, endDate } = (create.mock.calls[0][0] as { attributes: { startDate: string; endDate: string } }).attributes
    expect(Date.parse(endDate) - Date.parse(startDate)).toBe(3_600_000)
  })
})
