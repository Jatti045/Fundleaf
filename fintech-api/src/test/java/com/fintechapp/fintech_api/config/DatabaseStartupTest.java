package com.fintechapp.fintech_api.config;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.io.IOException;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.SQLTransientConnectionException;
import javax.net.ssl.SSLHandshakeException;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.support.PropertiesLoaderUtils;

class DatabaseStartupTest {
  private HikariConfig config(DataSource source) throws IOException {
    var properties =
        PropertiesLoaderUtils.loadProperties(new ClassPathResource("application.properties"));
    var config = new HikariConfig();
    new Binder(new MapConfigurationPropertySource(properties))
        .bind("spring.datasource.hikari", Bindable.ofInstance(config));
    assertEquals(60000, config.getConnectionTimeout());
    config.setDataSource(source);
    config.setMaximumPoolSize(1);
    return config;
  }

  private SQLException handshakeFailure() {
    return new SQLException(
        "SSL error", "08006", new SSLHandshakeException("Remote host terminated the handshake"));
  }

  @Test
  void firstCheckoutRecoversAfterHandshakeFailure() throws Exception {
    var source = mock(DataSource.class);
    var connection = mock(Connection.class);
    when(connection.isValid(anyInt())).thenReturn(true);
    when(source.getConnection()).thenThrow(handshakeFailure()).thenReturn(connection);
    var config = config(source);
    config.setConnectionTimeout(5000);
    try (var pool = new HikariDataSource(config);
        var acquired = pool.getConnection()) {
      assertSame(connection, acquired.unwrap(Connection.class));
      verify(source, times(2)).getConnection();
    }
  }

  @Test
  void persistentFailureTimesOutAtCheckout() throws Exception {
    var source = mock(DataSource.class);
    when(source.getConnection()).thenThrow(handshakeFailure());
    var config = config(source);
    config.setConnectionTimeout(500);
    try (var pool = new HikariDataSource(config)) {
      assertThrows(SQLTransientConnectionException.class, pool::getConnection);
    }
  }
}
