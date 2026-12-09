import type { ShopId } from '../shared/types'

export interface ShopRateLimiterOptions {
  maxConcurrency?: number
  timeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
}

interface ShopQueueState {
  active: number
  waiters: Array<() => void>
}

export class ShopRateLimiter {
  private readonly maxConcurrency: number
  private readonly timeoutMs: number
  private readonly maxRetries: number
  private readonly retryDelayMs: number
  private readonly queues = new Map<ShopId, ShopQueueState>()

  constructor(opts: ShopRateLimiterOptions = {}) {
    const rawConcurrency = opts.maxConcurrency ?? 2
    this.maxConcurrency =
      Number.isFinite(rawConcurrency) && rawConcurrency >= 1
        ? Math.floor(rawConcurrency)
        : 2

    this.timeoutMs = opts.timeoutMs ?? 10_000
    const rawRetries = opts.maxRetries ?? 1
    this.maxRetries =
      Number.isFinite(rawRetries) && rawRetries >= 0 ? Math.floor(rawRetries) : 1

    const rawRetryDelay = opts.retryDelayMs ?? 250
    this.retryDelayMs =
      Number.isFinite(rawRetryDelay) && rawRetryDelay >= 0 ? rawRetryDelay : 250
  }

  private getQueue(shop: ShopId): ShopQueueState {
    let state = this.queues.get(shop)
    if (!state) {
      state = { active: 0, waiters: [] }
      this.queues.set(shop, state)
    }
    return state
  }

  private acquire(shop: ShopId): Promise<void> {
    const state = this.getQueue(shop)
    if (state.active < this.maxConcurrency) {
      state.active += 1
      return Promise.resolve()
    }
    return new Promise<void>((resolve) => {
      state.waiters.push(resolve)
    })
  }

  private release(shop: ShopId): void {
    const state = this.getQueue(shop)
    const next = state.waiters.shift()
    if (next) {
      next()
    } else {
      state.active = Math.max(0, state.active - 1)
    }
  }

  private async runAttempt<T>(
    shop: ShopId,
    fn: (signal: AbortSignal) => Promise<T>
  ): Promise<T> {
    const controller = new AbortController()
    if (!Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0) {
      return await fn(controller.signal)
    }

    let timer: ReturnType<typeof setTimeout> | undefined
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const timeoutErr = new Error(
          `Shop ${shop} request timed out after ${this.timeoutMs}ms`
        )
        controller.abort(timeoutErr)
        reject(timeoutErr)
      }, this.timeoutMs)
    })

    const fnPromise = Promise.resolve().then(() => fn(controller.signal))
    fnPromise.catch(() => undefined)

    try {
      return await Promise.race([fnPromise, timeoutPromise])
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer)
      }
    }
  }

  async run<T>(shop: ShopId, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    await this.acquire(shop)
    try {
      let lastError: unknown
      const totalAttempts = 1 + this.maxRetries
      for (let attempt = 0; attempt < totalAttempts; attempt++) {
        try {
          return await this.runAttempt(shop, fn)
        } catch (error) {
          lastError = error
          if (attempt < totalAttempts - 1 && this.retryDelayMs > 0) {
            await new Promise<void>((resolve) => setTimeout(resolve, this.retryDelayMs))
          }
        }
      }
      throw lastError
    } finally {
      this.release(shop)
    }
  }
}
