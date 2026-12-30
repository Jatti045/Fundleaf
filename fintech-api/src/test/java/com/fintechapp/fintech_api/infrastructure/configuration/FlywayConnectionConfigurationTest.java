package com.fintechapp.fintech_api.infrastructure.configuration;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import java.io.EOFException;
import java.security.cert.CertificateException;
import java.sql.Connection;
import java.sql.SQLException;
import javax.net.ssl.SSLHandshakeException;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

@ExtendWith(OutputCaptureExtension.class)
class FlywayConnectionConfigurationTest {
  private final DataSource delegate = mock(DataSource.class);

  private DataSource configured() {
    var config = Flyway.configure().dataSource(delegate);
    new FlywayConnectionConfiguration().initialConnectionRetry().customize(config);
    return config.getDataSource();
  }

  private SQLException handshake(String state, Exception cause) {
    return new SQLException(
        "fixture-sensitive",
        state,
        new SSLHandshakeException("fixture-sensitive").initCause(cause));
  }

  @Test
  void recoversWithoutLoggingExceptionDetails(CapturedOutput output) throws SQLException {
    var connection = mock(Connection.class);
    when(delegate.getConnection())
        .thenThrow(handshake("08006", new EOFException()))
        .thenReturn(connection);
    assertSame(connection, configured().getConnection());
    verify(delegate, times(2)).getConnection();
    assertTrue(output.getAll().contains("Retrying connection once"));
    assertFalse(output.getAll().contains("fixture-sensitive"));
  }

  @Test
  void persistentFailureStopsAfterOneRetry() throws SQLException {
    var last = handshake("08006", new EOFException());
    when(delegate.getConnection()).thenThrow(handshake("08006", new EOFException()), last);
    assertSame(last, assertThrows(SQLException.class, configured()::getConnection));
    verify(delegate, times(2)).getConnection();
  }

  @Test
  void laterConnectionsAreNeverRetried() throws SQLException {
    var source = configured();
    var failure = handshake("08006", new EOFException());
    when(delegate.getConnection()).thenReturn(mock(Connection.class)).thenThrow(failure);
    source.getConnection();
    assertSame(failure, assertThrows(SQLException.class, source::getConnection));
    verify(delegate, times(2)).getConnection();
  }

  @Test
  void rejectsAuthenticationCertificateAndUnrelatedTransportErrors() throws SQLException {
    for (var failure :
        new SQLException[] {
          handshake("28P01", new EOFException()),
          handshake("08006", new CertificateException()),
          new SQLException("transport", "08006", new EOFException()),
          new SQLException("auth", "28P01")
        }) {
      reset(delegate);
      when(delegate.getConnection()).thenThrow(failure);
      assertSame(failure, assertThrows(SQLException.class, configured()::getConnection));
      verify(delegate).getConnection();
    }
  }
}
