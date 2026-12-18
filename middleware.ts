import { NextResponse, type NextRequest } from 'next/server';
import { guardForPath } from './app/_modules/auth/data/routeGuard';

/**
 * The hard door on staff surfaces. The session token itself lives in
 * localStorage (invisible to the edge), so the gate reads the lightweight
 * `aram_role` cookie that useSession keeps in sync on login/logout. A
 * missing cookie sends visitors to /login; a logged-in role without the
 * right to a surface goes back to the storefront. Real enforcement still
 * lives in the tRPC layer (authedProcedure / scopedProcedure).
 */
export function middleware(request: NextRequest) {
  const rule = guardForPath(request.nextUrl.pathname);
  if (rule === null) return NextResponse.next();

  const role = request.cookies.get('aram_role')?.value;

  if (role === undefined) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }

  if (!rule.roles.includes(role)) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/admin/:path*',
    '/pos/:path*',
    '/kitchen/:path*',
    '/inventory/:path*',
    '/shifts/:path*',
    '/staff/:path*',
  ],
};
