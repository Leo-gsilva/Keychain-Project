package br.com.senac.backend;

import br.com.senac.backend.models.request.LoginRequest;
import br.com.senac.backend.service.AuthService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.web.server.ResponseStatusException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

// O e-mail do login não diferencia maiúsculas nem espaços nas pontas. H2 em memória
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:keychain-auth;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.jpa.show-sql=false",
        "SUPABASE_URL=",
        "SUPABASE_SERVICE_ROLE_KEY=",
        "MAIL_HOST=",
        "JWT_SECRET=chave-de-teste-com-pelo-menos-32-bytes-1234567890",
        "ADMIN_EMAIL=Admin@Teste.com",
        "ADMIN_PASSWORD=Senha@123",
        "ADMIN_NAME=Admin Teste",
        "ADMIN_CPF=52998224725"
})
class AuthEmailTests {

    @Autowired private AuthService auth;

    @Test
    void loginAceitaOEmailComQualquerCombinacaoDeMaiusculas() {
        assertThat(auth.login(login("admin@teste.com", "Senha@123")).getToken()).isNotBlank();
        assertThat(auth.login(login("  ADMIN@TESTE.COM ", "Senha@123")).getToken()).isNotBlank();
    }

    @Test
    void senhaContinuaDiferenciandoMaiusculas() {
        assertThatThrownBy(() -> auth.login(login("admin@teste.com", "senha@123")))
                .isInstanceOf(ResponseStatusException.class);
    }

    private LoginRequest login(String email, String password) {
        LoginRequest req = new LoginRequest();
        req.setEmail(email);
        req.setPassword(password);
        return req;
    }
}
