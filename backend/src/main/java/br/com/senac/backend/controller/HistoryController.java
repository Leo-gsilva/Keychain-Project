package br.com.senac.backend.controller;

import br.com.senac.backend.models.HistoryType;
import br.com.senac.backend.models.entities.HistoryEntry;
import br.com.senac.backend.service.HistoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/history")
@RequiredArgsConstructor
@Tag(name = "Histórico", description = "Últimas alterações de um item, venda, serviço ou agendamento. Qualquer usuário logado tem acesso.")
@PreAuthorize("isAuthenticated()")
public class HistoryController {
    private final HistoryService service;

    @Operation(summary = "Histórico de um registro",
            description = "`type`: ITEM, SALE, SERVICE ou APPOINTMENT. Devolve até 30 alterações, da mais recente para a mais antiga. "
                    + "Registros criados antes do histórico existir começam com a lista vazia.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Lista de alterações (vazia se não houver)"),
            @ApiResponse(responseCode = "400", description = "Tipo inválido", content = @Content),
            @ApiResponse(responseCode = "401", description = "Usuário não está logado", content = @Content)
    })
    @GetMapping("/{type}/{id}")
    public List<HistoryEntry> list(@PathVariable HistoryType type, @PathVariable Long id) {
        return service.list(type, id);
    }
}
