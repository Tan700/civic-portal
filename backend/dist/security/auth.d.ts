export type ClientType = 'PORTAL' | 'MOBILE_APP';
export interface TokenPayload {
    userId: string;
    tenantId: string;
    clientType: ClientType;
    roles: string[];
}
export declare function generateAccessToken(payload: TokenPayload): string;
export declare function generateRefreshToken(payload: TokenPayload): string;
export declare function verifyAccessToken(token: string): TokenPayload;
export declare function verifyRefreshToken(token: string): TokenPayload;
