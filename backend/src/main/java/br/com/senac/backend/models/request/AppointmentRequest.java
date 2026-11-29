package br.com.senac.backend.models.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalTime;

@Data
public class AppointmentRequest {
    @NotNull(message = "date is mandatory")
    private LocalDate date;

    // "09:00" a "17:30", de 30 em 30 minutos
    @NotNull(message = "time is mandatory")
    private LocalTime time;

    @NotBlank(message = "clientName is mandatory")
    private String clientName;

    private String clientPhone;

    private String description;

    // Vazio/nulo = "Funcionário disponível"
    private Integer responsibleId;
}
