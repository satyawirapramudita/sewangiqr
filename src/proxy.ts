/**
 * @fileoverview Next.js 16.5 Proxy untuk penyegaran cookie Supabase Auth & proteksi `/dashboard/*`.
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { buildPersistentAuthCookieOptions } from '@/lib/server/supabase-server';

/**
 * Menyegarkan sesi SSR Supabase dan mengalihkan pengguna belum login dari `/dashboard/*`.
 * @param request - NextRequest masuk.
 * @returns NextResponse dengan cookie persisten terbaru atau redirect ke `/login`.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();

  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) {
          response.cookies.set(name, value, buildPersistentAuthCookieOptions(value, options));
        }
      },
    },
  });

  const { data: { user } } = await supabase.auth.getUser();
  const pathname = request.nextUrl.pathname;

  if (pathname.startsWith('/dashboard') && !user) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  // Jika pengguna sudah punya sesi aktif dan membuka `/login`, langsung arahkan ke `/dashboard`
  if (pathname === '/login' && user) {
    const rawRedirect = request.nextUrl.searchParams.get('redirect');
    const safeTarget =
      rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
        ? rawRedirect
        : '/dashboard';
    const redirectResponse = NextResponse.redirect(new URL(safeTarget, request.url));
    for (const c of response.cookies.getAll()) {
      redirectResponse.cookies.set(c);
    }
    return redirectResponse;
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
