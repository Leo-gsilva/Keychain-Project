package br.com.senac.backend.controller;

import br.com.senac.backend.models.request.PublicAppointmentRequest;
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
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

// Rotas da landing page: sem login (o AuthInterceptor ignora /public/**).
// Devolvem só o mínimo: nunca dados de outros clientes
@RestController
@RequestMapping("/public")
@RequiredArgsConstructor
@Tag(name = "Público", description = "Agendamento pelo site, sem login.")
public class PublicAppointmentController {
    private final AppointmentService service;

    @Operation(summary = "Horários livres do dia",
            description = "Lista \"HH:mm\" dos horários livres (09:00 a 17:30). Data entre hoje e 60 dias à frente.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Horários livres"),
            @ApiResponse(responseCode = "400", description = "Data fora da janela", content = @Content)
    })
    @GetMapping("/availability")
    public List<String> availability(
            @Parameter(example = "2026-12-01") @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.availableSlots(date);
    }

    @Operation(summary = "Pedir agendamento",
            description = "Cria o pedido como REQUESTED (segura o horário até a oficina confirmar ou recusar).")
    @ApiResponses({
            @ApiResponse(responseCode = "201", description = "Pedido recebido"),
            @ApiResponse(responseCode = "400", description = "Campos inválidos ou data/horário fora da agenda", content = @Content),
            @ApiResponse(responseCode = "409", description = "Horário já ocupado", content = @Content)
    })
    @PostMapping("/appointments")
    public ResponseEntity<Map<String, Object>> request(@Valid @RequestBody PublicAppointmentRequest req) {
        // Robô preencheu o campo escondido: finge que deu certo e não grava nada
        if (req.getWebsite() != null && !req.getWebsite().isBlank()) {
            return ResponseEntity.status(HttpStatus.CREATED).body(summary(req.getDate(), req.getTime()));
        }
        var saved = service.request(req);
        return ResponseEntity.status(HttpStatus.CREATED).body(summary(saved.getDate(), saved.getTime()));
    }

    private Map<String, Object> summary(LocalDate date, LocalTime time) {
        return Map.of("date", date.toString(), "time", time.toString(), "status", "REQUESTED");
    }
}
