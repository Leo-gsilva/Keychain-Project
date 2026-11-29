package br.com.senac.backend.models.request;

import br.com.senac.backend.models.ServiceType;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.LocalDate;
import java.time.LocalTime;

// Formulário de agendamento da landing page (sem login)
@Data
public class PublicAppointmentRequest {
    // Nome e sobrenome: pelo menos duas palavras
    @NotBlank(message = "fullName is mandatory")
    @Size(max = 120)
    @Pattern(regexp = "^\\s*\\S+(\\s+\\S+)+\\s*$", message = "fullName must have first and last name")
    private String fullName;

    @NotBlank(message = "email is mandatory")
    @Email(message = "email is invalid")
    @Size(max = 160)
    private String email;

    @NotBlank(message = "phone is mandatory")
    @Size(max = 30)
    private String phone;

    @NotNull(message = "serviceType is mandatory")
    private ServiceType serviceType;

    @Size(max = 500)
    private String description;

    @NotNull(message = "date is mandatory")
    private LocalDate date;

    @NotNull(message = "time is mandatory")
    private LocalTime time;

    // Armadilha para robôs: o campo fica escondido no formulário, então pessoas nunca preenchem
    private String website;
}
