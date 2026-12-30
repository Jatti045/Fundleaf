package com.fintechapp.fintech_api.infrastructure.configuration;

import java.io.EOFException;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.net.ssl.SSLHandshakeException;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.flyway.autoconfigure.FlywayConfigurationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.datasource.DelegatingDataSource;

@Configuration(proxyBeanMethods = false)
class FlywayConnectionConfiguration {
  private static final Logger log = LoggerFactory.getLogger(FlywayConnectionConfiguration.class);

  @Bean
  FlywayConfigurationCustomizer initialConnectionRetry() {
    return configuration ->
        configuration.dataSource(new StartupDataSource(configuration.getDataSource()));
  }

  // Only the first checkout can be retried. Never replay Flyway operations or later SQL.
  static final class StartupDataSource extends DelegatingDataSource {
    private final AtomicBoolean first = new AtomicBoolean(true);

    StartupDataSource(DataSource delegate) {
      super(delegate);
    }

    @Override
    public Connection getConnection() throws SQLException {
      if (!first.getAndSet(false)) {
        return super.getConnection();
      }
      try {
        return super.getConnection();
      } catch (SQLException failure) {
        if (!"08006".equals(failure.getSQLState())
            || !(failure.getCause() instanceof SSLHandshakeException handshake)
            || !(handshake.getCause() instanceof EOFException)
            || Thread.currentThread().isInterrupted()) {
          throw failure;
        }
        log.warn(
            "PostgreSQL TLS handshake ended early during Flyway startup. Retrying connection"
                + " once.");
        return super.getConnection();
      }
    }
  }
}
