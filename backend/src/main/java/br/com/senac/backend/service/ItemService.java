package br.com.senac.backend.service;

import br.com.senac.backend.models.HistoryType;
import br.com.senac.backend.models.StockAlertLevel;
import br.com.senac.backend.models.entities.Item;
import br.com.senac.backend.models.response.StockAlertResponse;
import br.com.senac.backend.repository.ItemRepository;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class ItemService {
    private final ItemRepository repoI;
    private final HistoryService history;

    public ItemService(ItemRepository repoI, HistoryService history) {
        this.repoI = repoI;
        this.history = history;
    }

    public Item saveItem(Item item) {
        // Garante que é um cadastro novo, ignorando id vindo do JSON
        item.setId(null);

        // Padroniza o código: "  ch-001 " vira "CH-001"
        item.setIdCode(normalizeIdCode(item.getIdCode()));
        item.setUnit(normalizeUnit(item.getUnit()));

        // Bloqueia código de identificação repetido
        if (repoI.existsByIdCode(item.getIdCode())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Item code already exists: " + item.getIdCode());
        }
        Item saved = repoI.save(item);
        history.record(HistoryType.ITEM, saved.getId(), "CREATED", "Item cadastrado com " + saved.getStock() + " em estoque");
        return saved;
    }

    public List<Item> findAll() {
        return repoI.findAll();
    }

    public Item findById(Long id) {
        return repoI.findById(id).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Item not found: " + id));
    }

    @Transactional
    public Item update(Long id, Item data) {
        // Busca o item que já existe na base de dados
        Item item = findById(id);

        String code = normalizeIdCode(data.getIdCode());

        // Bloqueia se o código já pertence a OUTRO item (manter o próprio código é permitido)
        repoI.findByIdCode(code)
                .filter(other -> !other.getId().equals(item.getId()))
                .ifPresent(other -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Item code already exists: " + code);
                });

        // Monta o resumo do que mudou antes de sobrescrever
        String changes = describeChanges(item, data);

        item.setIdCode(code);
        item.setName(data.getName());
        item.setBrand(data.getBrand());
        item.setDescription(data.getDescription());
        item.setCostPrice(data.getCostPrice());
        item.setSellPrice(data.getSellPrice());
        item.setStock(data.getStock());
        item.setMinStock(data.getMinStock());
        item.setCategory(data.getCategory());
        item.setUnit(normalizeUnit(data.getUnit()));

        // Como o item já tem id, o Hibernate faz um UPDATE em vez de um INSERT
        Item saved = repoI.save(item);
        history.record(HistoryType.ITEM, id, "UPDATED", changes);
        return saved;
    }

    // Entrada de mercadoria: soma a quantidade ao estoque atual sem mexer no resto do cadastro
    @Transactional
    public Item restock(Long id, int quantity) {
        if (quantity <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quantity must be greater than zero");
        }
        Item item = findById(id);
        int before = item.getStock();
        item.setStock(before + quantity);
        history.record(HistoryType.ITEM, id, "RESTOCKED",
                "Estoque reposto: +" + quantity + " (" + before + " → " + item.getStock() + ")");
        return repoI.save(item);
    }

    public void delete(Long id) {
        Item item = findById(id);
        repoI.delete(item);
    }

    // Avisos de estoque para a Home: só itens que bateram o mínimo ou zeraram
    public List<StockAlertResponse> getStockAlerts() {
        return repoI.findLowStock()
                .stream()
                .map(this::toStockAlert)
                .toList();
    }

    private StockAlertResponse toStockAlert(Item item) {
        // Zerado é checado primeiro, porque 0 também é <= ao mínimo
        if (item.getStock() == 0) {
            return new StockAlertResponse(
                    item.getId(), item.getIdCode(), item.getName(),
                    item.getStock(), item.getMinStock(),
                    StockAlertLevel.OUT_OF_STOCK,
                    item.getName() + " acabou! Estoque zerado."
            );
        }
        return new StockAlertResponse(
                item.getId(), item.getIdCode(), item.getName(),
                item.getStock(), item.getMinStock(),
                StockAlertLevel.LOW_STOCK,
                item.getName() + " atingiu o estoque mínimo (" + item.getStock() + " de " + item.getMinStock() + ")"
        );
    }

    // "Estoque 5 → 12 · Preço de venda R$ 30.00 → R$ 35.00"; só o que mudou
    private String describeChanges(Item before, Item after) {
        List<String> parts = new java.util.ArrayList<>();
        if (!before.getStock().equals(after.getStock())) {
            parts.add("Estoque " + before.getStock() + " → " + after.getStock());
        }
        if (!before.getMinStock().equals(after.getMinStock())) {
            parts.add("Aviso " + before.getMinStock() + " → " + after.getMinStock());
        }
        if (before.getSellPrice().compareTo(after.getSellPrice()) != 0) {
            parts.add("Preço de venda R$ " + before.getSellPrice() + " → R$ " + after.getSellPrice());
        }
        if (before.getCostPrice().compareTo(after.getCostPrice()) != 0) {
            parts.add("Custo R$ " + before.getCostPrice() + " → R$ " + after.getCostPrice());
        }
        if (!before.getName().equals(after.getName())) {
            parts.add("Nome alterado");
        }
        return parts.isEmpty() ? "Dados do cadastro editados" : String.join(" · ", parts);
    }

    private String normalizeIdCode(String idCode) {
        return idCode.trim().toUpperCase();
    }

    private String normalizeUnit(String unit) {
        return unit == null || unit.isBlank() ? "UN" : unit.trim().toUpperCase();
    }
}
