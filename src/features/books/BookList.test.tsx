import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultStringifySearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import type { z } from "zod";
import { vi } from "vitest";
import { useAuthors } from "../authors/api/useAuthors";
import { BookList } from "./BookList";
import { bookSearchSchema } from "./bookSearch";
import type { Book } from "./entity/Book";

type BookSearch = {
  columnFilters?: { id: string; value: unknown }[];
  sorting?: { id: string; desc: boolean }[];
  pageIndex?: number;
  pageSize?: 20 | 50 | 100;
};

vi.mock(import("../authors/api/useAuthors"));

vi.mocked(useAuthors, { partial: true }).mockReturnValue({
  data: {
    authors: [
      { id: "author-1", name: "著者1", yomi: "ちょしゃいち" },
      { id: "author-2", name: "著者2", yomi: "ちょしゃに" },
    ],
  },
  isLoading: false,
  error: null,
});

vi.mock("../../components/mantineTsr", () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <span>{children}</span>
  ),
}));

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };

  HTMLElement.prototype.scrollIntoView = vi.fn();
  window.scrollTo = vi.fn();

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

const now = new Date();

const testBooks: Book[] = [
  {
    id: "book-1",
    title: "テスト書籍1",
    authors: [{ id: "author-1", name: "著者1", yomi: "ちょしゃいち" }],
    isbn: "978-4-00-000001-0",
    read: false,
    owned: true,
    priority: 50,
    format: "PRINTED",
    store: "UNKNOWN",
    purchaseDate: "2024-01-15",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "book-2",
    title: "テスト書籍2",
    authors: [{ id: "author-2", name: "著者2", yomi: "ちょしゃに" }],
    isbn: "978-4-00-000002-7",
    read: true,
    owned: true,
    priority: 80,
    format: "E_BOOK",
    store: "KINDLE",
    purchaseDate: null,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "book-3",
    title: "テスト書籍3",
    authors: [{ id: "author-1", name: "著者1", yomi: "ちょしゃいち" }],
    isbn: "978-4-00-000003-4",
    read: false,
    owned: false,
    priority: 30,
    format: "UNKNOWN",
    store: "UNKNOWN",
    purchaseDate: "2024-03-20",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "book-4",
    title: "テスト書籍4",
    authors: [{ id: "author-2", name: "著者2", yomi: "ちょしゃに" }],
    isbn: "978-4-00-000004-1",
    read: true,
    owned: false,
    priority: 10,
    format: "E_BOOK",
    store: "KINDLE",
    purchaseDate: "2024-02-10",
    createdAt: now,
    updatedAt: now,
  },
];

const createBooks = (count: number): Book[] =>
  Array.from({ length: count }, (_, index) => ({
    ...testBooks[index % testBooks.length],
    id: `book-${String(index + 1)}`,
    title: `テスト書籍${String(index + 1)}`,
    priority: index + 1,
  }));

const createWrapper = (): React.FC<{ children: React.ReactNode }> => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <QueryClientProvider client={queryClient}>
      <MantineProvider env="test">{children}</MantineProvider>
    </QueryClientProvider>
  );
  return wrapper;
};

const renderBookList = async (
  initialSearch: BookSearch = {},
  books: Book[] = testBooks,
  useFakeTimers = false,
): Promise<{
  history: ReturnType<typeof createMemoryHistory>;
  router: {
    state: { location: { search: BookSearch } };
    navigate: (options: {
      to: "/books";
      search: z.infer<typeof bookSearchSchema>;
    }) => Promise<void>;
  };
}> => {
  const rootRoute = createRootRoute({ component: Outlet });
  const booksRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "books",
    component: Outlet,
  });
  const booksIndexRoute = createRoute({
    getParentRoute: () => booksRoute,
    path: "/",
    validateSearch: bookSearchSchema,
    component: () => <BookList list={books} />,
  });
  const routeTree = rootRoute.addChildren([
    booksRoute.addChildren([booksIndexRoute]),
  ]);
  const history = createMemoryHistory({
    initialEntries: [`/books${defaultStringifySearch(initialSearch)}`],
  });
  const router = createRouter({
    routeTree,
    history,
  });
  await router.load();

  if (useFakeTimers) {
    vi.useFakeTimers();
  }

  return {
    ...render(<RouterProvider router={router} />, { wrapper: createWrapper() }),
    history,
    router,
  };
};

