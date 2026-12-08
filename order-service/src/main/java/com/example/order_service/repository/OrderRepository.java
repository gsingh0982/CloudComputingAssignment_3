package com.example.order_service.repository;

import com.example.order_service.model.Order;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface OrderRepository extends JpaRepository<Order, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT o FROM Order o WHERE o.id = :id")
    Optional<Order> findByIdForUpdate(@Param("id") Long id);

    @Modifying
    @Query("UPDATE Order o SET o.status = :nextStatus WHERE o.status = :currentStatus AND o.createdAt <= :cutoff")
    int advanceStatus(@Param("currentStatus") String currentStatus,
                      @Param("nextStatus") String nextStatus,
                      @Param("cutoff") Instant cutoff);
}
