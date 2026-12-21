package com.fintechapp.fintech_api.controller;

import com.fintechapp.fintech_api.dto.auth.AuthenticatedUser;
import com.fintechapp.fintech_api.dto.financialSummary.FinancialSummaryResponse;
import com.fintechapp.fintech_api.service.FinancialSummaryService;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * Exposes month-scoped financial aggregates. Aggregates live here — not on the transaction
 * endpoints, which are concerned only with transactions.
 */
@RestController
@RequestMapping("/api/financial-summary")
public class FinancialSummaryController {

  private final FinancialSummaryService financialSummaryService;

  public FinancialSummaryController(FinancialSummaryService financialSummaryService) {
    this.financialSummaryService = financialSummaryService;
  }

  @GetMapping
  public FinancialSummaryResponse getFinancialSummary(
      @AuthenticationPrincipal AuthenticatedUser authenticatedUser,
      @RequestParam(required = false) String month,
      @RequestParam(required = false) String year) {
    int[] resolved = resolveMonthYear(year, month);
    return new FinancialSummaryResponse(
        true,
        "Financial summary retrieved successfully",
        financialSummaryService.resolveForAuthenticatedUser(
            authenticatedUser, resolved[0], resolved[1]));
  }

  private int[] resolveMonthYear(String yearRaw, String monthRaw) {
    Integer month = parseInteger(monthRaw);
    Integer year = parseInteger(yearRaw);

    if (monthRaw == null && yearRaw == null) {
      LocalDate utcNow = LocalDate.now(ZoneOffset.UTC);
      month = utcNow.getMonthValue() - 1;
      year = utcNow.getYear();
    } else if (month == null || year == null || month < 0 || month > 11 || year <= 0) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid month or year");
    }

    return new int[] {year, month};
  }

  private Integer parseInteger(String raw) {
    if (!StringUtils.hasText(raw)) {
      return null;
    }

    try {
      return Integer.parseInt(raw.trim());
    } catch (NumberFormatException ignored) {
      return null;
    }
  }
}
