package br.com.senac.backend;

import br.com.senac.backend.models.AppointmentStatus;
import br.com.senac.backend.models.ServiceType;
import br.com.senac.backend.models.entities.Appointment;
import br.com.senac.backend.models.request.PublicAppointmentRequest;
import br.com.senac.backend.service.AppointmentService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.LocalTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

// Pedido de agendamento pelo site: horários livres, pedido pendente e confirmação. H2 em memória, sem SMTP
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:keychain-appointments;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE",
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
        "ADMIN_EMAIL=admin@teste.com",
        "ADMIN_PASSWORD=Senha@123",
        "ADMIN_NAME=Admin Teste",
        "ADMIN_CPF=52998224725"
})
class PublicAppointmentTests {

    @Autowired private AppointmentService appointments;

    // Sempre um dia futuro, para nenhum horário estar "no passado"
    private final LocalDate day = LocalDate.now().plusDays(3);

    @Test
    void pedidoDoSiteFicaPendenteESeguraOHorario() {
        // Dia só deste teste: os outros testes da classe marcam horários em `day`
        LocalDate free = LocalDate.now().plusDays(10);
        assertThat(appointments.availableSlots(free)).hasSize(18).contains("09:00", "17:30");

        Appointment saved = appointments.request(request(free, LocalTime.of(10, 0)));

        assertThat(saved.getStatus()).isEqualTo(AppointmentStatus.REQUESTED);
        assertThat(saved.getClientEmail()).isEqualTo("cliente@teste.com");
        assertThat(appointments.availableSlots(free)).hasSize(17).doesNotContain("10:00");
        assertThat(appointments.pending()).extracting(Appointment::getId).contains(saved.getId());
    }

    @Test
    void horarioOcupadoDevolve409() {
        appointments.request(request(day, LocalTime.of(11, 0)));

        assertThatThrownBy(() -> appointments.request(request(day, LocalTime.of(11, 0))))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        e -> assertThat(e.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void dataForaDaJanelaOuHorarioForaDaGradeDevolve400() {
        assertThatThrownBy(() -> appointments.availableSlots(LocalDate.now().minusDays(1)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> appointments.availableSlots(LocalDate.now().plusDays(61)))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> appointments.request(request(day, LocalTime.of(10, 15))))
                .isInstanceOf(ResponseStatusException.class);
        assertThatThrownBy(() -> appointments.request(request(day, LocalTime.of(18, 0))))
                .isInstanceOf(ResponseStatusException.class);
    }

    @Test
    void confirmarSemSmtpConfirmaEAvisaQueOEmailNaoSaiu() {
        Appointment saved = appointments.request(request(day, LocalTime.of(14, 30)));

        AppointmentService.ConfirmationResponse result = appointments.confirm(saved.getId());

        assertThat(result.appointment().getStatus()).isEqualTo(AppointmentStatus.CONFIRMED);
        assertThat(result.appointment().getConfirmedAt()).isNotNull();
        assertThat(result.emailSent()).isFalse();
        assertThat(result.emailConfigured()).isFalse();
        assertThat(appointments.pending()).extracting(Appointment::getId).doesNotContain(saved.getId());
    }

    private PublicAppointmentRequest request(LocalDate date, LocalTime time) {
        PublicAppointmentRequest req = new PublicAppointmentRequest();
        req.setFullName("Maria Oliveira");
        req.setEmail("Cliente@Teste.com");
        req.setPhone("(31) 99999-0000");
        req.setServiceType(ServiceType.KEY_COPY);
        req.setDescription("Cópia de 2 chaves");
        req.setDate(date);
        req.setTime(time);
        return req;
    }
}
