package br.com.senac.backend.controller;

import br.com.senac.backend.models.entities.Appointment;
import br.com.senac.backend.models.request.AppointmentRequest;
import br.com.senac.backend.service.AppointmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/appointments")
@RequiredArgsConstructor
@Tag(name = "Agendamentos", description = "Agenda da oficina: horários de 30 minutos das 9h às 18h. Qualquer usuário logado tem acesso.")
@PreAuthorize("isAuthenticated()")
public class AppointmentController {
    private final AppointmentService service;

    @Operation(summary = "Agendamentos do dia", description = "Só os horários ocupados; os livres o front monta (09:00 a 17:30).")
    @GetMapping
    public List<Appointment> findByDate(
            @Parameter(example = "2026-11-29") @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.findByDate(date);
    }

    @Operation(summary = "Pedidos pendentes", description = "Pedidos feitos pelo cliente no site (status REQUESTED), de hoje em diante.")
    @GetMapping("/pending")
    public List<Appointment> pending() {
        return service.pending();
    }

    @Operation(summary = "Confirmar pedido do site",
            description = "Marca como CONFIRMED e envia o e-mail de confirmação ao cliente. "
                    + "`emailSent` diz se o e-mail saiu; `emailConfigured` é falso quando o SMTP não está configurado no .env.")
    @PatchMapping("/{id}/confirm")
    public AppointmentService.ConfirmationResponse confirm(@PathVariable Long id) {
        return service.confirm(id);
    }

    @Operation(summary = "Agendar horário",
            description = "`time` entre 09:00 e 17:30, de 30 em 30 minutos. `responsibleId` nulo = \"Funcionário disponível\".")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Agendado"),
            @ApiResponse(responseCode = "400", description = "Horário fora da agenda ou encarregado inexistente", content = @Content),
            @ApiResponse(responseCode = "409", description = "Horário já ocupado", content = @Content)
    })
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Appointment create(@Valid @RequestBody AppointmentRequest req) {
        return service.create(req);
    }

    @Operation(summary = "Editar agendamento", description = "Também serve para trocar o horário ou o encarregado.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Atualizado"),
            @ApiResponse(responseCode = "404", description = "Agendamento não encontrado", content = @Content),
            @ApiResponse(responseCode = "409", description = "O novo horário já está ocupado", content = @Content)
    })
    @PutMapping("/{id}")
    public Appointment update(@PathVariable Long id, @Valid @RequestBody AppointmentRequest req) {
        return service.update(id, req);
    }

    @Operation(summary = "Cancelar agendamento (libera o horário)")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }
}
