package com.example.order_service.service;

import com.example.order_service.client.InventoryClient;
import com.example.order_service.client.ProductClient;
import com.example.order_service.dto.OrderLineRequest;
import com.example.order_service.dto.ProductResponse;
import com.example.order_service.model.Order;
import com.example.order_service.repository.OrderRepository;
import feign.FeignException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

@Service
public class OrderService {
    private final OrderRepository orderRepository;
    private final ProductClient productClient;
    private final InventoryClient inventoryClient;
    private final long inTransitAfterSeconds;
    private final long deliveredAfterSeconds;

    public OrderService(OrderRepository orderRepository, ProductClient productClient,
                        InventoryClient inventoryClient,
                        @Value("${order.in-transit-after-seconds}") long inTransitAfterSeconds,
                        @Value("${order.delivered-after-seconds}") long deliveredAfterSeconds) {
        if (inTransitAfterSeconds <= 0 || deliveredAfterSeconds <= inTransitAfterSeconds) {
            throw new IllegalArgumentException("Order delivery time must be after the transit time");
        }
        this.orderRepository = orderRepository;
        this.productClient = productClient;
        this.inventoryClient = inventoryClient;
        this.inTransitAfterSeconds = inTransitAfterSeconds;
        this.deliveredAfterSeconds = deliveredAfterSeconds;
    }

    public List<Order> getAllOrders() {
        return orderRepository.findAll();
    }

    public Order getOrder(Long id) {
        return orderRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found"));
    }

    public List<Order> createOrders(List<OrderLineRequest> lines) {
        validate(lines);
        List<Order> toSave = new ArrayList<>();

        for (OrderLineRequest line : lines) {
            ProductResponse product = fetchProduct(line.getProductId());
            double totalPrice = product.getPrice() * line.getQuantity();
            toSave.add(new Order(line.getProductId(), line.getQuantity(), totalPrice, Order.CONFIRMED));
        }

        try {
            inventoryClient.reserveStock(lines);
        } catch (FeignException e) {
            throw downstreamError(e, e.status() == 409
                    ? "Not enough stock for one or more items" : "Inventory reservation failed");
        }

        Instant createdAt = Instant.now();
        for (Order order : toSave) {
            order.setCreatedAt(createdAt);
        }
        return orderRepository.saveAll(toSave);
    }

    @Transactional
    public Order cancelOrder(Long id) {
        // Hold the order lock until cancellation finishes so a second request cannot release stock again.
        Order order = orderRepository.findByIdForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found"));

        if (!Order.CONFIRMED.equals(order.getStatus())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Cannot cancel an order with status " + order.getStatus());
        }
        if (!Instant.now().isBefore(order.getCreatedAt().plusSeconds(inTransitAfterSeconds))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The cancellation window has closed");
        }

        try {
            inventoryClient.releaseStock(List.of(new OrderLineRequest(order.getProductId(), order.getQuantity())));
        } catch (FeignException e) {
            throw downstreamError(e, "Inventory release failed");
        }

        order.setStatus(Order.CANCELLED);
        return orderRepository.save(order);
    }

    @Scheduled(fixedDelay = 3000)
    @Transactional
    public void advanceOrders() {
        Instant now = Instant.now();
        orderRepository.advanceStatus(Order.CONFIRMED, Order.IN_TRANSIT,
                now.minusSeconds(inTransitAfterSeconds));
        orderRepository.advanceStatus(Order.IN_TRANSIT, Order.DELIVERED,
                now.minusSeconds(deliveredAfterSeconds));
    }

    private void validate(List<OrderLineRequest> lines) {
        if (lines == null || lines.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Order must contain at least one line");
        }
        for (OrderLineRequest line : lines) {
            if (line == null || line.getProductId() == null || line.getProductId() <= 0
                    || line.getQuantity() == null || line.getQuantity() <= 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Each line needs a productId and quantity above 0");
            }
        }
    }

    private ProductResponse fetchProduct(Long productId) {
        try {
            ProductResponse product = productClient.getProduct(productId);
            if (product == null || product.getPrice() == null) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Invalid product response");
            }
            return product;
        } catch (FeignException e) {
            throw downstreamError(e, "Product lookup failed for ID " + productId);
        }
    }

    private ResponseStatusException downstreamError(FeignException error, String message) {
        int status = error.status();
        if (status < 400 || status > 599) {
            return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Service unavailable");
        }
        return new ResponseStatusException(HttpStatusCode.valueOf(status), message + " (HTTP " + status + ")");
    }
}
