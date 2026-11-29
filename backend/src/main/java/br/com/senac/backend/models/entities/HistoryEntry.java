package br.com.senac.backend.models.entities;

import br.com.senac.backend.models.HistoryType;
import jakarta.persistence.*;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

// Uma alteração feita em um item, venda, serviço ou agendamento: quem fez, quando e o quê.
// Nome de quem fez fica copiado aqui, para o histórico continuar legível se a conta for excluída
@Entity
@Data
@AllArgsConstructor
@NoArgsConstructor
@Table(name = "tb_history", indexes = @Index(name = "idx_history_target", columnList = "type, targetId"))
public class HistoryEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private HistoryType type;

    @Column(nullable = false)
    private Long targetId;

    // CREATED, UPDATED, STATUS_CHANGED, RESTOCKED, CANCELED
    @Column(nullable = false)
    private String action;

    // Texto curto pronto para exibir, ex.: "Estoque reposto: +10 un. (5 → 15)"
    private String detail;

    // Nulos quando a alteração não veio de um usuário logado (ex.: dados de demonstração)
    private Integer accountId;

    private String accountName;

    @Column(nullable = false)
    private LocalDateTime at;
}
