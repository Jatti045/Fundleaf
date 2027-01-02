import FundleafLoader from "@/components/brand/FundleafLoader";
/**
 * TransactionScreen integration tests.
 *
 * Verifies the refactored screen still composes and wires everything:
 * header + ledger + rows render, empty state, search triggers a debounced
 * fetch, the create/edit modals open, delete shows the confirmation, and
 * pull-to-refresh refreshes transactions + budgets.
 *
 * Data flows through the mocked API modules behind the RTK Query endpoints
 * (the old transaction slice seeding is gone).
 */

/// <reference types="jest" />

import React from "react";
import renderer from "react-test-renderer";
import { Provider } from "react-redux";
import { configureTestStore as configureStore } from "@/testUtils/configureTestStore";
import { registerRendererCleanup } from "@/testUtils/rendererCleanup";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AlertProvider } from "@/utils/themedAlert";
import transactionApi from "@/api/transaction";
import budgetApi from "@/api/budget";
import financialSummaryApi from "@/api/financialSummary";
import TransactionScreen from "@/app/(tabs)/transaction";
import TransactionHeader from "@/components/transaction/TransactionHeader";
import FundleafSheet from "@/components/sheets/FundleafSheet";
import apiClient from "@/config/apiClient";
import { sessionGeneration } from "@/utils/session";
import * as currencyConverter from "@/utils/currencyConverter";
import userReducer from "@/store/slices/userSlice";
import calendarReducer, { setMonthYear } from "@/store/slices/calendarSlice";
import plaidReducer from "@/store/slices/plaidSlice";
import themeReducer from "@/store/slices/themeSlice";
import api from "@/store/api/apiSlice";
import {
  SectionList,
  Text,
  TextInput,
  TouchableOpacity,
} from "react-native";
import { TransactionType } from "@/types/transaction/types";
import type { TransactionItem } from "@/types/transaction/types";

const textMock = Text as unknown as jest.Mock;
const textInputMock = TextInput as unknown as jest.Mock;
const touchableOpacityMock = TouchableOpacity as unknown as jest.Mock;

jest.mock("expo-router", () => ({ router: { navigate: jest.fn() } }));

