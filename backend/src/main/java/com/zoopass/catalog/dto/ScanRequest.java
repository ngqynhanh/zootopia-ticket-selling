package com.zoopass.catalog.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

public record ScanRequest(@NotBlank String token, @Min(1) int people) {
}
