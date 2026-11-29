package br.com.senac.backend.repository;

import br.com.senac.backend.models.AppointmentStatus;
import br.com.senac.backend.models.entities.Appointment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface AppointmentRepository extends JpaRepository<Appointment, Long> {
    List<Appointment> findByDateOrderByTimeAsc(LocalDate date);

    Optional<Appointment> findByDateAndTime(LocalDate date, LocalTime time);

    // Pedidos do site esperando confirmação, a partir de hoje, do mais próximo para o mais distante
    List<Appointment> findByStatusAndDateGreaterThanEqualOrderByDateAscTimeAsc(AppointmentStatus status, LocalDate from);
}
