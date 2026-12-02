declare global {
  namespace Express {
    interface Request {
      userId?: string;
      // The timings of the token this request authenticated with, set by
      // requireAuth beside userId. Only /me reads them, to hand a TV a
      // replacement before its session lapses -- see auth/jwt.ts.
      tokenExpiresAt?: number | null;
      tokenRenewUntil?: number | null;
      // How an admin request proved itself: a Bahjah account on the admin
      // list, or the shared portal passphrase. Set by admin/middleware.ts.
      adminVia?: 'account' | 'portal';
    }
  }
}

export {};
