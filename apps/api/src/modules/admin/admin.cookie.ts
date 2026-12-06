import type { CookieOptions, Response } from 'express';
import type { AppConfig } from '../../config/app-config';

/** 管理台 Cookie 与 C 端同安全基线：HttpOnly + SameSite=Lax，生产 Secure。 */
export function setAdminSessionCookie(
  response: Response,
  config: AppConfig,
  session: { token: string; expiresAt: Date },
): void {
  response.cookie(config.adminCookieName, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: '/',
    expires: session.expiresAt,
  });
}

export function clearAdminSessionCookie(response: Response, config: AppConfig): void {
  const options: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    path: '/',
  };
  response.clearCookie(config.adminCookieName, options);
}