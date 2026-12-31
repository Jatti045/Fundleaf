package com.fintechapp.fintech_api.ledger.infrastructure.configuration;

import com.fintechapp.fintech_api.ledger.adapters.query.LedgerTools;
import com.fintechapp.fintech_api.ledger.adapters.query.TransactionLedgerReader;
import com.fintechapp.fintech_api.ledger.application.ApplyImportReview;
import com.fintechapp.fintech_api.ledger.application.api.ImportedAccountHistory;
import com.fintechapp.fintech_api.ledger.infrastructure.workflow.LedgerImportWorkflow;
import com.fintechapp.fintech_api.repository.TransactionRepository;
import com.fintechapp.fintech_api.service.TransactionService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

@Configuration(proxyBeanMethods = false)
public class LedgerQueryConfiguration {
  @Bean
  TransactionLedgerReader transactionLedgerReader(TransactionRepository transactions) {
    // Use the same wire projection for reads and writes during the legacy write migration.
    return new TransactionLedgerReader(transactions, TransactionService::toItem);
  }

  @Bean
  ImportedAccountHistory importedAccountHistory(TransactionRepository transactions) {
    return transactions::existsByUser_IdAndPlaidAccountId;
  }

  @Bean
  LedgerTools ledgerTools(JdbcTemplate jdbc) {
    return new LedgerTools(jdbc);
  }

  @Bean
  LedgerImportWorkflow ledgerImportReview(LedgerTools tools, TransactionService writes) {
    return new LedgerImportWorkflow(new ApplyImportReview(tools), writes);
  }
}
