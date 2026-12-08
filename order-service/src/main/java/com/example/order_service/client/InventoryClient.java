package com.example.order_service.client;

import com.example.order_service.dto.OrderLineRequest;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.List;

@FeignClient(name = "inventory-service")
public interface InventoryClient {
    @PostMapping("/api/inventory/reserve")
    void reserveStock(@RequestBody List<OrderLineRequest> lines);

    @PostMapping("/api/inventory/release")
    void releaseStock(@RequestBody List<OrderLineRequest> lines);
}
