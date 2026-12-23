import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type React from "react";
import { beforeEach, expect, test, vi } from "vitest";

const { config } = vi.hoisted(() => ({
  config: { isDemoMode: false },
}));

vi.mock("./config", () => config);
vi.mock("./router", () => ({ router: {} }));
vi.mock("@mantine/core", () => ({
  Center: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  Loader: () => <div>loading</div>,
}));
vi.mock("@auth0/auth0-react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@auth0/auth0-react")>();
  return {
    ...actual,
    Auth0Provider: ({ children }: { children: React.ReactNode }) => (
      <actual.Auth0Context.Provider
        value={{ ...actual.initialContext, isLoading: true }}
      >
        {children}
      </actual.Auth0Context.Provider>
    ),
  };
});
vi.mock("@tanstack/react-router", async () => {
  const { useAuth0 } = await import("@auth0/auth0-react");
  return {
    RouterProvider: ({
      context,
    }: {
      context: { auth: { isAuthenticated: boolean } };
    }) => {
      const auth = useAuth0();
      return (
        <div>
          <span>{`authenticated:${String(context.auth.isAuthenticated)}`}</span>
          <span>{`loading:${String(auth.isLoading)}`}</span>
          <button
            type="button"
            onClick={() => {
              void auth.loginWithRedirect();
            }}
          >
            login
          </button>
          <button
            type="button"
            onClick={() => {
              void auth.logout();
            }}
          >
            logout
          </button>
        </div>
      );
    },
  };
});

beforeEach(() => {
  vi.resetModules();
  config.isDemoMode = false;
});

test("renders the router with an unauthenticated stub in demo mode", async () => {
  config.isDemoMode = true;
  const { AppRoot } = await import("./AuthGate");

  render(<AppRoot />);

  expect(screen.getByText("authenticated:false")).toBeInTheDocument();
  expect(screen.getByText("loading:false")).toBeInTheDocument();

  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "login" }));
  await user.click(screen.getByRole("button", { name: "logout" }));
  expect(screen.getByText("authenticated:false")).toBeInTheDocument();
});

test("shows a loader while Auth0 is loading in normal mode", async () => {
  const { AppRoot } = await import("./AuthGate");

  render(<AppRoot />);

  expect(screen.getByText("loading")).toBeInTheDocument();
  expect(screen.queryByText("authenticated:false")).not.toBeInTheDocument();
});
