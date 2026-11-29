package br.com.senac.backend.repository;

import br.com.senac.backend.models.HistoryType;
import br.com.senac.backend.models.entities.HistoryEntry;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface HistoryRepository extends JpaRepository<HistoryEntry, Long> {
    // Mais recentes primeiro (id desempata alterações no mesmo segundo)
    List<HistoryEntry> findByTypeAndTargetIdOrderByAtDescIdDesc(HistoryType type, Long targetId, Pageable pageable);

    // Limpeza diária (HistoryCleanup): uma única consulta DELETE, sem carregar as linhas
    @Modifying
    @Query("DELETE FROM HistoryEntry h WHERE h.at < :limit")
    int deleteByAtBefore(@Param("limit") LocalDateTime limit);
}
