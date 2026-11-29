package br.com.senac.backend.service;

import br.com.senac.backend.models.entities.Appointment;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.time.format.DateTimeFormatter;
import java.util.Locale;

// Envio de e-mails para clientes. Se o SMTP não estiver configurado (MAIL_HOST no .env),
// nada quebra: o envio só é pulado e quem chamou fica sabendo pelo retorno
@Slf4j
@Service
public class EmailService {
    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("EEEE, dd/MM/yyyy", Locale.forLanguageTag("pt-BR"));

    private final ObjectProvider<JavaMailSender> sender;
    private final String host;
    private final String from;

    public EmailService(ObjectProvider<JavaMailSender> sender,
                        @Value("${spring.mail.host:}") String host,
                        @Value("${app.mail.from:}") String from) {
        this.sender = sender;
        this.host = host;
        this.from = from;
    }

    public boolean isConfigured() {
        return !host.isBlank() && !from.isBlank() && sender.getIfAvailable() != null;
    }

    // true se o e-mail saiu; false se o SMTP não está configurado ou o envio falhou (o erro vai para o log)
    public boolean sendAppointmentConfirmation(Appointment appointment) {
        if (!isConfigured()) {
            log.warn("E-mail não configurado (MAIL_HOST/MAIL_FROM): confirmação do agendamento {} não foi enviada", appointment.getId());
            return false;
        }
        String firstName = appointment.getClientName().trim().split("\\s+")[0];
        String service = appointment.getServiceType() == null ? "Atendimento" : appointment.getServiceType().getDescription();

        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(appointment.getClientEmail());
        message.setSubject("Agendamento confirmado · Miguel Chaveiro & Oficina");
        message.setText("""
                Olá, %s!

                Seu agendamento foi confirmado.

                Serviço: %s
                Data: %s
                Horário: %s

                Se precisar remarcar ou cancelar, é só responder este e-mail ou falar com a gente pelo WhatsApp.

                Até lá,
                Miguel · Chaveiro & Oficina
                """.formatted(firstName, service, DATE.format(appointment.getDate()), appointment.getTime()));
        try {
            sender.getObject().send(message);
            return true;
        } catch (Exception e) {
            log.error("Falha ao enviar a confirmação do agendamento {}: {}", appointment.getId(), e.getMessage());
            return false;
        }
    }
}