const renderBookListWithFakeTimers = async (): ReturnType<
  typeof renderBookList
> => renderBookList({}, testBooks, true);

// Advance the fake clock for the debounce, then restore real timers.
const changeStringFilter = async (
  input: HTMLElement,
  value: string,
): Promise<void> => {
  try {
    fireEvent.change(input, { target: { value } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      await vi.runOnlyPendingTimersAsync();
    });
  } finally {
    vi.useRealTimers();
  }
};

describe("BookList filters", () => {
  test("shows all books initially", async () => {
    await renderBookList();
    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("shows author readings in an independent column", async () => {
    await renderBookList();

    await waitFor(() => {
      expect(
        screen.getByRole("columnheader", { name: "著者読み仮名" }),
      ).toBeInTheDocument();
    });
    const row = screen.getByRole("row", { name: /テスト書籍1/ });
    expect(within(row).getByText("ちょしゃいち")).toBeInTheDocument();
  });

  test("author reading filter shows only books with a matching reading", async () => {
    await renderBookListWithFakeTimers();

    const readingInput = within(
      screen.getByTestId("filter-authorYomis"),
    ).getByRole("textbox");
    await changeStringFilter(readingInput, "いち");

    await waitFor(
      () => {
        expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
  });

  test("restores the author reading filter from route search", async () => {
    await renderBookList({
      columnFilters: [{ id: "authorYomis", value: "に" }],
    });

    const readingInput = within(
      screen.getByTestId("filter-authorYomis"),
    ).getByRole("textbox");
    expect(readingInput).toHaveValue("に");
    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("uses column filters from route search", async () => {
    await renderBookList({
      columnFilters: [{ id: "title", value: "書籍2" }],
    });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    });
    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
  });

  test("syncs the title filter input from route changes", async () => {
    const { router } = await renderBookList();

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    await act(async () => {
      await router.navigate({
        to: "/books",
        search: { columnFilters: [{ id: "title", value: "書籍2" }] },
      });
    });

    const titleInput = within(screen.getByTestId("filter-title")).getByRole(
      "textbox",
    );
    await waitFor(() => {
      expect(titleInput).toHaveValue("書籍2");
    });
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
  });

  test("title string filter shows only matching books", async () => {
    const { router } = await renderBookListWithFakeTimers();

    const titleInput = within(screen.getByTestId("filter-title")).getByRole(
      "textbox",
    );
    await changeStringFilter(titleInput, "書籍1");

    await waitFor(
      () => {
        expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(router.state.location.search.columnFilters).toEqual([
      { id: "title", value: "書籍1" },
    ]);
  });

  test("ISBN string filter shows only matching books", async () => {
    await renderBookListWithFakeTimers();

    const isbnInput = within(screen.getByTestId("filter-isbn")).getByRole(
      "textbox",
    );
    await changeStringFilter(isbnInput, "000002");

    await waitFor(
      () => {
        expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
  });

  test("read filter = true shows only read books", async () => {
    await renderBookList({ columnFilters: [{ id: "read", value: true }] });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("read filter = false shows only unread books", async () => {
    await renderBookList({ columnFilters: [{ id: "read", value: false }] });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
  });

  test("owned filter = true shows only owned books", async () => {
    await renderBookList({ columnFilters: [{ id: "owned", value: true }] });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
  });

  test("format filter = PRINTED shows only printed books", async () => {
    await renderBookList({
      columnFilters: [{ id: "format", value: "PRINTED" }],
    });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
  });

  test("format filter = E_BOOK shows only eBook books", async () => {
    await renderBookList({
      columnFilters: [{ id: "format", value: "E_BOOK" }],
    });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("store filter = KINDLE shows only Kindle books", async () => {
    await renderBookList({ columnFilters: [{ id: "store", value: "KINDLE" }] });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("authors filter shows only books by selected author", async () => {
    await renderBookList({
      columnFilters: [{ id: "authors", value: ["author-1"] }],
    });

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
  });
});

describe("BookList sorting", () => {
  // The sort onClick is on the inner Group div, not the <th>.
  // Clicking the text element itself bubbles up to the Group handler.
  const getHeaderText = (name: string): HTMLElement => {
    const el = screen
      .getAllByText(name)
      .find((e) => e.closest("thead") !== null);
    if (el == null) {
      throw new Error(`Header text "${name}" not found in thead`);
    }
    return el;
  };

  test("sort priority descending puts highest priority first", async () => {
    const user = userEvent.setup();
    await renderBookList();

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    await user.click(getHeaderText("優先度"));

    await waitFor(() => {
      const bodyRows = screen
        .getAllByRole("row")
        .filter((r) => r.closest("tbody") != null);
      expect(within(bodyRows[0]).getByText("テスト書籍2")).toBeInTheDocument();
    });
  });

  test("restores priority sorting from route search", async () => {
    await renderBookList({
      sorting: [{ id: "priority", desc: true }],
    });

    await waitFor(() => {
      const bodyRows = screen
        .getAllByRole("row")
        .filter((row) => row.closest("tbody") != null);
      expect(within(bodyRows[0]).getByText("テスト書籍2")).toBeInTheDocument();
    });
  });

  test("sort priority ascending puts lowest priority first", async () => {
    const user = userEvent.setup();
    await renderBookList();

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    const priorityText = getHeaderText("優先度");
    await user.click(priorityText); // → desc
    await user.click(priorityText); // → asc

    await waitFor(() => {
      const bodyRows = screen
        .getAllByRole("row")
        .filter((r) => r.closest("tbody") != null);
      expect(within(bodyRows[0]).getByText("テスト書籍4")).toBeInTheDocument();
    });
  });

  test("sort title ascending puts テスト書籍1 first", async () => {
    const user = userEvent.setup();
    await renderBookList();

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    await user.click(getHeaderText("書名"));

    await waitFor(() => {
      const bodyRows = screen
        .getAllByRole("row")
        .filter((r) => r.closest("tbody") != null);
      expect(within(bodyRows[0]).getByText("テスト書籍1")).toBeInTheDocument();
    });
  });

  test("writes author reading sorting to route search", async () => {
    const user = userEvent.setup();
    const { router } = await renderBookList();

    await user.click(getHeaderText("著者読み仮名"));

    await waitFor(() => {
      expect(router.state.location.search.sorting).toEqual([
        { id: "authorYomis", desc: false },
      ]);
    });
  });

  test("restores author reading sorting from route search", async () => {
    await renderBookList({ sorting: [{ id: "authorYomis", desc: false }] }, [
      testBooks[1],
      testBooks[0],
    ]);

    await waitFor(() => {
      const bodyRows = screen
        .getAllByRole("row")
        .filter((row) => row.closest("tbody") != null);
      expect(within(bodyRows[0]).getByText("テスト書籍1")).toBeInTheDocument();
    });
  });

  test("sorting resets the URL page index", async () => {
    const user = userEvent.setup();
    const { router } = await renderBookList({ pageIndex: 2 });

    await waitFor(() => {
      expect(
        screen.getByRole("columnheader", { name: /優先度/ }),
      ).toBeVisible();
    });

    await user.click(getHeaderText("優先度"));

    await waitFor(() => {
      expect(router.state.location.search.sorting).toEqual([
        { id: "priority", desc: true },
      ]);
    });
    expect(router.state.location.search.pageIndex).toBeUndefined();
  });
});

describe("BookList pagination", () => {
  test("restores page index and size from route search", async () => {
    await renderBookList({ pageIndex: 1, pageSize: 20 }, createBooks(51));

    await waitFor(() => {
      expect(screen.getByText("テスト書籍21")).toBeInTheDocument();
    });
    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Page size" })).toHaveValue(
      "20",
    );
  });

  test("writes page changes to route search", async () => {
    const { router } = await renderBookList({}, createBooks(21));

    fireEvent.click(await screen.findByRole("button", { name: "2" }));

    await waitFor(() => {
      expect(router.state.location.search.pageIndex).toBe(1);
    });
    expect(router.state.location.search.pageSize).toBeUndefined();
  });

  test("writes page size changes to route search", async () => {
    const user = userEvent.setup();
    const { router } = await renderBookList({}, createBooks(51));

    await user.click(
      await screen.findByRole("combobox", { name: "Page size" }),
    );
    await user.click(screen.getByRole("option", { name: "50" }));

    await waitFor(() => {
      expect(router.state.location.search.pageSize).toBe(50);
    });
    expect(router.state.location.search.pageIndex).toBeUndefined();
  });

  test("omits default pagination values from route search", async () => {
    const user = userEvent.setup();
    const { router } = await renderBookList(
      { pageIndex: 1, pageSize: 50 },
      createBooks(51),
    );

    fireEvent.click(await screen.findByRole("button", { name: "1" }));
    await user.click(screen.getByRole("combobox", { name: "Page size" }));
    await user.click(screen.getByRole("option", { name: "20" }));

    await waitFor(() => {
      expect(router.state.location.search.pageIndex).toBeUndefined();
      expect(router.state.location.search.pageSize).toBeUndefined();
    });
  });
});

describe("BookList pending string filters", () => {
  test("applies only the latest title one second after the last input", async () => {
    try {
      const { router } = await renderBookList({}, testBooks, true);
      const input = within(screen.getByTestId("filter-title")).getByRole(
        "textbox",
      );

      fireEvent.change(input, { target: { value: "書籍1" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      fireEvent.change(input, { target: { value: "書籍2" } });
      expect(input).toHaveValue("書籍2");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(999);
      });
      expect(router.state.location.search.columnFilters).toBeUndefined();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(router.state.location.search.columnFilters).toEqual([
        { id: "title", value: "書籍2" },
      ]);
      expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
      expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  test.each(["back", "forward"] as const)(
    "history %s supersedes a pending title edit",
    async (direction) => {
      try {
        const { router, history } = await renderBookList(
          { columnFilters: [{ id: "title", value: "書籍2" }] },
          testBooks,
          true,
        );
        const input = within(screen.getByTestId("filter-title")).getByRole(
          "textbox",
        );
        await act(async () => {
          await router.navigate({
            to: "/books",
            search: { columnFilters: [{ id: "title", value: "書籍3" }] },
          });
        });
        if (direction === "forward") {
          await act(async () => {
            history.back();
            await vi.advanceTimersByTimeAsync(0);
          });
        }
        const committedTitle = direction === "back" ? "書籍3" : "書籍2";
        const restoredTitle = direction === "back" ? "書籍2" : "書籍3";
        expect(input).toHaveValue(committedTitle);
        fireEvent.change(input, { target: { value: "書籍1" } });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(500);
        });
        expect(input).toHaveValue("書籍1");
        expect(router.state.location.search.columnFilters).toEqual([
          { id: "title", value: committedTitle },
        ]);

        await act(async () => {
          history[direction]();
          await vi.advanceTimersByTimeAsync(0);
        });
        expect(input).toHaveValue(restoredTitle);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2000);
        });
        expect(input).toHaveValue(restoredTitle);
        expect(router.state.location.search.columnFilters).toEqual([
          { id: "title", value: restoredTitle },
        ]);
        expect(screen.getByText(`テスト${restoredTitle}`)).toBeInTheDocument();
        expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
        expect(
          screen.queryByText(`テスト${committedTitle}`),
        ).not.toBeInTheDocument();
        expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  test.each([undefined, "書籍2"])(
    "Reset cancels a pending title edit (committed filter: %s)",
    async (committedTitle) => {
      try {
        const { router } = await renderBookList(
          committedTitle == null
            ? {}
            : { columnFilters: [{ id: "title", value: committedTitle }] },
          testBooks,
          true,
        );
        const input = within(screen.getByTestId("filter-title")).getByRole(
          "textbox",
        );
        fireEvent.change(input, { target: { value: "書籍1" } });
        await act(async () => {
          await vi.advanceTimersByTimeAsync(500);
        });
        expect(input).toHaveValue("書籍1");
        expect(router.state.location.search.columnFilters).toEqual(
          committedTitle == null
            ? undefined
            : [{ id: "title", value: committedTitle }],
        );

        await act(async () => {
          fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));
          await vi.advanceTimersByTimeAsync(0);
        });
        expect(router.state.location.search.columnFilters).toBeUndefined();

        // Cross both the old draft deadline and any debounce caused by Reset.
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2000);
        });
        expect
          .soft(within(screen.getByTestId("filter-title")).getByRole("textbox"))
          .toHaveValue("");
        expect.soft(router.state.location.search.columnFilters).toBeUndefined();
        for (const book of testBooks) {
          expect.soft(screen.queryByText(book.title)).toBeInTheDocument();
        }
      } finally {
        vi.useRealTimers();
      }
    },
  );

  test("external search supersedes a pending title edit", async () => {
    try {
      const { router } = await renderBookList(
        { columnFilters: [{ id: "title", value: "書籍2" }] },
        testBooks,
        true,
      );
      const input = within(screen.getByTestId("filter-title")).getByRole(
        "textbox",
      );
      fireEvent.change(input, { target: { value: "書籍1" } });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(input).toHaveValue("書籍1");
      expect(router.state.location.search.columnFilters).toEqual([
        { id: "title", value: "書籍2" },
      ]);

      await act(async () => {
        await router.navigate({
          to: "/books",
          search: { columnFilters: [{ id: "title", value: "書籍3" }] },
        });
      });
      expect(input).toHaveValue("書籍3");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(input).toHaveValue("書籍3");
      expect(router.state.location.search.columnFilters).toEqual([
        { id: "title", value: "書籍3" },
      ]);
      expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
      expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
      expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
      expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("BookList preset and reset", () => {
  test("preset filter shows only unread owned books", async () => {
    const { router } = await renderBookList();

    await waitFor(() => {
      expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    });

    // fireEvent opens the Mantine Menu reliably in jsdom (user.click fires
    // pointer events that the Menu's internal handler may not catch).
    fireEvent.click(screen.getByRole("button", { name: "Preset filters" }));

    await waitFor(() => {
      expect(
        screen.getByText("Unread owned, order by priority"),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Unread owned, order by priority"));

    await waitFor(() => {
      expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
    });
    expect(screen.queryByText("テスト書籍3")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍4")).not.toBeInTheDocument();
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({
      columnFilters: [
        { id: "read", value: false },
        { id: "owned", value: true },
      ],
      sorting: [{ id: "priority", desc: true }],
    });
    expect(router.state.location.search.pageIndex).toBeUndefined();
  });

  test("reset filter restores all books", async () => {
    await renderBookListWithFakeTimers();

    const titleInput = within(screen.getByTestId("filter-title")).getByRole(
      "textbox",
    );
    await changeStringFilter(titleInput, "書籍1");

    await waitFor(
      () => {
        expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));

    await waitFor(() => {
      expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    });
    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("reset filter clears the title input", async () => {
    await renderBookListWithFakeTimers();

    const titleInput = within(screen.getByTestId("filter-title")).getByRole(
      "textbox",
    );
    await changeStringFilter(titleInput, "書籍1");

    await waitFor(
      () => {
        expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset filter" }));

    await waitFor(() => {
      expect(
        within(screen.getByTestId("filter-title")).getByRole("textbox"),
      ).toHaveValue("");
    });
  });

  test("restores and applies inclusive purchase date range from route search", async () => {
    const { router } = await renderBookList({
      columnFilters: [
        {
          id: "purchaseDate",
          value: { from: "2024-02-10", to: "2024-03-20" },
        },
      ],
    });

    expect(screen.getByLabelText("購入日 From")).toHaveValue("2024-02-10");
    expect(screen.getByLabelText("購入日 To")).toHaveValue("2024-03-20");
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
    expect(screen.queryByText("テスト書籍1")).not.toBeInTheDocument();
    expect(screen.queryByText("テスト書籍2")).not.toBeInTheDocument();
    expect(router.state.location.search.columnFilters).toEqual([
      {
        id: "purchaseDate",
        value: { from: "2024-02-10", to: "2024-03-20" },
      },
    ]);
  });

  test("restores an empty purchase date range without hiding undated books", async () => {
    await renderBookList({
      columnFilters: [{ id: "purchaseDate", value: {} }],
    });

    expect(screen.getByText("テスト書籍1")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍2")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍3")).toBeInTheDocument();
    expect(screen.getByText("テスト書籍4")).toBeInTheDocument();
  });

  test("sorts purchase dates in both directions", async () => {
    const user = userEvent.setup();
    await renderBookList();
    const purchaseDateHeader = screen.getByText("購入日");

    await user.click(purchaseDateHeader);
    await waitFor(() => {
      const rows = screen
        .getAllByRole("row")
        .filter((row) => row.closest("tbody") != null);
      expect(within(rows[0]).getByText("テスト書籍1")).toBeInTheDocument();
    });

    await user.click(purchaseDateHeader);
    await waitFor(() => {
      const rows = screen
        .getAllByRole("row")
        .filter((row) => row.closest("tbody") != null);
      expect(within(rows[0]).getByText("テスト書籍3")).toBeInTheDocument();
    });
  });
});
