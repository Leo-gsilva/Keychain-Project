package br.com.senac.backend.service;

import br.com.senac.backend.models.HistoryType;
import br.com.senac.backend.models.entities.Account;
import br.com.senac.backend.models.entities.HistoryEntry;
import br.com.senac.backend.repository.AccountRepository;
import br.com.senac.backend.repository.HistoryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

// Histórico de alterações ("última vez atualizado") de itens, vendas, serviços e agendamentos.
// Quem fez a alteração vem do token (o AuthInterceptor guarda o id da conta como principal)
@Service
@RequiredArgsConstructor
public class HistoryService {
    private static final int LIMIT = 30;

    private final HistoryRepository repoH;
    private final AccountRepository repoA;

    // Chamado dentro da transação de quem alterou: se a alteração falhar, o histórico também não é gravado
    public void record(HistoryType type, Long targetId, String action, String detail) {
        Optional<Account> actor = currentAccount();
        repoH.save(new HistoryEntry(null, type, targetId, action, detail,
                actor.map(Account::getId).orElse(null),
                actor.map(Account::getName).orElse(null),
                LocalDateTime.now()));
    }

    public List<HistoryEntry> list(HistoryType type, Long targetId) {
        return repoH.findByTypeAndTargetIdOrderByAtDescIdDesc(type, targetId, PageRequest.of(0, LIMIT));
    }

    // Nome do encarregado escolhido. null = "Funcionário disponível" (ninguém definido ainda)
    public String responsibleName(Integer responsibleId) {
        if (responsibleId == null) {
            return null;
        }
        return repoA.findById(responsibleId)
                .map(Account::getName)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Responsible account not found: " + responsibleId));
    }

    private Optional<Account> currentAccount() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof String subject)) {
            return Optional.empty();
        }
        try {
            return repoA.findById(Integer.valueOf(subject));
        } catch (NumberFormatException e) {
            return Optional.empty();
        }
    }
}
