import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '../test/renderWithProviders'
import { apiError } from '../test/formMocks'
import CreateLock from './CreateLock'
import { locksApi } from '../lib/api'

vi.mock('../contexts/auth', async () => (await import('../test/formMocks')).authMock())
vi.mock('../lib/api', async () => (await import('../test/formMocks')).apiMock())

const create = vi.mocked(locksApi.create)
beforeEach(() => { create.mockReset().mockResolvedValue({} as never) })

describe('CreateLock', () => {
  it('locks the service for the signed-in user and goes to the locks', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateLock />)
    await user.type(screen.getByLabelText(/^Service/), 'checkout-api')
    await user.click(screen.getByRole('radio', { name: 'Pre-production' }))
    await user.click(screen.getByRole('radio', { name: 'migration' }))
    await user.click(screen.getByRole('button', { name: 'Lock the service' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/locks'))
    expect(create).toHaveBeenCalledWith({ service: 'checkout-api', who: 'alice', environment: 'preproduction', resource: 'migration', event_id: undefined, ttl: '86400s' })
  })

  it('says why the lock was refused', async () => {
    const user = userEvent.setup()
    create.mockRejectedValueOnce(apiError(6, 'checkout-api is already locked in production'))
    renderWithProviders(<CreateLock />)
    await user.type(screen.getByLabelText(/^Service/), 'checkout-api')
    await user.type(screen.getByLabelText(/^Event ID/), ' ev-1 ')
    await user.click(screen.getByRole('radio', { name: 'Until unlocked' }))
    await user.click(screen.getByRole('button', { name: 'Lock the service' }))

    expect(await screen.findByText('checkout-api is already locked in production')).toBeInTheDocument()
    expect(create.mock.calls[0][0]).toMatchObject({ event_id: 'ev-1', ttl: undefined })
  })
})
