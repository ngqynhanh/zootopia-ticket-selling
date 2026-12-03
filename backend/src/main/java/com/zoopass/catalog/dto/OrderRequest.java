package com.zoopass.catalog.dto;

import com.zoopass.catalog.GroupCategory;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;

public record OrderRequest(
        @NotNull LocalDate visitDate,
        @NotEmpty List<@Valid Line> items,
        @Valid Group group) {            // null = individual order
    public record Line(@NotNull Long ticketTypeId, @Min(1) int quantity) {}
    public record Group(@NotNull GroupCategory category, @NotBlank @Size(max = 150) String organization) {}
}
