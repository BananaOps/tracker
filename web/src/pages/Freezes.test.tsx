import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/renderWithProviders'
import Freezes from './Freezes'
import { freezesApi } from '../lib/api'

vi.mock('../contexts/auth', async () => (await import('../test/formMocks')).authMock())
vi.mock('../lib/api', async () => (await import('../test/formMocks')).apiMock())

const DAY = 86_400_000

beforeEach(() => {
  vi.mocked(freezesApi.save).mockReset().mockResolvedValue(undefined)
})

describe('Freezes', () => {
  it('shows a repeated freeze in force with its current period', async () => {
    const now = Date.now()
    vi.mocked(freezesApi.list).mockResolvedValue([
      { id: 'w', title: 'Weekly window', strict: true, startsAt: new Date(now - 14 * DAY - 3_600_000).toISOString(), endsAt: new Date(now - 14 * DAY + 3_600_000).toISOString(), repeatWeeks: 1 },
    ])
    renderWithProviders(<Freezes />)
    const row = (await screen.findByText('Weekly window')).closest('tr')!
    expect(within(row).getByText('In force')).toBeInTheDocument()
    expect(within(row).getByText('Every week')).toBeInTheDocument()
  })

  it('creates a freeze that comes back every two weeks, in the zone of the browser', async () => {
    vi.mocked(freezesApi.list).mockResolvedValue([])
    const user = userEvent.setup()
    renderWithProviders(<Freezes />)
    await user.click(await screen.findByRole('button', { name: 'New freeze' }))
    await user.type(screen.getByLabelText('Title'), 'Weekend')
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2027-01-08T16:00' } })
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '2027-01-11T08:00' } })
    await user.selectOptions(screen.getByLabelText('Repeat'), '2')
    fireEvent.change(screen.getByLabelText(/^Last day/), { target: { value: '2027-06-30' } })
    await user.click(screen.getByRole('button', { name: 'Create freeze' }))

    await waitFor(() => expect(freezesApi.save).toHaveBeenCalled())
    const sent = vi.mocked(freezesApi.save).mock.calls[0][0]
    expect(sent).toMatchObject({ title: 'Weekend', repeatWeeks: 2, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
    expect(new Date(sent.repeatUntil!)).toEqual(new Date(2027, 5, 30, 23, 59, 59))
  })

  it('refuses a repeated freeze longer than its period', async () => {
    vi.mocked(freezesApi.list).mockResolvedValue([])
    const user = userEvent.setup()
    renderWithProviders(<Freezes />)
    await user.click(await screen.findByRole('button', { name: 'New freeze' }))
    await user.type(screen.getByLabelText('Title'), 'Too long')
    fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2027-01-01T00:00' } })
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '2027-01-09T00:00' } })
    await user.selectOptions(screen.getByLabelText('Repeat'), '1')
    await user.click(screen.getByRole('button', { name: 'Create freeze' }))
    expect(await screen.findByText('A repeated freeze must end before it comes back')).toBeInTheDocument()
    expect(freezesApi.save).not.toHaveBeenCalled()
  })
})
