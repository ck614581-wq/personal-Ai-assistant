/**
 * Backend Authentication Service foundation.
 *
 * Phase 1: Extracts bearer tokens safely and provides a typed AuthContext contract
 * without trusting unverified claims for authorization. Full cryptographic Firebase
 * ID token verification (JWKS / Firebase Admin) plugs into verifyBearerToken in Phase 2.
 * All private user data remains strictly isolated by Firestore Security Rules.
 */

export interface AuthContext {
  tokenPresent: boolean;
  /** Always false in Phase 1 until cryptographic server-side JWT verification is wired in Phase 2. */
  verified: boolean;
  uid?: string;
  verificationMode: 'phase1-foundation';
}

export function extractBearerToken(authorizationHeader?: string | string[]): string | null {
  const raw = Array.isArray(authorizationHeader) ? authorizationHeader[0] : authorizationHeader;
  if (!raw || typeof raw !== 'string') return null;
  const match = raw.match(/^Bearer\s+([A-Za-z0-9\-._~+/]+=*)$/i);
  return match ? match[1] : null;
}

export function resolveAuthContext(authorizationHeader?: string | string[]): AuthContext {
  const token = extractBearerToken(authorizationHeader);
  return {
    tokenPresent: Boolean(token),
    verified: false,
    verificationMode: 'phase1-foundation',
  };
}
