package br.com.senac.backend.models.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.Data;

@Data
public class RestockRequest {
    @NotNull(message = "quantity is mandatory")
    @Positive(message = "quantity must be greater than zero")
    private Integer quantity;
}
