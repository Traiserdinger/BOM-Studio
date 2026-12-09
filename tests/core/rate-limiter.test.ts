import { describe, expect, it } from 'vitest'
import { ShopRateLimiter } from '../../src/core/rate-limiter'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('ShopRateLimiter', () => {
  it('test_enforces_max_concurrency_per_shop', async () => {
    const limiter = new ShopRateLimiter({
      maxConcurrency: 2,
      timeoutMs: 2000,
      maxRetries: 0,
      retryDelayMs: 0
    })

    let activeThegioiic = 0
    let maxActiveThegioiic = 0
    let activeIcdayroi = 0
    let maxActiveIcdayroi = 0
    const completionOrder: number[] = []

    const thegioiicTasks = Array.from({ length: 6 }, (_, i) =>
      limiter.run('thegioiic', async () => {
        activeThegioiic += 1
        maxActiveThegioiic = Math.max(maxActiveThegioiic, activeThegioiic)
        await sleep(25)
        activeThegioiic -= 1
        completionOrder.push(i)
        return i
      })
    )

    const icdayroiTasks = Array.from({ length: 3 }, (_, i) =>
      limiter.run('icdayroi', async () => {
        activeIcdayroi += 1
        maxActiveIcdayroi = Math.max(maxActiveIcdayroi, activeIcdayroi)
        await sleep(25)
        activeIcdayroi -= 1
        return i
      })
    )

    const [tResults, iResults] = await Promise.all([
      Promise.all(thegioiicTasks),
      Promise.all(icdayroiTasks)
    ])

    expect(tResults).toEqual([0, 1, 2, 3, 4, 5])
    expect(iResults).toEqual([0, 1, 2])
    expect(maxActiveThegioiic).toBe(2)
    expect(maxActiveIcdayroi).toBe(2)
    expect(completionOrder.length).toBe(6)
  })

  it('test_retries_transient_error_and_respects_timeout', async () => {
    const retryLimiter = new ShopRateLimiter({
      maxConcurrency: 2,
      timeoutMs: 500,
      maxRetries: 1,
      retryDelayMs: 5
    })

    let attempts = 0
    const value = await retryLimiter.run('thegioiic', async () => {
      attempts += 1
      if (attempts === 1) {
        throw new Error('ECONNRESET transient')
      }
      return 'ok'
    })

    expect(attempts).toBe(2)
    expect(value).toBe('ok')

    const timeoutLimiter = new ShopRateLimiter({
      maxConcurrency: 2,
      timeoutMs: 30,
      maxRetries: 1,
      retryDelayMs: 5
    })

    let abortedCount = 0
    let timeoutAttempts = 0

    await expect(
      timeoutLimiter.run('icdayroi', (signal) => {
        timeoutAttempts += 1
        return new Promise<string>((resolve, reject) => {
          const onAbort = () => {
            abortedCount += 1
            reject(new Error('aborted'))
          }
          if (signal.aborted) {
            onAbort()
            return
          }
          signal.addEventListener('abort', onAbort, { once: true })
          setTimeout(() => resolve('too-late'), 200)
        })
      })
    ).rejects.toThrow(/time(d)?\s*out/i)

    expect(timeoutAttempts).toBe(2)
    expect(abortedCount).toBe(2)
  })
})
