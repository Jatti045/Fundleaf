package com.fintechapp.fintech_api.controller;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.fintechapp.fintech_api.dto.auth.AuthenticatedUser;
import com.fintechapp.fintech_api.service.BudgetService;
import com.fintechapp.fintech_api.service.BudgetSuggestionService;
import com.fintechapp.fintech_api.service.FinancialSummaryService;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

class FinancialPeriodValidationTest {
  private static final AuthenticatedUser ACTOR =
      new AuthenticatedUser("test-owner", "test@example.invalid", 0);

  private final FinancialSummaryService summary = mock(FinancialSummaryService.class);
  private final BudgetSuggestionService suggestions = mock(BudgetSuggestionService.class);
  private final BudgetService budgets = mock(BudgetService.class);

  private static Stream<Arguments> invalidPeriods() {
    return Stream.of(
        Arguments.of((String) null, "2026"),
        Arguments.of("0", (String) null),
        Arguments.of("", "2026"),
        Arguments.of("0", ""),
        Arguments.of("garbage", "2026"),
        Arguments.of("-1", "2026"),
        Arguments.of("12", "2026"),
        Arguments.of("0", "0"),
        Arguments.of("0", "-2026"),
        Arguments.of("0", "garbage"),
        Arguments.of("2147483648", "2026"),
        Arguments.of("0", "2147483648"));
  }

  @ParameterizedTest
  @MethodSource("invalidPeriods")
  void rejectsInvalidPeriodsBeforeCallingServices(String month, String year) {
    var financial = new FinancialSummaryController(summary);
    var budget = new BudgetController(budgets, suggestions);
    ResponseStatusException summaryError = assertThrows(
        ResponseStatusException.class, () -> financial.getFinancialSummary(ACTOR, month, year));
    ResponseStatusException budgetError = assertThrows(
        ResponseStatusException.class, () -> budget.getBudgetSuggestions(ACTOR, month, year));
    org.junit.jupiter.api.Assertions.assertEquals(HttpStatus.BAD_REQUEST, summaryError.getStatusCode());
    org.junit.jupiter.api.Assertions.assertEquals(HttpStatus.BAD_REQUEST, budgetError.getStatusCode());
    verifyNoInteractions(summary, suggestions);
  }

  @Test
  void acceptsZeroBasedMonthBoundaries() {
    var financial = new FinancialSummaryController(summary);
    var budget = new BudgetController(budgets, suggestions);
    for (int month : new int[] {0, 11}) {
      financial.getFinancialSummary(ACTOR, Integer.toString(month), "2026");
      budget.getBudgetSuggestions(ACTOR, Integer.toString(month), "2026");
      verify(summary).resolveForAuthenticatedUser(ACTOR, 2026, month);
      verify(suggestions).suggestForAuthenticatedUser(ACTOR, 2026, month);
    }
  }

  @Test
  void defaultsBothMissingParametersToCurrentUtcMonth() {
    var before = LocalDate.now(ZoneOffset.UTC);
    new FinancialSummaryController(summary).getFinancialSummary(ACTOR, null, null);
    new BudgetController(budgets, suggestions).getBudgetSuggestions(ACTOR, null, null);
    var after = LocalDate.now(ZoneOffset.UTC);
    if (before.getYear() == after.getYear() && before.getMonthValue() == after.getMonthValue()) {
      verify(summary).resolveForAuthenticatedUser(ACTOR, before.getYear(), before.getMonthValue() - 1);
      verify(suggestions).suggestForAuthenticatedUser(ACTOR, before.getYear(), before.getMonthValue() - 1);
    } else {
      // UTC rollover can happen between controller calls. The verification is not
      // deterministic at that instant; both calls are still exercised.
      org.junit.jupiter.api.Assertions.assertTrue(after.isAfter(before));
    }
  }
}
