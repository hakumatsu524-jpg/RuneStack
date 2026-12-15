import test from 'node:test'
import assert from 'node:assert/strict'
import { BitcoinSolanaClient, PlatformApiError } from '../dist/index.js'

const quoteRequest = {
  assetId: 'rune:840000:1',
  amount: '2500',
  source: { chain: 'bitcoin', address: 'bc1qexample', network: 'mainnet' },
  destination: { chain: 'solana', address: 'So11111111111111111111111111111111111111112', network: 'mainnet' },
}

test('requires a secure gateway URL outside localhost', () => {
  assert.throws(() => new BitcoinSolanaClient({ baseUrl: 'http://gateway.example' }), /HTTPS/)
  assert.doesNotThrow(() => new BitcoinSolanaClient({ baseUrl: 'http://localhost:8080' }))
})

test('sends a validated transfer quote and auth header', async () => {
  let captured
  const client = new BitcoinSolanaClient({
    baseUrl: 'https://gateway.example/api',
    apiKey: 'server-token',
    fetch: async (url, init) => {
      captured = { url: String(url), init }
      return Response.json({ id: 'quote-1', status: 'quoted' })
    },
  })

  const result = await client.quoteTransfer(quoteRequest)
  assert.equal(result.id, 'quote-1')
  assert.equal(captured.url, 'https://gateway.example/api/v1/transfers/quotes')
  assert.equal(captured.init.headers.Authorization, 'Bearer server-token')
  assert.deepEqual(JSON.parse(captured.init.body), quoteRequest)
})

test('rejects non-integer asset amounts before making a request', async () => {
  let called = false
  const client = new BitcoinSolanaClient({
    baseUrl: 'https://gateway.example',
    fetch: async () => {
      called = true
      return Response.json({})
    },
  })
  await assert.rejects(client.quoteTransfer({ ...quoteRequest, amount: '1.25' }), /positive integer/)
  assert.equal(called, false)
})

test('uses a stable idempotency header when creating a transfer', async () => {
  let captured
  const client = new BitcoinSolanaClient({
    baseUrl: 'https://gateway.example',
    fetch: async (_url, init) => {
      captured = init
      return Response.json({ id: 'transfer-1', status: 'pending' })
    },
  })
  await client.createTransfer({ quoteId: 'quote-1', idempotencyKey: 'operation-123' })
  assert.equal(captured.headers['Idempotency-Key'], 'operation-123')
  assert.deepEqual(JSON.parse(captured.body), { quoteId: 'quote-1' })
})

test('preserves structured gateway errors', async () => {
  const client = new BitcoinSolanaClient({
    baseUrl: 'https://gateway.example',
    fetch: async () => Response.json({ error: { message: 'Quote expired', code: 'QUOTE_EXPIRED' } }, { status: 409 }),
  })
  await assert.rejects(client.getTransfer('transfer-1'), (error) => {
    assert.ok(error instanceof PlatformApiError)
    assert.equal(error.status, 409)
    assert.equal(error.code, 'QUOTE_EXPIRED')
    return true
  })
})
