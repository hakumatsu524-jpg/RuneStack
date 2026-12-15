import type {
  AssetTransfer,
  BitcoinAsset,
  CreateTransferRequest,
  ListAssetsOptions,
  PaginatedAssets,
  TransferQuote,
  TransferQuoteRequest,
} from './types.js'

export interface BitcoinSolanaClientOptions {
  baseUrl: string
  /** Gateway API token. Keep this server-side; never embed it in browser bundles. */
  apiKey?: string
  fetch?: typeof fetch
  timeoutMs?: number
}

export class PlatformApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'PlatformApiError'
    this.status = status
    this.code = code
  }
}

export class BitcoinSolanaClient {
  private readonly baseUrl: URL
  private readonly fetcher: typeof fetch
  private readonly timeoutMs: number

  constructor(private readonly options: BitcoinSolanaClientOptions) {
    let url: URL
    try {
      url = new URL(options.baseUrl)
    } catch {
      throw new TypeError('baseUrl must be a valid absolute URL')
    }
    const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1'
    if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
      throw new TypeError('baseUrl must use HTTPS except for localhost development')
    }
    if (url.username || url.password) throw new TypeError('baseUrl must not contain credentials')
    url.pathname = `${url.pathname.replace(/\/$/, '')}/`
    this.baseUrl = url
    this.fetcher = options.fetch ?? fetch
    this.timeoutMs = options.timeoutMs ?? 15_000
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 120_000) {
      throw new RangeError('timeoutMs must be an integer from 1 to 120000')
    }
  }

  async listAssets(options: ListAssetsOptions = {}): Promise<PaginatedAssets> {
    const query = new URLSearchParams()
    if (options.protocol) query.set('protocol', options.protocol)
    if (options.bitcoinNetwork) query.set('bitcoinNetwork', options.bitcoinNetwork)
    if (options.limit !== undefined) {
      if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100) {
        throw new RangeError('limit must be an integer from 1 to 100')
      }
      query.set('limit', String(options.limit))
    }
    if (options.cursor) query.set('cursor', options.cursor)
    return this.request(`/v1/assets${query.size ? `?${query}` : ''}`)
  }

  async getAsset(assetId: string): Promise<BitcoinAsset> {
    return this.request(`/v1/assets/${encodeURIComponent(requiredText(assetId, 'assetId'))}`)
  }

  async quoteTransfer(input: TransferQuoteRequest): Promise<TransferQuote> {
    validateQuoteRequest(input)
    return this.request('/v1/transfers/quotes', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  }

  async createTransfer(input: CreateTransferRequest): Promise<AssetTransfer> {
    const quoteId = requiredText(input?.quoteId, 'quoteId')
    const idempotencyKey = requiredText(input?.idempotencyKey, 'idempotencyKey')
    if (idempotencyKey.length > 128) throw new RangeError('idempotencyKey must be 128 characters or fewer')
    return this.request('/v1/transfers', {
      method: 'POST',
      body: JSON.stringify({ quoteId }),
      headers: { 'Idempotency-Key': idempotencyKey },
    })
  }

  async getTransfer(transferId: string): Promise<AssetTransfer> {
    return this.request(`/v1/transfers/${encodeURIComponent(requiredText(transferId, 'transferId'))}`)
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const url = new URL(path.replace(/^\//, ''), this.baseUrl)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const response = await this.fetcher(url, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...(this.options.apiKey ? { Authorization: `Bearer ${this.options.apiKey}` } : {}),
          ...init.headers,
        },
      })
      const payload: unknown = await response.json().catch(() => undefined)
      if (!response.ok) {
        const error = isRecord(payload) ? payload.error : undefined
        throw new PlatformApiError(
          isRecord(error) && typeof error.message === 'string' ? error.message : `Platform request failed (${response.status})`,
          response.status,
          isRecord(error) && typeof error.code === 'string' ? error.code : undefined,
        )
      }
      return payload as T
    } catch (error) {
      if (error instanceof PlatformApiError) throw error
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error(`Platform request timed out after ${this.timeoutMs}ms`, { cause: error })
      }
      throw error
    } finally {
      clearTimeout(timeout)
    }
  }
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${field} must be a non-empty string`)
  }
  return value.trim()
}

function validateQuoteRequest(input: TransferQuoteRequest): void {
  if (!input || typeof input !== 'object') throw new TypeError('transfer request is required')
  requiredText(input.assetId, 'assetId')
  if (!/^[0-9]+$/.test(input.amount) || BigInt(input.amount) <= 0n) {
    throw new TypeError('amount must be a positive integer string in the asset smallest unit')
  }
  requiredText(input.source?.address, 'source.address')
  requiredText(input.destination?.address, 'destination.address')
  if (input.source?.chain !== 'bitcoin' || input.destination?.chain !== 'solana') {
    throw new TypeError('Only Bitcoin-to-Solana transfer quotes are supported')
  }
  if (!['mainnet', 'testnet', 'signet'].includes(input.source.network)) {
    throw new TypeError('source.network is invalid')
  }
  if (!['mainnet', 'devnet', 'testnet'].includes(input.destination.network)) {
    throw new TypeError('destination.network is invalid')
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
