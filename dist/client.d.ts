import type { AssetTransfer, BitcoinAsset, CreateTransferRequest, ListAssetsOptions, PaginatedAssets, TransferQuote, TransferQuoteRequest } from './types.js';
export interface RuneStackClientOptions {
    baseUrl: string;
    /** Gateway API token. Keep this server-side; never embed it in browser bundles. */
    apiKey?: string;
    fetch?: typeof fetch;
    timeoutMs?: number;
}
export declare class PlatformApiError extends Error {
    readonly status: number;
    readonly code?: string;
    constructor(message: string, status: number, code?: string);
}
export declare class RuneStackClient {
    private readonly options;
    private readonly baseUrl;
    private readonly fetcher;
    private readonly timeoutMs;
    constructor(options: RuneStackClientOptions);
    listAssets(options?: ListAssetsOptions): Promise<PaginatedAssets>;
    getAsset(assetId: string): Promise<BitcoinAsset>;
    quoteTransfer(input: TransferQuoteRequest): Promise<TransferQuote>;
    createTransfer(input: CreateTransferRequest): Promise<AssetTransfer>;
    getTransfer(transferId: string): Promise<AssetTransfer>;
    private request;
}
