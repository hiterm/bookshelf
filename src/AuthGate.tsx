import {
  Auth0Context,
  Auth0Provider,
  initialContext,
  useAuth0,
} from "@auth0/auth0-react";
import { Center, Loader } from "@mantine/core";
import { RouterProvider } from "@tanstack/react-router";
import React from "react";
import { isDemoMode } from "./config";
import { router } from "./router";

/**
 * Auth0 の初期化が完了してから RouterProvider を mount することで、
 * beforeLoad が /?code=...&state=... のコールバック URL で発火する前に
 * Auth0 SDK が handleRedirectCallback() を完了することを保証する。
 * https://github.com/TanStack/router/discussions/1322
 *
 * DEMO モード時は Auth0 の設定が空であり、Auth0Provider をマウントすると
 * 新しい @auth0/auth0-react が空の domain に対して同期的に例外を投げるため、
 * Provider の代わりに未認証状態のスタブコンテキストを提供する。
 * BranchingSignInCheck が Fragment に差し替えられるため認証チェックはスキップされ、
 * API トークンもデモモードでは取得しない（createAuthenticatedSdk 参照）。
 */
function AuthGate(): React.JSX.Element {
  const auth = useAuth0();
  if (auth.isLoading) {
    return (
      <Center style={{ height: "100vh" }}>
        <Loader />
      </Center>
    );
  }
  return (
    <RouterProvider
      router={router}
      context={{ auth: { isAuthenticated: auth.isAuthenticated } }}
    />
  );
}

const demoAuthContext = {
  ...initialContext,
  isLoading: false,
  loginWithRedirect: (): Promise<void> => Promise.resolve(),
  logout: (): Promise<void> => Promise.resolve(),
};

export const AppRoot: React.FC = () => {
  if (isDemoMode) {
    return (
      <Auth0Context.Provider value={demoAuthContext}>
        <AuthGate />
      </Auth0Context.Provider>
    );
  }
  return (
    <Auth0Provider
      domain={import.meta.env.VITE_AUTH0_DOMAIN}
      clientId={import.meta.env.VITE_AUTH0_CLIENT_ID}
      authorizationParams={{
        audience: import.meta.env.VITE_AUTH0_AUDIENCE,
        redirect_uri: window.location.origin,
      }}
    >
      <AuthGate />
    </Auth0Provider>
  );
};
