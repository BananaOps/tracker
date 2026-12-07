import { CatalogType, SLALevel, type Catalog } from '../types/api'

// Built into a service rather than running next to it: they cannot go down.
const DELIVERABLES: string[] = [CatalogType.LIBRARY, CatalogType.PACKAGE, CatalogType.MODULE, CatalogType.CHART, CatalogType.CONTAINER]

export const isDeliverable = (catalog?: Catalog) => DELIVERABLES.includes(String(catalog?.type).toLowerCase())

/**
 * The dependency graph of the running services. Deliverables are kept apart. A link may be declared on either side:
 * dependenciesIn lists what a service needs, dependenciesOut what needs it.
 */
export interface ServiceGraph {
  /** Every service; undefined when it is only named by another one. */
  services: Map<string, Catalog | undefined>
  needs: Map<string, Set<string>>
  usedBy: Map<string, Set<string>>
  /** The libraries, charts, images… each service declares as dependencies. */
  deliverables: Map<string, Set<string>>
}

export function buildGraph(catalogs: Catalog[]): ServiceGraph {
  const entries = new Map(catalogs.map((catalog) => [catalog.name, catalog]))
  const services = new Map<string, Catalog | undefined>(catalogs.filter((catalog) => !isDeliverable(catalog)).map((catalog) => [catalog.name, catalog]))
  const needs = new Map<string, Set<string>>()
  const usedBy = new Map<string, Set<string>>()
  const deliverables = new Map<string, Set<string>>()
  const add = (map: Map<string, Set<string>>, key: string, value: string) => map.set(key, (map.get(key) ?? new Set()).add(value))
  const link = (consumer: string, provider: string) => {
    if (!consumer || !provider || consumer === provider || isDeliverable(entries.get(consumer))) return
    if (isDeliverable(entries.get(provider))) {
      add(deliverables, consumer, provider)
      return
    }
    for (const name of [consumer, provider]) if (!services.has(name)) services.set(name, undefined)
    add(needs, consumer, provider)
    add(usedBy, provider, consumer)
  }
  for (const catalog of catalogs) {
    catalog.dependenciesIn?.forEach((provider) => link(catalog.name, provider))
    catalog.dependenciesOut?.forEach((consumer) => link(consumer, catalog.name))
  }
  return { services, needs, usedBy, deliverables }
}

export interface Reached {
  name: string
  /** 1 for a direct link. */
  depth: number
  /** The previous service on the shortest path. */
  via: string
}

/** Everything reachable from a service, closest first. The service itself is left out, even in a cycle. */
export function reach(links: Map<string, Set<string>>, from: string): Reached[] {
  const seen = new Set([from])
  const found: Reached[] = []
  let frontier = [from]
  for (let depth = 1; frontier.length > 0; depth += 1) {
    const next: string[] = []
    for (const via of frontier) {
      for (const name of [...(links.get(via) ?? [])].sort()) {
        if (seen.has(name)) continue
        seen.add(name)
        found.push({ name, depth, via })
        next.push(name)
      }
    }
    frontier = next
  }
  return found
}

export interface Impact {
  name: string
  catalog?: Catalog
  /** Services that fail with it, directly or in cascade. */
  affected: Reached[]
  direct: number
  critical: number
  needs: Reached[]
}

export function impactOf(graph: ServiceGraph, name: string): Impact {
  const affected = reach(graph.usedBy, name)
  return {
    name,
    catalog: graph.services.get(name),
    affected,
    direct: affected.filter((service) => service.depth === 1).length,
    critical: affected.filter((service) => graph.services.get(service.name)?.sla?.level === SLALevel.CRITICAL).length,
    needs: reach(graph.needs, name),
  }
}

/** Connected services, the widest blast radius first. */
export function rankByImpact(graph: ServiceGraph): Impact[] {
  return [...graph.services.keys()]
    .filter((name) => graph.needs.has(name) || graph.usedBy.has(name))
    .map((name) => impactOf(graph, name))
    .sort((a, b) => b.affected.length - a.affected.length || b.critical - a.critical || a.name.localeCompare(b.name))
}

/** Reorders each column next to its neighbours, to limit crossing links. */
function untangle(graph: ServiceGraph, columns: string[][]): string[][] {
  const result = columns.map((column) => [...column].sort())
  const sweep = (indexes: number[], side: -1 | 1) => {
    for (const i of indexes) {
      const reference = result[i + side]
      if (!reference) continue
      const rank = new Map(reference.map((name, j) => [name, j / reference.length]))
      const weight = new Map(
        result[i].map((name, j) => {
          const near = [...(graph.needs.get(name) ?? []), ...(graph.usedBy.get(name) ?? [])].flatMap((other) => rank.get(other) ?? [])
          return [name, near.length ? near.reduce((a, b) => a + b, 0) / near.length : j / result[i].length]
        }),
      )
      result[i].sort((a, b) => weight.get(a)! - weight.get(b)!)
    }
  }
  const indexes = result.map((_, i) => i)
  for (let pass = 0; pass < 3; pass += 1) {
    sweep(indexes, -1)
    sweep([...indexes].reverse(), 1)
  }
  return result
}

/** The whole map in columns: entry points on the left, foundations on the right. Links that close a cycle are ignored. */
export function mapColumns(graph: ServiceGraph): string[][] {
  const state = new Map<string, 'open' | 'done'>()
  const order: string[] = []
  const forward = new Map<string, string[]>()
  const visit = (name: string) => {
    state.set(name, 'open')
    const kept: string[] = []
    for (const next of [...(graph.needs.get(name) ?? [])].sort()) {
      if (state.get(next) === 'open') continue
      kept.push(next)
      if (!state.has(next)) visit(next)
    }
    forward.set(name, kept)
    state.set(name, 'done')
    order.unshift(name)
  }
  const connected = [...graph.services.keys()].filter((name) => graph.needs.has(name) || graph.usedBy.has(name)).sort()
  const entryPoints = connected.filter((name) => !graph.usedBy.has(name))
  for (const name of [...entryPoints, ...connected]) if (!state.has(name)) visit(name)

  const level = new Map<string, number>()
  for (const name of order) {
    const current = level.get(name) ?? 0
    level.set(name, current)
    for (const next of forward.get(name)!) level.set(next, Math.max(level.get(next) ?? 0, current + 1))
  }
  const columns: string[][] = []
  for (const [name, index] of level) (columns[index] ??= []).push(name)
  return untangle(graph, columns)
}

/**
 * A service in the middle: on its left what it takes down, the farthest first;
 * on its right what it needs. A service on both sides (a cycle) stays left.
 */
export function focusColumns(graph: ServiceGraph, impact: Impact): { columns: string[][]; center: number } {
  const taken = new Set(impact.affected.map((service) => service.name))
  const byDepth = (list: Reached[]) => {
    const groups: string[][] = []
    for (const { name, depth } of list) (groups[depth - 1] ??= []).push(name)
    return [...groups].map((group) => group ?? []).filter((group) => group.length > 0)
  }
  const left = byDepth(impact.affected).reverse()
  const right = byDepth(impact.needs.filter((service) => !taken.has(service.name)))
  return { columns: untangle(graph, [...left, [impact.name], ...right]), center: left.length }
}
