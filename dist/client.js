export class PlatformApiError extends Error {
    status;
    code;
    constructor(message, status, code) {
        super(message);
        this.name = 'PlatformApiError';
        this.status = status;
        this.code = code;
    }
}
export class BitcoinSolanaClient {
    options;
    baseUrl;
    fetcher;
    timeoutMs;
    constructor(options) {
        this.options = options;
        let url;
        try {
            url = new URL(options.baseUrl);
        }
        catch {
            throw new TypeError('baseUrl must be a valid absolute URL');
        }
        const isLocal = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1';
        if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
            throw new TypeError('baseUrl must use HTTPS except for localhost development');
        }
        if (url.username || url.password)
            throw new TypeError('baseUrl must not contain credentials');
        url.pathname = `${url.pathname.replace(/\/$/, '')}/`;
        this.baseUrl = url;
        this.fetcher = options.fetch ?? fetch;
        this.timeoutMs = options.timeoutMs ?? 15_000;
        if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1 || this.timeoutMs > 120_000) {
            throw new RangeError('timeoutMs must be an integer from 1 to 120000');
        }
    }
    async listAssets(options = {}) {
        const query = new URLSearchParams();
        if (options.protocol)
            query.set('protocol', options.protocol);
        if (options.bitcoinNetwork)
            query.set('bitcoinNetwork', options.bitcoinNetwork);
        if (options.limit !== undefined) {
            if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 100) {
                throw new RangeError('limit must be an integer from 1 to 100');
            }
            query.set('limit', String(options.limit));
        }
        if (options.cursor)
            query.set('cursor', options.cursor);
        return this.request(`/v1/assets${query.size ? `?${query}` : ''}`);
    }
    async getAsset(assetId) {
        return this.request(`/v1/assets/${encodeURIComponent(requiredText(assetId, 'assetId'))}`);
    }
    async quoteTransfer(input) {
        validateQuoteRequest(input);
        return this.request('/v1/transfers/quotes', {
            method: 'POST',
            body: JSON.stringify(input),
        });
    }
    async createTransfer(input) {
        const quoteId = requiredText(input?.quoteId, 'quoteId');
        const idempotencyKey = requiredText(input?.idempotencyKey, 'idempotencyKey');
        if (idempotencyKey.length > 128)
            throw new RangeError('idempotencyKey must be 128 characters or fewer');
        return this.request('/v1/transfers', {
            method: 'POST',
            body: JSON.stringify({ quoteId }),
            headers: { 'Idempotency-Key': idempotencyKey },
        });
    }
    async getTransfer(transferId) {
        return this.request(`/v1/transfers/${encodeURIComponent(requiredText(transferId, 'transferId'))}`);
    }
    async request(path, init = {}) {
        const url = new URL(path.replace(/^\//, ''), this.baseUrl);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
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
            });
            const payload = await response.json().catch(() => undefined);
            if (!response.ok) {
                const error = isRecord(payload) ? payload.error : undefined;
                throw new PlatformApiError(isRecord(error) && typeof error.message === 'string' ? error.message : `Platform request failed (${response.status})`, response.status, isRecord(error) && typeof error.code === 'string' ? error.code : undefined);
            }
            return payload;
        }
        catch (error) {
            if (error instanceof PlatformApiError)
                throw error;
            if (error instanceof Error && error.name === 'AbortError') {
                throw new Error(`Platform request timed out after ${this.timeoutMs}ms`, { cause: error });
            }
            throw error;
        }
        finally {
            clearTimeout(timeout);
        }
    }
}
function requiredText(value, field) {
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new TypeError(`${field} must be a non-empty string`);
    }
    return value.trim();
}
function validateQuoteRequest(input) {
    if (!input || typeof input !== 'object')
        throw new TypeError('transfer request is required');
    requiredText(input.assetId, 'assetId');
    if (!/^[0-9]+$/.test(input.amount) || BigInt(input.amount) <= 0n) {
        throw new TypeError('amount must be a positive integer string in the asset smallest unit');
    }
    requiredText(input.source?.address, 'source.address');
    requiredText(input.destination?.address, 'destination.address');
    if (input.source?.chain !== 'bitcoin' || input.destination?.chain !== 'solana') {
        throw new TypeError('Only Bitcoin-to-Solana transfer quotes are supported');
    }
    if (!['mainnet', 'testnet', 'signet'].includes(input.source.network)) {
        throw new TypeError('source.network is invalid');
    }
    if (!['mainnet', 'devnet', 'testnet'].includes(input.destination.network)) {
        throw new TypeError('destination.network is invalid');
    }
}
function isRecord(value) {
    return typeof value === 'object' && value !== null;
}
