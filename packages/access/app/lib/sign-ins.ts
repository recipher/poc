export interface SignIn {
  id: string;
  at: string;
  succeeded: boolean;
  reason: string | null;
  app: string;
  ip: string | null;
  place: string | null;
  browser: string | null;
}

export interface SignInPage {
  signIns: SignIn[];
  page: number;
  pages: number;
  total: number;
}

export const signInPageSize = 10;
