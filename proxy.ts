import {NextRequest, NextResponse} from 'next/server';

/** Intranet hosts that may be reached over plain http (local / LAN POS deployments). */
function isPrivateHttpHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '::1' || host === '[::1]') return true;
  if (/^127\./.test(host)) return true; // loopback 127.0.0.0/8
  if (/^10\./.test(host)) return true; // RFC1918 private ranges
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (!host.includes('.')) return true; // single-label machine names (e.g. DESKTOP-ABC)
  if (host.endsWith('.local')) return true;
  return false;
}

/**
 * APP_ORIGIN may be a single origin or a comma-separated list of origins
 * (e.g. "http://localhost:3000,http://192.168.1.5:3000").
 * Production rules: every entry must be an exact origin; https:// is allowed
 * anywhere, http:// only for localhost / private LAN hosts — public hosts
 * must stay HTTPS.
 */
function parseTrustedOrigins(configured: string): Set<string> {
  const production = process.env.NODE_ENV === 'production';
  const origins = new Set<string>();
  const entries = configured.split(',').map((entry) => entry.trim()).filter(Boolean);
  if (production && !entries.length) throw new Error('Missing APP_ORIGIN');
  for (const entry of entries) {
    const url = new URL(entry); // throws on garbage
    if (production) {
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isPrivateHttpHost(url.hostname))) {
        throw new Error('Invalid APP_ORIGIN');
      }
      if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.origin !== entry) {
        throw new Error('Invalid APP_ORIGIN');
      }
    }
    origins.add(url.origin);
  }
  return origins;
}

/** Guard browser state-changing staff APIs. Public ordering APIs are deliberately out of scope. */
export function proxy(req: NextRequest) {
  if (['GET','HEAD','OPTIONS'].includes(req.method)) return NextResponse.next();
  const configured = (process.env.APP_ORIGIN ?? '').trim();
  let trusted = new Set<string>();
  let trustRequestOrigin = false;
  try {
    trusted = parseTrustedOrigins(configured);
    // Dev with no APP_ORIGIN configured: same-origin requests only.
    if (!trusted.size && process.env.NODE_ENV !== 'production') trustRequestOrigin = true;
  } catch {
    console.error('APP_ORIGIN must be an exact origin in production; http:// is allowed only for localhost / private LAN hosts.');
    return NextResponse.json({error:'Service temporarily unavailable.'},{status:503});
  }
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  const originAllowed = trustRequestOrigin ? origin === req.nextUrl.origin : trusted.has(origin ?? '');
  if (!origin || !originAllowed || (site && site !== 'same-origin' && site !== 'none')) {
    return NextResponse.json({error:'Request origin is not allowed.'},{status:403});
  }
  return NextResponse.next();
}

export const config = {matcher: ['/api/auth/:path*','/api/admin/:path*','/api/inventory/:path*','/api/billing-control/:path*','/api/ai-assistant/:path*']};
