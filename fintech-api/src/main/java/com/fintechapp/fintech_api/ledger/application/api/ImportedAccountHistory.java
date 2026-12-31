package com.fintechapp.fintech_api.ledger.application.api;

@FunctionalInterface
public interface ImportedAccountHistory {
  boolean containsAccount(String ownerId, String accountId);
}
