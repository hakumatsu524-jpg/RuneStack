export type BitcoinAssetProtocol = 'runes' | 'ordinals' | 'brc-20' | 'other';
export type AssetStandard = 'spl-token' | 'spl-token-2022';
export type TransferStatus = 'pending' | 'awaiting_bitcoin' | 'confirming_bitcoin' | 'bridging' | 'awaiting_solana' | 'completed' | 'failed' | 'refunded';
export interface BitcoinAsset {
    id: string;
    protocol: BitcoinAssetProtocol;
    ticker?: string;
    name?: string;
    decimals: number;
    /** Canonical amount in the asset's smallest unit; never use floating point. */
    amount: string;
    bitcoin: {
        network: 'mainnet' | 'testnet' | 'signet';
        assetId: string;
        inscriptionId?: string;
        runeId?: string;
        outpoint?: string;
    };
    solana?: {
        mint: string;
        standard: AssetStandard;
        decimals: number;
    };
}
export interface TransferQuoteRequest {
    assetId: string;
    amount: string;
    source: {
        chain: 'bitcoin';
        address: string;
        network: 'mainnet' | 'testnet' | 'signet';
    };
    destination: {
        chain: 'solana';
        address: string;
        network: 'mainnet' | 'devnet' | 'testnet';
    };
}
export interface TransferQuote {
    id: string;
    assetId: string;
    amount: string;
    fee: {
        amount: string;
        unit: string;
    };
    expiresAt: string;
    /** A quote is informational; it is not proof of settlement or an authorization to move funds. */
    status: 'quoted';
}
export interface CreateTransferRequest {
    quoteId: string;
    /** Unique per logical transfer. Reuse on retries of the same operation. */
    idempotencyKey: string;
}
export interface AssetTransfer {
    id: string;
    quoteId: string;
    status: TransferStatus;
    source: TransferQuoteRequest['source'];
    destination: TransferQuoteRequest['destination'];
    amount: string;
    bitcoinTxid?: string;
    solanaSignature?: string;
    createdAt: string;
    updatedAt: string;
}
export interface ListAssetsOptions {
    protocol?: BitcoinAssetProtocol;
    bitcoinNetwork?: BitcoinAsset['bitcoin']['network'];
    limit?: number;
    cursor?: string;
}
export interface PaginatedAssets {
    data: BitcoinAsset[];
    nextCursor?: string;
}
