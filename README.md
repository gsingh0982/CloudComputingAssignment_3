# Tech Supply: The Store Behind a Gateway

PROG3350 Assignment Four. A store made of small Spring Boot services. The browser talks only to the API gateway. The services find each other through Eureka and call each other with OpenFeign.

## Before you start

- Install **Docker Desktop** and make sure it is running. Nothing else is needed (no Java, Maven or Node).
- Make sure these ports are free on your computer: **3000, 8080, 8761, 5433**.

## How to run it

**Step 1.** Unzip the project and open the folder in IntelliJ IDEA (or any terminal).

**Step 2.** Open a terminal in the project folder (the folder that contains `docker-compose.yml`).

**Step 3.** Run this one command:

```
docker compose up --build
```

**Step 4.** Wait about **90 seconds**. The first run takes longer because Docker builds every service. The services need a little time to register with Eureka.

**Step 5.** Open the Eureka dashboard at http://localhost:8761 and check that these are listed:
`API-GATEWAY`, `PRODUCT-SERVICE`, `INVENTORY-SERVICE`, `CART-SERVICE`, `ORDER-SERVICE`.

**Step 6.** Open the store at http://localhost:3000.

**Step 7.** (Optional) Check that every container is healthy. Open a second terminal and run:

```
docker compose ps
```

Every container should say `healthy`.

## How to test it

**Step 1.** In the store, add two different products to the cart and click **Checkout**.

**Step 2.** Click **My Orders**. Both orders show **Confirmed** with a countdown. The stock has gone down.

**Step 3.** Click **Cancel order** on one of them within one minute. It becomes **Cancelled** and that product's stock goes back up.

**Step 4.** Leave the other order alone. After about 1 minute it shows **In transit** and the Cancel button disappears.

**Step 5.** After about 2 minutes it shows **Delivered**.

**Step 6.** Try to cancel an order after its first minute through the gateway. It is refused with a 409 and a clear message:

```
curl -X POST http://localhost:8080/api/orders/1/cancel
```

**Step 7.** Press F12 in the browser and open the Network tab. Every request goes to `localhost:8080`.

## Ports that are published

| Port | What it is |
| --- | --- |
| 3000 | Frontend (the store) |
| 8080 | API gateway (the only door to the services) |
| 8761 | Eureka dashboard |
| 5433 | PostgreSQL (for your own tools only; inside Docker the services use `postgres:5432`) |

The product, inventory, cart and order services publish **no ports**. They can only be reached through the gateway.

## How to stop it

**Step 1.** Press `Ctrl + C` in the terminal that is running Docker Compose, or open a new terminal in the project folder.

**Step 2.** Run:

```
docker compose down
```

## How to reset the databases

The database is created and filled from the `db/init` folder only the first time. To start again with fresh data:

**Step 1.** Run:

```
docker compose down -v
```

**Step 2.** Run:

```
docker compose up --build
```

## What is inside

| Folder | What it does | Port inside Docker |
| --- | --- | --- |
| `frontend` | The React store, including the My Orders page | 80 |
| `api-gateway` | Routes `/api/products`, `/api/inventory`, `/api/carts` and `/api/orders` to the services by name. CORS is set here, once | 8080 |
| `discovery-server` | Eureka registry | 8761 |
| `product-service` | The catalog | 8080 |
| `inventory-service` | Stock levels, including reserve and release | 8082 |
| `cart-service` | The cart, calls order-service with OpenFeign | 8083 |
| `order-service` | Orders and their lifecycle, calls product-service and inventory-service with OpenFeign | 8081 |
| `db/init` | Creates and seeds the database (the `orders` table has `created_at`) | |

## Who owned which part

| Part | Owner |
| --- | --- |
| Gateway, Eureka server, product-service, Docker Compose | gsingh0982 (Gurkirat) |
| Order lifecycle (cancel, in transit, delivered), order-service OpenFeign | Favour Adesiyan |
| Inventory-service, including the release endpoint | David Jaiyeola (DavidJay109) |
| Cart-service OpenFeign migration | mamir203626 |
| Frontend: calls only the gateway, My Orders page, new design | gsingh0982 (Gurkirat) |

## If something goes wrong

- **A port is already in use:** stop whatever uses it, or run `docker compose down` and try again.
- **The store shows no products right after starting:** wait another 30 seconds and refresh. The services are still registering.
- **The data looks old or wrong:** reset the databases (see above).
- **See what a service is saying:** run `docker compose logs product-service` (use any service name).
