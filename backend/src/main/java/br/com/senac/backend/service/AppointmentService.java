package br.com.senac.backend.service;

import br.com.senac.backend.models.HistoryType;
import br.com.senac.backend.models.entities.Appointment;
import br.com.senac.backend.models.AppointmentStatus;
import br.com.senac.backend.models.request.AppointmentRequest;
import br.com.senac.backend.models.request.PublicAppointmentRequest;
import br.com.senac.backend.repository.AppointmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class AppointmentService {
    // Agenda das 9h às 18h em horários de 30 minutos: o último começa às 17:30
    public static final LocalTime FIRST_SLOT = LocalTime.of(9, 0);
    public static final LocalTime LAST_SLOT = LocalTime.of(17, 30);

    // Até quantos dias à frente o cliente pode pedir pelo site
    public static final int PUBLIC_WINDOW_DAYS = 60;

    private final AppointmentRepository repo;
    private final HistoryService history;
    private final EmailService email;

    public List<Appointment> findByDate(LocalDate date) {
        return repo.findByDateOrderByTimeAsc(date);
    }

    @Transactional
    public Appointment create(AppointmentRequest req) {
        validateSlot(req.getTime());
        repo.findByDateAndTime(req.getDate(), req.getTime()).ifPresent(other -> {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Slot already booked: " + req.getDate() + " " + req.getTime());
        });

        Appointment appointment = new Appointment();
        apply(appointment, req);
        // Criado pela equipe: já nasce confirmado
        appointment.setStatus(AppointmentStatus.CONFIRMED);
        appointment.setConfirmedAt(LocalDateTime.now());
        appointment.setCreatedAt(LocalDateTime.now());
        Appointment saved = repo.save(appointment);
        history.record(HistoryType.APPOINTMENT, saved.getId(), "CREATED",
                "Agendado para " + saved.getTime() + " · " + responsibleLabel(saved));
        return saved;
    }

    @Transactional
    public Appointment update(Long id, AppointmentRequest req) {
        Appointment appointment = findById(id);
        validateSlot(req.getTime());
        repo.findByDateAndTime(req.getDate(), req.getTime())
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Slot already booked: " + req.getDate() + " " + req.getTime());
                });

        apply(appointment, req);
        appointment.setUpdatedAt(LocalDateTime.now());
        if (appointment.getStatus() == null) {
            appointment.setStatus(AppointmentStatus.CONFIRMED);
        }
        Appointment saved = repo.save(appointment);
        history.record(HistoryType.APPOINTMENT, id, "UPDATED", "Encarregado: " + responsibleLabel(saved));
        return saved;
    }

    public void delete(Long id) {
        repo.delete(findById(id));
    }

    // ---------- Pedidos feitos pelo cliente no site ----------

    // Horários livres de um dia para o formulário público: tira os ocupados (inclusive pedidos pendentes)
    // e, se for hoje, os que já começaram
    public List<String> availableSlots(LocalDate date) {
        validatePublicDate(date);
        Set<LocalTime> taken = repo.findByDateOrderByTimeAsc(date).stream()
                .map(Appointment::getTime)
                .collect(Collectors.toSet());
        LocalDateTime now = LocalDateTime.now();
        List<String> free = new ArrayList<>();
        for (LocalTime t = FIRST_SLOT; !t.isAfter(LAST_SLOT); t = t.plusMinutes(30)) {
            boolean past = date.atTime(t).isBefore(now);
            if (!taken.contains(t) && !past) {
                free.add(t.toString());
            }
        }
        return free;
    }

    @Transactional
    public Appointment request(PublicAppointmentRequest req) {
        validatePublicDate(req.getDate());
        validateSlot(req.getTime());
        if (req.getDate().atTime(req.getTime()).isBefore(LocalDateTime.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This time has already passed");
        }
        repo.findByDateAndTime(req.getDate(), req.getTime()).ifPresent(other -> {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Slot already booked");
        });

        Appointment appointment = new Appointment();
        appointment.setDate(req.getDate());
        appointment.setTime(req.getTime());
        appointment.setClientName(req.getFullName().trim());
        appointment.setClientEmail(req.getEmail().trim().toLowerCase());
        appointment.setClientPhone(req.getPhone().trim());
        appointment.setServiceType(req.getServiceType());
        appointment.setDescription(blankToNull(req.getDescription()));
        appointment.setStatus(AppointmentStatus.REQUESTED);
        appointment.setCreatedAt(LocalDateTime.now());
        Appointment saved = repo.save(appointment);
        history.record(HistoryType.APPOINTMENT, saved.getId(), "CREATED", "Pedido feito pelo cliente no site");
        return saved;
    }

    public List<Appointment> pending() {
        return repo.findByStatusAndDateGreaterThanEqualOrderByDateAscTimeAsc(AppointmentStatus.REQUESTED, LocalDate.now());
    }

    // Confirma o pedido e avisa o cliente por e-mail (se o e-mail estiver configurado e o cliente tiver informado um)
    @Transactional
    public ConfirmationResponse confirm(Long id) {
        Appointment appointment = findById(id);
        if (appointment.getStatus() == AppointmentStatus.REQUESTED) {
            appointment.setStatus(AppointmentStatus.CONFIRMED);
            appointment.setConfirmedAt(LocalDateTime.now());
            appointment.setUpdatedAt(LocalDateTime.now());
            repo.save(appointment);
            history.record(HistoryType.APPOINTMENT, id, "STATUS_CHANGED", "Pedido do site confirmado");
        }
        boolean sent = appointment.getClientEmail() != null && email.sendAppointmentConfirmation(appointment);
        return new ConfirmationResponse(appointment, sent, email.isConfigured());
    }

    public record ConfirmationResponse(Appointment appointment, boolean emailSent, boolean emailConfigured) {}

    private void validatePublicDate(LocalDate date) {
        LocalDate today = LocalDate.now();
        if (date.isBefore(today) || date.isAfter(today.plusDays(PUBLIC_WINDOW_DAYS))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Date must be between today and " + PUBLIC_WINDOW_DAYS + " days ahead");
        }
    }

    private Appointment findById(Long id) {
        return repo.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Appointment not found: " + id));
    }

    private void apply(Appointment appointment, AppointmentRequest req) {
        appointment.setDate(req.getDate());
        appointment.setTime(req.getTime());
        appointment.setClientName(req.getClientName().trim());
        appointment.setClientPhone(blankToNull(req.getClientPhone()));
        appointment.setDescription(blankToNull(req.getDescription()));
        appointment.setResponsibleId(req.getResponsibleId());
        appointment.setResponsibleName(history.responsibleName(req.getResponsibleId()));
    }

    private void validateSlot(LocalTime time) {
        boolean inRange = !time.isBefore(FIRST_SLOT) && !time.isAfter(LAST_SLOT);
        boolean onGrid = (time.getMinute() == 0 || time.getMinute() == 30) && time.getSecond() == 0;
        if (!inRange || !onGrid) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Time must be between 09:00 and 17:30, in 30-minute steps");
        }
    }

    private String responsibleLabel(Appointment appointment) {
        return appointment.getResponsibleName() == null ? "Funcionário disponível" : appointment.getResponsibleName();
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
