import { describe, expect, it } from 'vitest'
import { CatalogType, SLALevel, type Catalog } from '../types/api'
import { buildGraph, focusColumns, impactOf, mapColumns, rankByImpact, reach } from './architecture'

const service = (name: string, extra: Partial<Catalog> = {}) => ({ name, ...extra }) as Catalog

// web → api → db, worker → db; api → auth is declared on the auth side.
const graph = buildGraph([
  service('web', { dependenciesIn: ['api'], sla: { level: SLALevel.CRITICAL } }),
  service('api', { dependenciesIn: ['db'], dependenciesOut: ['web'] }),
  service('worker', { dependenciesIn: ['db'] }),
  service('auth', { dependenciesOut: ['api'] }),
  service('lonely'),
])

describe('buildGraph', () => {
  it('reads links declared on either side, and services missing from the catalog', () => {
    expect([...graph.needs.get('api')!].sort()).toEqual(['auth', 'db'])
    expect(graph.services.has('db')).toBe(true)
    expect(graph.services.get('db')).toBeUndefined()
  })
})

describe('deliverables', () => {
  it('are listed on their service, out of the graph', () => {
    const mixed = buildGraph([
      service('lib', { type: CatalogType.LIBRARY, dependenciesOut: ['app'] }),
      service('app', { type: CatalogType.PROJECT, dependenciesIn: ['lib', 'db'] }),
    ])
    expect([...mixed.services.keys()]).toEqual(['app', 'db'])
    expect([...mixed.needs.get('app')!]).toEqual(['db'])
    expect([...mixed.deliverables.get('app')!]).toEqual(['lib'])
  })
})

describe('impact', () => {
  it('follows a failure up to the services that depend on it', () => {
    const impact = impactOf(graph, 'db')
    expect(impact.affected).toEqual([
      { name: 'api', depth: 1, via: 'db' },
      { name: 'worker', depth: 1, via: 'db' },
      { name: 'web', depth: 2, via: 'api' },
    ])
    expect(impact).toMatchObject({ direct: 2, critical: 1, needs: [] })
  })

  it('has no impact on what a service needs', () => {
    expect(impactOf(graph, 'web').affected).toEqual([])
    expect(impactOf(graph, 'web').needs.map((s) => s.name)).toEqual(['api', 'auth', 'db'])
  })

  it('ranks connected services only', () => {
    expect(rankByImpact(graph).map((i) => i.name)).toEqual(['db', 'auth', 'api', 'web', 'worker'])
  })
})

describe('columns', () => {
  it('puts entry points left and foundations right', () => {
    const columns = mapColumns(graph).map((c) => [...c].sort())
    expect(columns).toEqual([['web', 'worker'], ['api'], ['auth', 'db']])
  })

  it('centres a service between what it takes down and what it needs', () => {
    expect(focusColumns(graph, impactOf(graph, 'api'))).toMatchObject({ center: 1, columns: [['web'], ['api'], ['auth', 'db']] })
  })

  it('survives cycles', () => {
    const loop = buildGraph([service('a', { dependenciesIn: ['b'] }), service('b', { dependenciesIn: ['a'] })])
    expect(reach(loop.needs, 'a').map((s) => s.name)).toEqual(['b'])
    expect(mapColumns(loop).flat().sort()).toEqual(['a', 'b'])
    expect(focusColumns(loop, impactOf(loop, 'a')).columns.flat().sort()).toEqual(['a', 'b'])
  })
})
