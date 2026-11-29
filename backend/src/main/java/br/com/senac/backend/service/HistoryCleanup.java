package br.com.senac.backend.service;

import br.com.senac.backend.repository.HistoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

// O histórico de alterações é só para consulta recente: entradas com mais de 30 dias são apagadas.
// Os registros em si (itens, vendas, serviços, agendamentos) nunca são apagados por aqui
@Slf4j
@Component
@RequiredArgsConstructor
public class HistoryCleanup {
    public static final int RETENTION_DAYS = 30;

    private final HistoryRepository repoH;

    // Todo dia às 3h30 da manhã (horário de Brasília)
    @Scheduled(cron = "0 30 3 * * *", zone = "America/Sao_Paulo")
    @Transactional
    public void deleteOldEntries() {
        LocalDateTime limit = LocalDateTime.now().minusDays(RETENTION_DAYS);
        int deleted = repoH.deleteByAtBefore(limit);
        log.info("Limpeza do histórico: {} alteração(ões) anteriores a {} apagadas", deleted, limit.toLocalDate());
    }
}
