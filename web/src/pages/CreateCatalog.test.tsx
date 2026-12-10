import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { renderWithProviders } from '../test/renderWithProviders'
import { apiError } from '../test/formMocks'
import CreateCatalog from './CreateCatalog'
import { catalogApi } from '../lib/api'
import type { Catalog } from '../types/api'

vi.mock('../contexts/auth', async () => (await import('../test/formMocks')).authMock())
vi.mock('../lib/api', async () => (await import('../test/formMocks')).apiMock())

const save = vi.mocked(catalogApi.createOrUpdate)
const sent = () => save.mock.calls[0][0] as Catalog

beforeEach(() => {
  save.mockReset().mockResolvedValue({} as never)
  vi.mocked(catalogApi.get).mockReset()
})

async function fillNew() {
  const user = userEvent.setup()
  renderWithProviders(<CreateCatalog />, { route: '/catalog/create' })
  await user.type(screen.getByLabelText(/^Name/), 'payment-api')
  await user.type(screen.getByLabelText(/^Owner/), 'team-pay')
  await user.type(screen.getByLabelText(/^Version/), '1.0.0')
  return user
}

describe('CreateCatalog', () => {
  it('creates a service with its lists and opens it', async () => {
    const user = await fillNew()
    await user.click(screen.getByLabelText('This service has an SLA'))
    await user.click(screen.getByRole('button', { name: 'Add channel' }))
    const channel = screen.getByRole('group', { name: 'Channels 1' })
    await user.type(within(channel).getByLabelText(/^Name/), '#pay')
    await user.type(within(channel).getByLabelText(/^URL/), 'https://slack.example.com/pay')
    await user.click(screen.getByRole('button', { name: 'Add deliverable' }))
    await user.type(within(screen.getByRole('group', { name: 'Deliverables used 1' })).getByLabelText(/^Deliverable/), 'ui-kit')
    await user.click(screen.getByRole('button', { name: 'Add source' }))
    const source = screen.getByRole('group', { name: 'Vulnerabilities 1' })
    await user.type(within(source).getByLabelText(/^Source/), 'Trivy')
    await user.clear(within(source).getByLabelText('High'))
    await user.type(within(source).getByLabelText('High'), '3')
    await user.click(screen.getByRole('button', { name: 'Create service' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/catalog/payment-api'))
    expect(sent()).toMatchObject({
      name: 'payment-api', owner: 'team-pay', version: '1.0.0', type: 'project',
      sla: { level: 'medium', uptimePercentage: 99.5, responseTimeMs: 500 },
      communicationChannels: [{ type: 'slack', name: '#pay', url: 'https://slack.example.com/pay' }],
      // A known deliverable brings its type and its reference version.
      usedDeliverables: [{ name: 'ui-kit', type: 'package', versionUsed: '1.9.0' }],
      vulnerabilitySummary: { highCount: 3, totalCount: 3, sources: [{ name: 'Trivy', highCount: 3, totalCount: 3 }] },
    })
  })

  it('refuses the name of a service already in the catalog', async () => {
    const user = userEvent.setup()
    renderWithProviders(<CreateCatalog />, { route: '/catalog/create' })
    await user.type(screen.getByLabelText(/^Name/), 'checkout-api')
    expect(await screen.findByText('checkout-api is already in the catalog')).toBeInTheDocument()
  })

  it('says why the service was not saved', async () => {
    save.mockRejectedValueOnce(apiError(7, 'not allowed on this service'))
    const user = await fillNew()
    await user.click(screen.getByRole('button', { name: 'Create service' }))
    expect(await screen.findByText('not allowed on this service')).toBeInTheDocument()
  })

  it('edits a service and keeps what the form does not show', async () => {
    const entry = { name: 'checkout-api', type: 'project', languages: 'golang', owner: 'team-a', version: '2.0.0', infrastructureResources: [{ id: 'r1', name: 'db', type: 'database_rds' }], availableVersions: ['2.0.0'] } as Catalog
    vi.mocked(catalogApi.get).mockResolvedValue(entry)
    const user = userEvent.setup()
    renderWithProviders(<Routes><Route path="/catalog/edit/:name" element={<CreateCatalog />} /></Routes>, { route: '/catalog/edit/checkout-api' })

    const name = await screen.findByLabelText(/^Name/)
    expect(name).toBeDisabled()
    await user.clear(screen.getByLabelText(/^Owner/))
    await user.type(screen.getByLabelText(/^Owner/), 'team-b')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/catalog/checkout-api'))
    expect(sent()).toEqual({ ...entry, owner: 'team-b' })
  })
})
