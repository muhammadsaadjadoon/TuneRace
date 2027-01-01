import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

window.scrollTo = vi.fn()
HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
afterEach(cleanup)
