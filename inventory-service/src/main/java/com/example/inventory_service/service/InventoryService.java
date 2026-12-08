package com.example.inventory_service.service;

import com.example.inventory_service.dto.InventoryReservationRequest;
import com.example.inventory_service.model.Inventory;
import com.example.inventory_service.repository.InventoryRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.ArrayList;

@Service
public class InventoryService {

    private final InventoryRepository inventoryRepository;

    public InventoryService(InventoryRepository inventoryRepository) {
        this.inventoryRepository = inventoryRepository;
    }

    public List<Inventory> getAllInventory() {
        return inventoryRepository.findAll();
    }

    public Inventory getInventoryByProductId(Long productId) {
        return inventoryRepository.findByProductId(productId)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "Inventory not found"));
    }

    public void reserveStock(List<InventoryReservationRequest> requests) {

        updateStock(requests, false);
    }

    public void releaseStock(List<InventoryReservationRequest> requests) {

        updateStock(requests, true);
    }

    private synchronized void updateStock(
            List<InventoryReservationRequest> requests,
            boolean release) {

        if (requests == null || requests.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Request list cannot be empty");
        }

        List<Inventory> inventories = new ArrayList<>();

        for (InventoryReservationRequest request : requests) {

            if (request == null ||
                    request.getProductId() == null ||
                    request.getQuantity() == null ||
                    request.getQuantity() <= 0) {

                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST, "Invalid request");
            }

            Inventory inventory = null;

            for (Inventory item : inventories) {
                if (item.getProductId().equals(request.getProductId())) {
                    inventory = item;
                    break;
                }
            }

            if (inventory == null) {
                inventory = getInventoryByProductId(request.getProductId());
                inventories.add(inventory);
            }

            if (release) {
                inventory.setAvailable(
                        inventory.getAvailable() + request.getQuantity());
            } else {

                if (inventory.getAvailable() < request.getQuantity()) {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT, "Insufficient stock");
                }

                inventory.setAvailable(
                        inventory.getAvailable() - request.getQuantity());
            }
        }

        inventoryRepository.saveAll(inventories);
    }
}