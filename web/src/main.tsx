import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ThemeProvider } from './contexts/ThemeContext'
import { CreatePanelProvider } from './contexts/CreatePanelContext'
import App from './App'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/hanken-grotesk'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import './index.css'
import { config } from './config'

// Initialize Microsoft Clarity if a project ID is configured
if (config.clarityProjectId) {
  const clarityId = config.clarityProjectId
  type ClarityQueue = ((...args: unknown[]) => void) & { q?: unknown[][] }
  ;(function (c: Record<string, ClarityQueue | undefined>, l: Document, a: string, r: string, i: string) {
    const queue: ClarityQueue = c[a] || function (...args: unknown[]) { (queue.q = queue.q || []).push(args) }
    c[a] = queue
    const t = l.createElement(r) as HTMLScriptElement
    t.async = true
    t.src = 'https://www.clarity.ms/tag/' + i
    const y = l.getElementsByTagName(r)[0]
    y.parentNode!.insertBefore(t, y)
  })(window as unknown as Record<string, ClarityQueue | undefined>, document, 'clarity', 'script', clarityId)
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      // Data fetched less than 30s ago is reused when a page mounts instead of
      // refetched; mutations still invalidate it right away.
      staleTime: 30_000,
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <CreatePanelProvider>
          <App />
        </CreatePanelProvider>
      </QueryClientProvider>
    </ThemeProvider>
  </React.StrictMode>,
)
