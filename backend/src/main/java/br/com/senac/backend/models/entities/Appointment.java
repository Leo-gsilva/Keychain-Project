package br.com.senac.backend.models.entities;

import br.com.senac.backend.models.AppointmentStatus;
import br.com.senac.backend.models.ServiceType;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;

// Um horário de 30 minutos da agenda (das 9h às 18h). Só um agendamento por horário
@Entity
@Data
@AllArgsConstructor
@NoArgsConstructor
@Table(name = "tb_appointments", uniqueConstraints = @UniqueConstraint(columnNames = {"appointment_date", "appointment_time"}))
public class Appointment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    // "date" e "time" são palavras reservadas em alguns bancos
    @Column(name = "appointment_date", nullable = false)
    private LocalDate date;

    // Início do horário: 09:00, 09:30 ... 17:30
    @Column(name = "appointment_time", nullable = false)
    private LocalTime time;

    @Column(nullable = false)
    private String clientName;

    private String clientPhone;

    // Preenchido nos pedidos feitos pelo site: é para onde vai o e-mail de confirmação
    private String clientEmail;

    // Serviço escolhido pelo cliente no site (opcional nos agendamentos feitos pela equipe)
    @Enumerated(EnumType.STRING)
    private ServiceType serviceType;

    // Nulo nos agendamentos criados antes desta coluna existir: conta como CONFIRMED
    @Enumerated(EnumType.STRING)
    private AppointmentStatus status;

    private LocalDateTime confirmedAt;

    // O que vai ser feito (ex.: "Cópia de 3 chaves")
    private String description;

    // Encarregado pelo atendimento; nulos = "Funcionário disponível"
    private Integer responsibleId;

    private String responsibleName;

    @Column(nullable = false)
    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;
}
