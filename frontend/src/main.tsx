import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import App from './App'
import { ApiError } from './lib/api'
import { useDark } from './lib/theme'
import './styles.css'

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: (n, e) => n < 2 && (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) },
  },
})

/** On phones the messages stay above the bar at the bottom. */
const Toasts = () => <Toaster richColors position="bottom-center" theme={useDark() ? 'dark' : 'light'} mobileOffset={{ bottom: 128 }} />

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toasts />
    </QueryClientProvider>
  </StrictMode>,
)
