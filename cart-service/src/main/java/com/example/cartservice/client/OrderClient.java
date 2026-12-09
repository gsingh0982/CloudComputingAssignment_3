package com.example.cartservice.client;

import com.example.cartservice.dto.OrderItem;
import com.example.cartservice.dto.OrderResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

import java.util.List;

@FeignClient(name = "order-service")
public interface OrderClient {
    @PostMapping("/api/orders")
    List<OrderResponse> createOrders(
            @RequestBody List<OrderItem> items);
}
