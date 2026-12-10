import { AxiosError, type AxiosResponse } from 'axios'
import { vi } from 'vitest'

/** The signed-in user of the form tests, allowed everything. */
export const authMock = () => ({
  useMyName: () => 'alice',
  useCan: () => true,
  useAuth: () => ({ principal: { kind: 'user', username: 'alice' }, hasPermission: () => true, inScope: () => true }),
})

export const apiMock = () => ({
  eventsApi: { create: vi.fn() },
  locksApi: { create: vi.fn() },
  freezesApi: { list: vi.fn(async () => []) },
  catalogApi: {
    list: vi.fn(async () => ({ catalogs: [{ name: 'checkout-api', type: 'project', dependenciesOut: ['web-shop'] }, { name: 'ui-kit', type: 'package', latestVersion: '2.0.0', referenceVersion: '1.9.0' }], totalCount: 2 })),
    get: vi.fn(),
    createOrUpdate: vi.fn(),
  },
})

/** An error as grpc-gateway answers it. */
export function apiError(code: number, message: string) {
  return new AxiosError(message, 'ERR', undefined, undefined, { status: 400, data: { code, message } } as AxiosResponse)
}