jest.mock("@/api/transaction", () => ({
  __esModule: true,
  default: {
    fetchAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("@/api/budget", () => ({
  __esModule: true,
  default: {
    fetchAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("@/api/financialSummary", () => ({
  __esModule: true,
  default: { fetchSummary: jest.fn() },
}));

const mockedTxFetch = transactionApi.fetchAll as jest.Mock;
const mockedBudgetFetch = budgetApi.fetchAll as jest.Mock;
const trackStore = registerRendererCleanup();

const makeTx = (overrides: Partial<TransactionItem> = {}): TransactionItem => ({
  id: "t-1",
  name: "Coffee",
  amount: 10,
  date: "2026-02-10T09:00:00.000Z",
  category: "Food",
  baseCurrency: "USD",
  type: TransactionType.EXPENSE,
  ...overrides,
});

const txEnvelope = (items: TransactionItem[], page = 1, totalPages = 1) => ({
  success: true,
  message: "ok",
  data: {
    transaction: items,
    pagination: {
      currentPage: page,
      totalPages,
      totalCount: items.length * totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
      limit: 20,
    },
  },
});

function makeStore() {
  return configureStore({
    reducer: {
      user: userReducer,
      calendar: calendarReducer,
      theme: themeReducer,
      plaid: plaidReducer,
      [api.reducerPath]: api.reducer,
    },
    middleware: (gDM) => gDM().concat(api.middleware),
  });
}

async function setup(options?: { transactions?: TransactionItem[]; totalPages?: number }) {
  // Mounting the screen subscribes to getTransactions/getBudgets; the mocked
  // API modules deliver the seed data (replaces old slice dispatches).
  mockedTxFetch.mockResolvedValue(txEnvelope(options?.transactions ?? [], 1, options?.totalPages));

  const store = trackStore(makeStore());
  store.dispatch(setMonthYear({ month: 1, year: 2026 }));

  let tree!: renderer.ReactTestRenderer;
  renderer.act(() => {
    tree = renderer.create(
      <Provider store={store}>
        <AlertProvider>
          <TransactionScreen />
        </AlertProvider>
      </Provider>,
    );
  });

  await renderer.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  // Wait for the seeded getTransactions response to land, then for the
  // display-amount render pass that turns it into rows/empty state (one
  // extra effect cycle — polling the store alone races this under load).
  await until(() => txSettled(store));
  const firstSeed = options?.transactions?.[0];
  await until(() =>
    firstSeed
      ? renderedText(String(firstSeed.name ?? ""))
      : renderedText("No transactions match filters."),
  );
  await renderer.act(async () => {
    await flush();
  });

  return { tree, store };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Resolves on demand, with a safety timeout so an unresolved gate can never
 * wedge the suite.
 */
function gatedResponse(value: any, safetyMs = 500) {
  let resolveNow!: (v: any) => void;
  const timer = setTimeout(() => resolveNow(value), safetyMs);
  const promise = new Promise<any>((res) => {
    resolveNow = (v: any) => {
      clearTimeout(timer);
      res(v);
    };
  });
  return { promise, resolve: resolveNow };
}

/** Repeatedly act-flushes until the predicate holds (RTKQ fulfillment is async). */
async function until(pred: () => boolean, tries = 300) {
  for (let i = 0; i < tries; i++) {
    let ok = false;
    await renderer.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      ok = pred();
    });
    if (ok) return;
  }
  throw new Error("timed out waiting for expected store state");
}

const txSettled = (store: { getState(): unknown }) => {
  const list = Object.values((store.getState() as any).api.queries).filter(
    (q: any) => q.endpointName === "getTransactions",
  ) as any[];
  return list.length > 0 && list.every((q) => q.status === "fulfilled");
};

function lastProps(
  mock: jest.Mock,
  matcher: (props: Record<string, unknown>) => boolean,
): Record<string, any> | undefined {
  const calls = mock.mock.calls;
  for (let i = calls.length - 1; i >= 0; i--) {
    const props = calls[i]?.[0];
    if (props && matcher(props)) return props;
  }
  return undefined;
}

function renderedText(matches: string) {
  return textMock.mock.calls.some((call) => {
    const children = call[0]?.children;
    const text = Array.isArray(children)
      ? children.join("")
      : String(children ?? "");
    return text.includes(matches);
  });
}

const searchInput = () =>
  lastProps(
    textInputMock,
    (props) => props.accessibilityLabel === "Search transactions",
  );

const refreshControlProps = () => {
  const sectionListProps = (SectionList as unknown as jest.Mock).mock.calls.at(
    -1,
  )?.[0];
  return sectionListProps?.refreshControl?.props as
    | { onRefresh: () => void; refreshing: boolean }
    | undefined;
};

const transactionRow = () =>
  lastProps(
    touchableOpacityMock,
    (props) =>
      typeof props.accessibilityLabel === "string" &&
      props.accessibilityLabel.includes("Food") &&
      props.accessibilityLabel.includes("$10.00"),
  );

beforeEach(async () => {
  await AsyncStorage.clear();
  mockedTxFetch.mockReset();
  mockedBudgetFetch.mockReset();
  mockedTxFetch.mockResolvedValue(txEnvelope([]));
  mockedBudgetFetch.mockResolvedValue({ success: true, data: [] });
  (financialSummaryApi.fetchSummary as jest.Mock).mockResolvedValue({
    success: true,
    data: {
      totalAmount: 0,
      monthlyIncome: 0,
      actualIncome: 0,
      expectedIncome: 0,
    },
  });
  textMock.mockClear();
  textInputMock.mockClear();
  touchableOpacityMock.mockClear();
});

describe("Transactions → Review imports", () => {
  const importedExpense = {
    id: "import-1",
    revision: "revision-1",
    date: "2026-02-12",
    name: "Synthetic market purchase",
    category: "Other",
    amount: 18,
    currency: "USD",
    budget: null,
    budgetId: null,
  };
  let tree: renderer.ReactTestRenderer;

  const reviewSheet = () =>
    tree.root.findAllByType(FundleafSheet).find(
      (sheet) => sheet.props.title === "Review imports",
    )!;
  const actions = () => reviewSheet().findAllByType(TouchableOpacity);
  const retry = () => actions().find(
    (button) => button.props.accessibilityLabel === "Retry loading imports",
  );
  const actionWithText = (
    buttons: renderer.ReactTestInstance[],
    label: string,
  ) => buttons.find((button) => button.findAllByType(Text).some(
    (text) => text.props.children === label,
  ))!;
  const checkboxFor = (label: string) => actions().find((button) =>
    button.props.accessibilityRole === "checkbox" &&
    button.findAllByType(Text).some((text) =>
      React.Children.toArray(text.props.children).join("").includes(label),
    ),
  )!;
  const shows = (label: string) => reviewSheet().findAllByType(Text).some(
    (text) => String(text.props.children).includes(label),
  );
  const press = async (button: renderer.ReactTestInstance) => {
    await renderer.act(async () => { button.props.onPress(); });
  };
  const openReview = async () => {
    ({ tree } = await setup());
    await press(actionWithText(tree.root.findAllByType(TouchableOpacity), "Review imports"));
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("retries failed reads in the same sheet and shows selectable imports", async () => {
    const get = jest.spyOn(apiClient, "get")
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("still offline"));
    const post = jest.spyOn(apiClient, "post").mockRejectedValue(new Error("unexpected write"));
    await openReview();
    const sheet = reviewSheet();
    expect(shows("Could not load imports.")).toBe(true);
    expect(shows("No eligible imports")).toBe(false);
    expect(retry()?.props.accessibilityRole).toBe("button");

    await press(retry()!);
    expect(shows("Could not load imports.")).toBe(true);
    const recovered = gatedResponse({ data: [importedExpense] });
    get.mockReturnValueOnce(recovered.promise);
    await press(retry()!);
    expect(shows("Working…")).toBe(true);
    expect(retry()).toBeUndefined();
    expect(shows("Could not load imports.")).toBe(false);
    expect(get).toHaveBeenCalledTimes(3);
    for (const [url, config] of get.mock.calls) {
      expect(url).toBe("/transactions/review");
      expect(config).toMatchObject({
        params: { month: "2026-02-01" },
        expectedSessionGeneration: sessionGeneration(),
        signal: expect.any(AbortSignal),
      });
    }

    await renderer.act(async () => { recovered.resolve({ data: [importedExpense] }); });
    expect(reviewSheet()).toBe(sheet);
    const checkbox = checkboxFor(importedExpense.name);
    await press(checkbox);
    expect(checkbox.props.accessibilityState.checked).toBe(true);
    expect(shows("Working…")).toBe(false);
    expect(retry()).toBeUndefined();
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the normal empty state when a retry returns no imports", async () => {
    jest.spyOn(apiClient, "get")
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ data: [] });
    await openReview();
    await press(retry()!);
    expect(shows("No eligible imports for this month.")).toBe(true);
    expect(retry()).toBeUndefined();
  });

  it("keeps the reopen instruction for an unconfirmed categorization write", async () => {
    mockedBudgetFetch.mockResolvedValue({
      success: true, data: [{ id: "budget-1", category: "Groceries", limit: 50 }],
    });
    const get = jest.spyOn(apiClient, "get").mockResolvedValueOnce({ data: [importedExpense] });
    const post = jest.spyOn(apiClient, "post").mockRejectedValueOnce(new Error("offline"));
    await openReview();
    await press(checkboxFor(importedExpense.name));
    await press(checkboxFor("Groceries"));
    await press(actionWithText(actions(), "Apply selected changes"));
    expect(shows("Could not confirm changes. Close and reopen")).toBe(true);
    expect(retry()).toBeUndefined();
    expect(get).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("TransactionScreen", () => {
  it.each([
    { scope: "the unfiltered month", searchQuery: "" },
    { scope: "the active search", searchQuery: "Market" },
  ])("retries an older page in $scope without discarding loaded rows", async ({ searchQuery }) => {
    const firstPage = [makeTx({ id: "1", name: "Market apples" })];
    const { tree } = await setup({ transactions: searchQuery ? [makeTx()] : firstPage, totalPages: 3 });
    const lastPageResponse = txEnvelope([
      makeTx({ id: "3", name: "Market bread" }),
    ], 3, 3);
    if (searchQuery) {
      mockedTxFetch.mockClear();
      mockedTxFetch.mockResolvedValueOnce(txEnvelope(firstPage, 1, 3));
    }
    mockedTxFetch
      .mockResolvedValueOnce(txEnvelope([makeTx({ id: "2", name: "Market pears" })], 2, 3))
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("still offline"));

    const action = (label: string) => tree.root.findAllByType(TouchableOpacity)
      .find((button) => button.props.accessibilityLabel === label);
    const shows = (label: string) => tree.root.findAllByType(Text)
      .some((node) => React.Children.toArray(node.props.children).join("") === label);
    const press = async (label: string) => {
      const button = action(label);
      expect(button?.props.accessibilityRole).toBe("button");
      await renderer.act(async () => { button!.props.onPress(); });
    };
    const more = "Load more transactions";
    const retry = "Retry loading more transactions";

    if (searchQuery) renderer.act(() => { searchInput()!.onChangeText(searchQuery); });
    await until(() => shows("Market apples") && Boolean(action(more)));
    await press(more);
    await until(() => shows("Market pears"));
    await press(more);
    await until(() => shows("Could not load transactions.") || shows("Could not load more transactions."));
    expect(shows("Could not load more transactions.")).toBe(true);
    expect(shows("Market apples")).toBe(true);
    expect(shows("Market pears")).toBe(true);

    await press(retry);
    await until(() => Boolean(action(retry)) && mockedTxFetch.mock.calls.length === 4);
    const lastPage = gatedResponse(lastPageResponse);
    mockedTxFetch.mockReturnValueOnce(lastPage.promise);
    await press(retry);
    await until(() => shows("Loading more..."));
    expect(action(retry)).toBeUndefined();
    expect(shows("Market apples")).toBe(true);
    expect(shows("Market pears")).toBe(true);
    await renderer.act(async () => {
      lastPage.resolve(lastPageResponse);
    });
    await until(() => shows("Market bread"));
    expect(action(retry)).toBeUndefined();
    expect(shows("Could not load more transactions.")).toBe(false);
    expect(shows("Market apples")).toBe(true);
    expect(shows("Market pears")).toBe(true);
    expect(mockedTxFetch.mock.calls.map(([args]) => args)).toEqual(
      [1, 2, 3, 3, 3].map((page) =>
        expect.objectContaining({
          currentMonth: 1, currentYear: 2026, searchQuery, page,
        }),
      ),
    );

    mockedTxFetch.mockResolvedValueOnce(txEnvelope(firstPage, 1, 3));
    await renderer.act(async () => { await refreshControlProps()!.onRefresh(); });
    await until(() => shows("Market apples") && !shows("Market pears") && !shows("Market bread"));
    expect(mockedTxFetch).toHaveBeenLastCalledWith(expect.objectContaining({
      currentMonth: 1, currentYear: 2026, searchQuery, page: 1,
    }));
  });

  it.each([2, 3])("offers general recovery when revalidating page two of %i fails", async (totalPages) => {
    const firstPage = [makeTx({ id: "1", name: "Market apples" })];
    const { tree, store } = await setup({ transactions: firstPage, totalPages });
    const action = (label: string) => tree.root.findAllByType(TouchableOpacity)
      .find((button) => button.props.accessibilityLabel === label);
    const shows = (label: string) => tree.root.findAllByType(Text)
      .some((node) => React.Children.toArray(node.props.children).join("") === label);

    mockedTxFetch.mockResolvedValueOnce(txEnvelope([
      makeTx({ id: "2", name: "Market pears" }),
    ], 2, totalPages));
    await renderer.act(async () => { action("Load more transactions")!.props.onPress(); });
    await until(() => shows("Market pears"));

    mockedTxFetch.mockRejectedValueOnce(new Error("offline"));
    await renderer.act(async () => { store.dispatch(api.util.invalidateTags(["Transactions"])); });
    await until(() => Boolean(action("Retry transactions")));
    expect(mockedTxFetch).toHaveBeenCalledTimes(3);
    expect(mockedTxFetch).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(action("Retry loading more transactions")).toBeUndefined();
    expect(action("Retry transactions")?.props.accessibilityRole).toBe("button");
    expect(shows("Market apples")).toBe(true);
    expect(shows("Market pears")).toBe(true);

    mockedTxFetch.mockResolvedValueOnce(txEnvelope(firstPage, 1, totalPages));
    await renderer.act(async () => { action("Retry transactions")!.props.onPress(); });
    await until(() => shows("Market apples") && !shows("Market pears"));
    expect(mockedTxFetch).toHaveBeenCalledTimes(4);
    expect(mockedTxFetch).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
    expect(action("Retry transactions")).toBeUndefined();
  });

  it("keeps cached rows after refresh failure and retries the existing feed", async () => {
    await setup({ transactions: [makeTx({ name: "Coffee" })] });
    mockedTxFetch.mockRejectedValue(new Error("offline"));
    await renderer.act(async () => {
      await refreshControlProps()!.onRefresh();
      await flush();
    });
    await until(() => renderedText("Could not load transactions."));
    expect(renderedText("Coffee")).toBe(true);
    mockedTxFetch.mockResolvedValue(
      txEnvelope([makeTx({ name: "Restored transaction" })]),
    );
    await renderer.act(async () => {
      lastProps(
        touchableOpacityMock,
        (props) => props.accessibilityLabel === "Retry transactions",
      )!.onPress();
      await flush();
    });
    await until(() => renderedText("Restored transaction"));
  });

  it("renders the title, ledger, and transaction rows", async () => {
    await setup({
      transactions: [makeTx({ id: "a", category: "Food", amount: 10 })],
    });

    expect(renderedText("Transactions")).toBe(true);
    expect(renderedText("Reporting currency")).toBe(true);
    expect(renderedText("Coffee")).toBe(true); // row name
  });

  it.each(["All chip", "category sheet"])(
    "preserves the amount range when clearing the category from the %s",
    async (control) => {
      const { tree } = await setup({ transactions: [makeTx()] });
      const button = (label: string) =>
        tree.root.findAllByType(TouchableOpacity)
          .find((node) => node.props.accessibilityLabel === label);
      const input = (label: string) =>
        tree.root.findAllByType(TextInput)
          .find((node) => node.props.accessibilityLabel === label);
      const press = async (label: string) => {
        await renderer.act(async () => { button(label)!.props.onPress(); });
      };
      const ledgerScope = {
        currentMonth: 1,
        currentYear: 2026,
        page: 1,
        searchQuery: "Coffee",
      };

      await press("Amount filters");
      await renderer.act(async () => {
        input("Search transactions")!.props.onChangeText("Coffee");
        input("Minimum amount")!.props.onChangeText("5");
        input("Maximum amount")!.props.onChangeText("20");
      });
      await press("More category filters");
      await until(() => Boolean(button("Select Food")));
      await press("Select Food");
      await until(() => mockedTxFetch.mock.calls.some(([args]) =>
        args.category === "food" && args.searchQuery === "Coffee",
      ));
      expect(mockedTxFetch).toHaveBeenLastCalledWith(expect.objectContaining({
        ...ledgerScope,
        category: "food",
        minAmount: 5,
        maxAmount: 20,
      }));

      if (control === "category sheet") await press("More category filters");
      mockedTxFetch.mockClear();
      await press(control === "All chip" ? "All categories" : "Select All Categories");

      expect(input("Minimum amount")?.props.value).toBe("5");
      expect(input("Maximum amount")?.props.value).toBe("20");
      expect(button("More category filters")?.props.accessibilityState.expanded).toBe(false);
      expect(button("All categories")?.props.accessibilityState.selected).toBe(true);
      expect(mockedTxFetch).toHaveBeenLastCalledWith(expect.objectContaining({
        ...ledgerScope,
        category: null,
        minAmount: 5,
        maxAmount: 20,
      }));

      await press("Filter by Income");
      await press("Clear filters");

      expect(input("Minimum amount")?.props.value).toBe("");
      expect(input("Maximum amount")?.props.value).toBe("");
      expect(button("All categories")?.props.accessibilityState.selected).toBe(true);
      expect(button("Clear filters")).toBeUndefined();
      expect(mockedTxFetch).toHaveBeenLastCalledWith(expect.objectContaining({
        ...ledgerScope,
        category: null,
        minAmount: null,
        maxAmount: null,
      }));
      expect(mockedTxFetch.mock.lastCall?.[0].ledgerKind).toBeUndefined();
    },
  );

  it("shows the empty state when nothing matches", async () => {
    await setup({ transactions: [] });

    expect(renderedText("No transactions match filters.")).toBe(true);
  });

  it("opens the create modal via the floating action button", async () => {
    await setup({ transactions: [makeTx()] });

    const fab = lastProps(
      touchableOpacityMock,
      (props) => props.accessibilityLabel === "New Transaction",
    );
    renderer.act(() => {
      fab!.onPress();
    });

    expect(renderedText("Add New Transaction")).toBe(true);
  });

  describe("creating a manual transaction", () => {
    const create = transactionApi.create as jest.Mock;

    beforeEach(() => {
      create.mockReset();
      create.mockResolvedValue({ success: true, data: {} });
    });

    async function enterIncome(amount: string) {
      const { tree } = await setup();
      const button = (label: string) =>
        tree.root.findAllByType(TouchableOpacity).find(
          (node) => node.props.accessibilityLabel === label,
        );
      const field = (label: string) =>
        tree.root.findAllByType(TextInput).find(
          (node) => node.props.accessibilityLabel === label,
        );

      await renderer.act(async () => button("New Transaction")!.props.onPress());
      await renderer.act(async () => button("Income transaction")!.props.onPress());
      await renderer.act(async () => {
        field("Transaction name")!.props.onChangeText("Synthetic income");
        field("Transaction amount")!.props.onChangeText(amount);
      });
      await renderer.act(async () => button("Save Transaction")!.props.onPress());
      return () => field("Transaction amount")?.props.value;
    }

    it.each(["0x20", "1e2", "0.001"])(
      "keeps the draft and avoids a create request for %s",
      async (amount) => {
        const draftAmount = await enterIncome(amount);

        expect(create).not.toHaveBeenCalled();
        expect(renderedText("Invalid Amount")).toBe(true);
        expect(draftAmount()).toBe(amount);
      },
    );

    it.each([
      [".01", 0.01],
      [" +29.50 ", 29.5],
      ["1000000", 1000000],
    ])("submits the decimal input %s as %s", async (input, amount) => {
      await enterIncome(input);

      expect(create).toHaveBeenCalledTimes(1);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Synthetic income",
          type: TransactionType.INCOME,
          amount,
          originalAmount: amount,
        }),
      );
    });
  });

  it("opens the edit modal when a row is pressed", async () => {
    await setup({ transactions: [makeTx()] });

    renderer.act(() => {
      transactionRow()!.onPress();
    });

    expect(renderedText("Edit Transaction")).toBe(true);
  });

  describe("editing an expense credit", () => {
    const update = transactionApi.update as jest.Mock;
    let exchangeRate: jest.SpiedFunction<typeof currencyConverter.getExchangeRate>;

    beforeEach(() => {
      update.mockReset();
      update.mockResolvedValue({ success: true, data: {} });
      exchangeRate = jest.spyOn(currencyConverter, "getExchangeRate").mockResolvedValue(2);
    });

    afterEach(() => exchangeRate.mockRestore());

    async function openRefund(snapshot: Partial<TransactionItem> = {}) {
      const { tree } = await setup({
        transactions: [makeTx({ name: "Synthetic refund", amount: -32, ...snapshot })],
      });
      const control = (label: string) =>
        tree.root.findAllByType(TouchableOpacity).find(
          (node) => node.props.accessibilityLabel?.startsWith(label),
        );
      const field = (label: string) =>
        tree.root.findAllByType(TextInput).find(
          (node) => node.props.accessibilityLabel === label,
        )!;

      await renderer.act(async () => control("Synthetic refund, ")!.props.onPress());
      return {
        control,
        field,
        save: () => renderer.act(async () => control("Update Transaction")!.props.onPress()),
      };
    }

    it("sends no mutation for an untouched legacy credit", async () => {
      const { save } = await openRefund();
      await save();

      expect(update).not.toHaveBeenCalled();
      expect(renderedText("No changes detected")).toBe(true);
    });

    it.each([
      { kind: "legacy", snapshot: {}, displayedAmount: "32" },
      {
        kind: "foreign currency",
        snapshot: { originalAmount: 27, originalCurrency: "EUR" },
        displayedAmount: "27",
      },
    ])("preserves the valuation when renaming a $kind credit", async ({ snapshot, displayedAmount }) => {
      const { control, field, save } = await openRefund(snapshot);
      expect(field("Transaction amount").props.value).toBe(displayedAmount);
      const offersIncome = Boolean(control("Income transaction"));

      await renderer.act(async () =>
        field("Transaction name").props.onChangeText("Renamed synthetic refund"),
      );
      await save();
      expect(update).toHaveBeenCalledTimes(1);
      expect(update).toHaveBeenCalledWith("t-1", { name: "Renamed synthetic refund" });
      expect(renderedText("Expense credit")).toBe(true);
      expect(offersIncome).toBe(false);
    });

    it("sends positive input amounts for the API to apply as a credit", async () => {
      const { field, save } = await openRefund();
      await renderer.act(async () => field("Transaction amount").props.onChangeText("29.50"));
      await save();
      expect(update).toHaveBeenCalledWith("t-1", {
        amount: 29.5,
        originalAmount: 29.5,
        originalCurrency: "USD",
        baseCurrency: "USD",
      });
    });

    it("preserves an out-of-range saved amount when renaming", async () => {
      const { field, save } = await openRefund({ amount: -1000001 });
      await renderer.act(async () =>
        field("Transaction name").props.onChangeText("Renamed synthetic refund"),
      );
      await save();

      expect(update).toHaveBeenCalledWith("t-1", { name: "Renamed synthetic refund" });
    });

    it.each(["abc", "-2", "0", "0.001", "1000001", "0x21", "1e2", "0x20"])(
      "keeps the editor open for invalid replacement amount %s",
      async (amount) => {
        const { control, field, save } = await openRefund();
        await renderer.act(async () => field("Transaction amount").props.onChangeText(amount));
        await save();

        expect(update).not.toHaveBeenCalled();
        expect(control("Update Transaction")).toBeDefined();
        expect(renderedText("Invalid Amount")).toBe(true);
      },
    );
  });

  describe("net spending preview", () => {
    beforeEach(() => {
      (financialSummaryApi.fetchSummary as jest.Mock).mockResolvedValue({
        success: true,
        data: { totalAmount: 100, monthlyIncome: 200, actualIncome: 0, expectedIncome: 200 },
      });
      (transactionApi.create as jest.Mock).mockClear();
      (transactionApi.update as jest.Mock).mockClear();
    });

    afterEach(() => {
      expect(transactionApi.create).not.toHaveBeenCalled();
      expect(transactionApi.update).not.toHaveBeenCalled();
    });

    const row = (tree: renderer.ReactTestRenderer) =>
      tree.root.findAllByType(TouchableOpacity).find(
        (button) => button.props.accessibilityLabel?.startsWith("Coffee, "),
      )!;
    const button = (tree: renderer.ReactTestRenderer, label: string) =>
      tree.root.findAllByType(TouchableOpacity).find(
        (control) => control.props.accessibilityLabel === label,
      )!;
    const press = async (control: renderer.ReactTestInstance) => {
      await renderer.act(async () => control.props.onPress());
    };
    const enterAmount = async (tree: renderer.ReactTestRenderer, amount: string) => {
      const input = tree.root.findAllByType(TextInput).find(
        (control) => control.props.accessibilityLabel === "Transaction amount",
      )!;
      await renderer.act(async () => input.props.onChangeText(amount));
    };
    const sheetText = (tree: renderer.ReactTestRenderer) =>
      tree.root.findAllByType(FundleafSheet).find(
        (sheet) => ["Edit Transaction", "Add New Transaction"].includes(sheet.props.title),
      )!.findAllByType(Text).map(
        (node) => React.Children.toArray(node.props.children).join(""),
      ).join("\n");

    it("replaces the existing purchase amount in spending, percent and remaining income", async () => {
      const { tree } = await setup({ transactions: [makeTx({ amount: 50 })] });
      await press(row(tree));
      expect(sheetText(tree)).toContain("$100.00 spent of $200.00 (50.0%)");
      expect(sheetText(tree)).toContain("Remaining: $100.00");

      await enterAmount(tree, "65");
      expect(sheetText(tree)).toContain("$115.00 spent of $200.00 (57.5%)");
      expect(sheetText(tree)).toContain("Remaining: $85.00");
    });

    it("uses the saved conversion until the original amount changes", async () => {
      const rate = jest.spyOn(currencyConverter, "getExchangeRate").mockResolvedValue(2);
      try {
        const { tree } = await setup({
          transactions: [makeTx({ amount: 50, originalAmount: 40, originalCurrency: "EUR" })],
        });
        await press(row(tree));
        await until(() => sheetText(tree).includes("rate: 2.0000"));
        expect(sheetText(tree)).toContain("$100.00 spent of $200.00 (50.0%)");

        const pendingRate = gatedResponse(2);
        rate.mockReturnValueOnce(pendingRate.promise);
        await enterAmount(tree, "45");
        expect(sheetText(tree)).not.toContain("spent of");
        pendingRate.resolve(2);
        await until(() => sheetText(tree).includes("$140.00 spent of $200.00 (70.0%)"));

        rate.mockRejectedValueOnce(new Error("rate unavailable"));
        await enterAmount(tree, "60");
        await until(() => sheetText(tree).includes("Unable to fetch rate"));
        expect(sheetText(tree)).not.toContain("spent of");
      } finally {
        rate.mockRestore();
      }
    });

    it("only adds a prior-month expense after its date enters the selected UTC month", async () => {
      const { tree } = await setup({
        transactions: [makeTx({ amount: 50, date: "2026-02-01T00:30:00+01:00" })],
      });
      await press(row(tree));
      expect(sheetText(tree)).not.toContain("spent of");

      await press(button(tree, "Next day"));
      expect(sheetText(tree)).toContain("$150.00 spent of $200.00 (75.0%)");
    });

    it.each([
      ["a transfer", { amount: 50, isTransfer: true }],
      ["an expense credit", { amount: -50 }],
    ])("does not show a numerical purchase projection for %s", async (_label, overrides) => {
      const { tree } = await setup({ transactions: [makeTx(overrides)] });
      await press(row(tree));
      expect(sheetText(tree)).not.toContain("spent of");
    });

    it("adds a new expense to this month's existing spending", async () => {
      const { tree } = await setup();
      await press(button(tree, "New Transaction"));
      await enterAmount(tree, "50");
      expect(sheetText(tree)).toContain("$150.00 spent of $200.00 (75.0%)");
    });

    it("does not subtract previously saved income when previewing it as an expense", async () => {
      const { tree } = await setup({
        transactions: [makeTx({ amount: 50, type: TransactionType.INCOME })],
      });
      await press(row(tree));
      await press(button(tree, "Expense transaction"));
      expect(sheetText(tree)).toContain("$150.00 spent of $200.00 (75.0%)");
    });
  });

  it("shows the delete confirmation on long-press", async () => {
    await setup({ transactions: [makeTx()] });

    renderer.act(() => {
      transactionRow()!.onLongPress();
    });

    expect(renderedText("Delete Transaction")).toBe(true);
  });

  it("triggers a debounced search fetch when typing", async () => {
    await setup({ transactions: [makeTx()] });
    mockedTxFetch.mockClear();

    jest.useFakeTimers();
    try {
      renderer.act(() => {
        searchInput()!.onChangeText("cof");
      });
      await renderer.act(async () => {
        jest.advanceTimersByTime(400);
      });

      expect(mockedTxFetch).toHaveBeenCalledWith(
        expect.objectContaining({ searchQuery: "cof" }),
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("refreshes transactions and budgets on pull-to-refresh", async () => {
    await setup({ transactions: [makeTx()] });
    mockedTxFetch.mockClear();
    mockedBudgetFetch.mockClear();

    const refresh = refreshControlProps();
    expect(refresh).toBeDefined();

    await renderer.act(async () => {
      await refresh!.onRefresh();
      await flush();
    });

    expect(mockedTxFetch).toHaveBeenCalledTimes(1);
    expect(mockedBudgetFetch).toHaveBeenCalledTimes(1);
  });

  it("uses the standard initial loader and never shows the Filtering overlay", async () => {
    mockedBudgetFetch.mockResolvedValue({
      success: true,
      data: [{ id: "b-1", category: "Food" }],
    });
    const gate = gatedResponse(
      txEnvelope([makeTx({ id: "t1", name: "Coffee", category: "Food" })]),
    );
    mockedTxFetch.mockReturnValue(gate.promise);

    const store = makeStore();
    store.dispatch(setMonthYear({ month: 1, year: 2026 }));
    const element = (
      <Provider store={store}>
        <AlertProvider>
          <TransactionScreen />
        </AlertProvider>
      </Provider>
    );
    let tree!: renderer.ReactTestRenderer;
    renderer.act(() => {
      tree = renderer.create(element);
    });

    // No data yet: the existing standard loader renders, and no
    // "Filtering transactions…" overlay is ever mounted.
    expect(renderedText("Filtering transactions…")).toBe(false);
    expect(tree.root.findAllByType(FundleafLoader).length).toBeGreaterThan(0);

    renderer.act(() => {
      gate.resolve(
        txEnvelope([makeTx({ id: "t1", name: "Coffee", category: "Food" })]),
      );
    });
    await until(() => renderedText("Coffee"));
    expect(renderedText("Filtering transactions…")).toBe(false);

    // Drive All → Category → All through the real header; every transition
    // settles and the overlay never appears.
    const header = tree.root.findByType(TransactionHeader);
    await renderer.act(async () => {
      header.props.onFilterCategoryChange("b-1");
      await flush();
    });
    await until(() => txSettled(store));
    expect(renderedText("Filtering transactions…")).toBe(false);

    await renderer.act(async () => {
      header.props.onFilterCategoryChange("all");
      await flush();
    });
    await until(() => txSettled(store));
    expect(renderedText("Coffee")).toBe(true);
    expect(renderedText("Filtering transactions…")).toBe(false);

    // Settled: no lingering spinner anywhere in the tree.
    expect(tree.root.findAllByType(FundleafLoader).length).toBe(0);
  });

  it("toggles All → Category → All repeatedly without getting stuck", async () => {
    mockedBudgetFetch.mockResolvedValue({
      success: true,
      data: [{ id: "b-1", category: "Food" }],
    });
    const { tree } = await setup({
      transactions: [makeTx({ id: "t1", name: "Coffee", category: "Food" })],
    });
    // Category fetches return only the budgeted row; the All entry stays
    // cached and is served without a network request on return.
    mockedTxFetch.mockImplementation(async (args: any) =>
      args?.budgetId
        ? txEnvelope([makeTx({ id: "t2", name: "Bacon", category: "Food" })])
        : txEnvelope([makeTx({ id: "t1", name: "Coffee", category: "Food" })]),
    );

    const header = tree.root.findByType(TransactionHeader);

    // All → Category
    await renderer.act(async () => {
      header.props.onFilterCategoryChange("b-1");
      await flush();
    });
    await until(() => renderedText("Bacon"));
    expect(renderedText("Filtering transactions…")).toBe(false);
    textMock.mockClear();

    // Category → All — the previously-broken transition.
    await renderer.act(async () => {
      header.props.onFilterCategoryChange("all");
      await flush();
    });
    await until(() => renderedText("Coffee"));
    expect(renderedText("Bacon")).toBe(false);
    expect(renderedText("Filtering transactions…")).toBe(false);
    textMock.mockClear();

    // Full cycle again.
    await renderer.act(async () => {
      header.props.onFilterCategoryChange("b-1");
      await flush();
    });
    await until(() => renderedText("Bacon"));
    expect(renderedText("Filtering transactions…")).toBe(false);
    textMock.mockClear();

    await renderer.act(async () => {
      header.props.onFilterCategoryChange("all");
      await flush();
    });
    await until(() => renderedText("Coffee"));
    expect(renderedText("Filtering transactions…")).toBe(false);
  });
});
