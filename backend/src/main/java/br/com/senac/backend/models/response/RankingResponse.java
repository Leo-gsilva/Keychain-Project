package br.com.senac.backend.models.response;

import lombok.AllArgsConstructor;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

// Ranking do período para a Home do administrador: o que mais saiu e o que mais faturou.
// As listas vêm completas (do maior faturamento para o menor); o front escolhe a ordem e corta o top
@Data
@AllArgsConstructor
public class RankingResponse {
    private LocalDate start;
    private LocalDate end;
    private List<ItemRank> items;
    private List<ServiceRank> services;

    // Itens das vendas concluídas
    @Data
    @AllArgsConstructor
    public static class ItemRank {
        private Long itemId;
        private String itemCode;
        private String itemName;
        // Unidades vendidas
        private long quantity;
        // Soma dos subtotais (quantidade x preço de venda do momento)
        private BigDecimal revenue;
    }

    // Serviços concluídos, agrupados por tipo
    @Data
    @AllArgsConstructor
    public static class ServiceRank {
        private String serviceType;
        private String description;
        private long count;
        // Soma do valor cobrado (serviceValue)
        private BigDecimal revenue;
    }
}
