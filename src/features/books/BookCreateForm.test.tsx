import { MantineProvider } from "@mantine/core";
import { useForm } from "@mantine/form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { zod4Resolver } from "mantine-form-zod-resolver";
import React from "react";
import { vi } from "vitest";
import { useAuthors } from "../authors/api/useAuthors";
import { BookCreateForm } from "./BookCreateForm";
import { bookFormSchema, BookFormValues } from "./bookFormSchema";
import { useBookLookup } from "./useBookLookup";

vi.mock(import("../authors/api/useAuthors"));
vi.mock(import("./useBookLookup"));
beforeEach(() => {
  vi.mocked(useAuthors, { partial: true }).mockReturnValue({
    data: {
      authors: [
        { id: "1", name: "name1", yomi: "" },
        { id: "2", name: "name2", yomi: "" },
      ],
    },
    isLoading: false,
    error: null,
  });

  vi.mocked(useBookLookup).mockReturnValue({
    state: { status: "idle" },
    search: vi.fn(),
  });
});

beforeAll(() => {
  global.ResizeObserver = class ResizeObserver {
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    observe(): void {}
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    unobserve(): void {}
    // eslint-disable-next-line @typescript-eslint/no-empty-function
    disconnect(): void {}
  };
});

const emptyBook: BookFormValues = {
  title: "",
  authors: [{ id: "c156c887-e162-4777-85c9-ec474a666a87", name: "author1" }],
  isbn: "",
  read: false,
  owned: false,
  priority: 50,
  format: "UNKNOWN",
  store: "UNKNOWN",
  purchaseDate: "",
};

type TestFormProps = { onSubmit: (values: BookFormValues) => void };

const TestForm: React.FC<TestFormProps> = ({ onSubmit }) => {
  const form = useForm({
    initialValues: emptyBook,
    validate: zod4Resolver(bookFormSchema),
  });

  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <BookCreateForm form={form} />
      <button type="submit">送信</button>
    </form>
  );
};

const mockMatchMedia = (): void => {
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
};

const createWrapper = (): React.FC<{ children: React.ReactNode }> => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <QueryClientProvider client={queryClient}>
      <MantineProvider>{children}</MantineProvider>
    </QueryClientProvider>
  );
  return wrapper;
};

describe("BookCreateForm", () => {
  test("renders all form fields", async () => {
    mockMatchMedia();

    const mockSubmit = vi.fn<(values: BookFormValues) => void>();
    const { findByRole } = render(<TestForm onSubmit={mockSubmit} />, {
      wrapper: createWrapper(),
    });

    expect(await findByRole("textbox", { name: "書名" })).toBeInTheDocument();
    expect(await findByRole("textbox", { name: "ISBN" })).toBeInTheDocument();
    expect(screen.getByLabelText("購入日")).toBeInTheDocument();
    expect(await findByRole("checkbox", { name: "既読" })).toBeInTheDocument();
    expect(await findByRole("checkbox", { name: "所有" })).toBeInTheDocument();
    expect(
      await findByRole("button", { name: "検索して自動入力" }),
    ).toBeInTheDocument();
  });

  test("shows title error when submitted empty", async () => {
    mockMatchMedia();

    const mockSubmit = vi.fn<(values: BookFormValues) => void>();
    render(<TestForm onSubmit={mockSubmit} />, { wrapper: createWrapper() });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "送信" }));

    expect(mockSubmit).not.toHaveBeenCalled();
    expect(screen.getByText(/too small/i)).toBeInTheDocument();
  });

  test("submits with entered title", async () => {
    mockMatchMedia();

    const mockSubmit = vi.fn<(values: BookFormValues) => void>();
    const { getByRole, findByRole } = render(
      <TestForm onSubmit={mockSubmit} />,
      { wrapper: createWrapper() },
    );

    const user = userEvent.setup();
    const titleInput = await findByRole("textbox", { name: "書名" });
    await user.type(titleInput, "valid title");

    await user.click(getByRole("button", { name: "送信" }));

    expect(mockSubmit).toHaveBeenCalledTimes(1);
    expect(mockSubmit.mock.calls[0][0]).toEqual({
      ...emptyBook,
      title: "valid title",
    });
  });

  test("submits an optional purchase date", async () => {
    mockMatchMedia();
    const mockSubmit = vi.fn<(values: BookFormValues) => void>();
    render(<TestForm onSubmit={mockSubmit} />, { wrapper: createWrapper() });
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "書名" }), "book");
    await user.type(screen.getByLabelText("購入日"), "2024-05-01");
    await user.click(screen.getByRole("button", { name: "送信" }));
    expect(mockSubmit.mock.calls[0]?.[0].purchaseDate).toBe("2024-05-01");
  });
});

test("autofill submits normalized unique authors and reuses existing IDs", async () => {
  mockMatchMedia();
  vi.mocked(useAuthors, { partial: true }).mockReturnValue({
    data: { authors: [{ id: "existing", name: "Alice Smith", yomi: "" }] },
    isLoading: false,
    error: null,
  });
  vi.mocked(useBookLookup).mockReturnValue({
    state: {
      status: "success",
      results: [
        {
          title: "Autofilled book",
          isbn: "9784065362433",
          publisher: "Publisher",
          authorNames: [
            "  ALICE   SMITH ",
            "alicesmith",
            " ",
            " New   Author ",
            "new author",
            "\t",
          ],
        },
      ],
    },
    search: vi.fn(),
  });
  const onSubmit = vi.fn<(values: BookFormValues) => void>();
  render(<TestForm onSubmit={onSubmit} />, { wrapper: createWrapper() });
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "検索して自動入力" }));
  const dialog = await screen.findByRole("dialog", { name: "書籍を検索" });
  await user.click(within(dialog).getByRole("button", { name: "選択" }));
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  await user.click(screen.getByRole("button", { name: "送信" }));
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit.mock.calls[0][0]).toEqual({
    ...emptyBook,
    title: "Autofilled book",
    isbn: "9784065362433",
    authors: [
      expect.objectContaining({ id: "existing", name: "Alice Smith" }),
      { id: "__pending__:newauthor", name: "new author" },
    ],
  });
});
