import { createHash } from 'crypto';
import type { NothingUser } from '@/types';
import { getUserAuth, saveUserAuth } from './storage';
import { refreshNothingAccessToken } from './nothing-auth';

const NOTHING_BASE = process.env.NOTHING_API_URL || 'https://essential-space.nothingtech.link/essentialSpace';

function getNothingAuthHeaders(token: string) {
  const apiKey = process.env.NOTHING_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Server configuration error: NOTHING_API_KEY environment variable is not set.');
  }

  const ts = Date.now().toString();
  const auth = createHash('md5')
    .update(apiKey + ts)
    .digest('hex');

  return {
    'Authorization': `Bearer ${token}`,
    'timestamp': ts,
    'auth': auth,
    'Content-Type': 'application/json; charset=UTF-8',
    'User-Agent': 'okhttp/4.12.0',
  };
}

export async function authenticateNothingUser(tokenOrCredentials: {
  token?: string;
  refreshToken?: string;
  email?: string;
  password?: string;
}): Promise<NothingUser> {
  let token = tokenOrCredentials.token?.trim();
  let refreshToken = tokenOrCredentials.refreshToken?.trim();

  // 1. Sanitize token input (strip quotes, Bearer prefix, handle JSON object or multi-token strings)
  if (token) {
    token = token.replace(/^["']|["']$/g, '').trim();
    if (token.toLowerCase().startsWith('bearer ')) {
      token = token.slice(7).trim();
    }
    // Handle pasted JSON e.g. {"token":"...","refreshToken":"..."}
    if (token.startsWith('{') && token.endsWith('}')) {
      try {
        const parsed = JSON.parse(token);
        if (parsed.token || parsed.accessToken) token = (parsed.token || parsed.accessToken).trim();
        if (parsed.refreshToken) refreshToken = parsed.refreshToken.trim();
      } catch {
        // ignore parse error
      }
    } else if (token.includes('\n') || token.includes(' ')) {
      // Handle pasted two tokens (e.g. accessToken and refreshToken separated by space or newline)
      const parts = token.split(/[\s\r\n]+/).map(p => p.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
      if (parts.length >= 2) {
        const jwtPart = parts.find(p => p.startsWith('eyJ'));
        const nonJwtPart = parts.find(p => !p.startsWith('eyJ'));
        if (jwtPart) token = jwtPart;
        if (nonJwtPart && !refreshToken) refreshToken = nonJwtPart;
      }
    }
  }

  if (refreshToken) {
    refreshToken = refreshToken.replace(/^["']|["']$/g, '').trim();
    if (refreshToken.toLowerCase().startsWith('bearer ')) {
      refreshToken = refreshToken.slice(7).trim();
    }
  }

  if (!token && refreshToken) {
    const refreshed = await refreshNothingAccessToken(refreshToken);
    if (refreshed?.accessToken) {
      token = refreshed.accessToken;
      refreshToken = refreshed.refreshToken || refreshToken;
    }
  }

  if (!token) {
    throw new Error('Please provide a Nothing Account access token or sign in with email and password.');
  }

  // If the pasted token is actually a refreshToken (not a JWT starting with eyJ), try exchanging it
  if (!token.startsWith('eyJ')) {
    const refreshed = await refreshNothingAccessToken(token);
    if (refreshed?.accessToken) {
      refreshToken = refreshed.refreshToken || token;
      token = refreshed.accessToken;
    }
  }

  let uuid = `nt_user_${Date.now()}`;
  let email = tokenOrCredentials.email?.trim() || 'user@nothing.tech';
  let userName = '';

  // Try parsing JWT payload to automatically extract user profile
  const parseJwtProfile = (jwtStr: string) => {
    try {
      const parts = jwtStr.split('.');
      if (parts.length === 3) {
        const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8'));
        if (payload.uuid) uuid = payload.uuid;
        else if (payload.sub && String(payload.sub).includes('-')) uuid = payload.sub;
        else if (payload.sub) uuid = `sub_${payload.sub}`;
        if (payload.email) email = payload.email;
        const fullName = [payload.given_name, payload.family_name].filter(Boolean).join(' ').trim();
        const claimedName =
          fullName ||
          (typeof payload.name === 'string' ? payload.name.trim() : '') ||
          (typeof payload.nickname === 'string' ? payload.nickname.trim() : '') ||
          (typeof payload.preferred_username === 'string' ? payload.preferred_username.trim() : '');
        if (claimedName && claimedName.toLowerCase() !== 'nothing user') {
          userName = claimedName;
        }
      }
    } catch {
      // ignore
    }
  };

  parseJwtProfile(token);

  // Strictly verify token against Nothing Cloud card list endpoint (which validates active session JWT)
  let res: Response;
  try {
    res = await fetch(`${NOTHING_BASE}/storage/card/v1/list`, {
      method: 'POST',
      headers: getNothingAuthHeaders(token),
      body: JSON.stringify({ pageNo: 1, pageSize: 1 }),
      cache: 'no-store',
    });
  } catch (netErr: any) {
    throw new Error(
      `Unable to reach Nothing Cloud (${netErr?.message || 'Network error'}). Please check server internet connectivity.`
    );
  }

  let verifyJson: any = null;
  try {
    verifyJson = await res.clone().json();
  } catch {
    verifyJson = null;
  }

  const isAuthInvalid = (r: Response, j: any) =>
    r.status === 401 || r.status === 403 || (j && typeof j.ret === 'number' && j.ret !== 200);

  // If 401/invalid and we have a refreshToken, try refreshing automatically
  if (isAuthInvalid(res, verifyJson) && refreshToken) {
    const refreshed = await refreshNothingAccessToken(refreshToken);
    if (refreshed?.accessToken) {
      token = refreshed.accessToken;
      refreshToken = refreshed.refreshToken || refreshToken;
      parseJwtProfile(token);
      if (refreshed.idToken) parseJwtProfile(refreshed.idToken);
      try {
        res = await fetch(`${NOTHING_BASE}/storage/card/v1/list`, {
          method: 'POST',
          headers: getNothingAuthHeaders(token),
          body: JSON.stringify({ pageNo: 1, pageSize: 1 }),
          cache: 'no-store',
        });
        try {
          verifyJson = await res.clone().json();
        } catch {
          verifyJson = null;
        }
      } catch (retryErr: any) {
        throw new Error(
          `Unable to reach Nothing Cloud during token refresh: ${retryErr?.message || 'Network error'}`
        );
      }
    }
  }

  if (!res.ok || isAuthInvalid(res, verifyJson)) {
    const errBody = verifyJson?.errMsg || (await res.text().catch(() => ''));
    throw new Error(
      `Access token is expired or invalidated by Nothing Cloud (${errBody || res.status}). Please sign in again on account.nothing.tech.`
    );
  }

  // Preserve email/userName from existing saved profile if JWT only had uuid
  const existingAuth = await getUserAuth(uuid);
  if (existingAuth) {
    if (email === 'user@nothing.tech' && existingAuth.email) email = existingAuth.email;
    const savedName = existingAuth.nickName || existingAuth.userName;
    if (!userName && savedName && savedName.toLowerCase() !== 'nothing user') {
      userName = savedName;
    }
    if (!refreshToken && existingAuth.refreshToken) refreshToken = existingAuth.refreshToken;
  }

  const resolvedDisplayName =
    userName || (email && email !== 'user@nothing.tech' ? email.split('@')[0] : 'Nothing User');

  const userObj: NothingUser = {
    uuid,
    email,
    userName: resolvedDisplayName,
    nickName: resolvedDisplayName,
    token,
    refreshToken,
    country: 'EU',
  };

  await saveUserAuth(userObj);
  return userObj;
}

