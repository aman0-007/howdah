CREATE TABLE customers (
    id serial PRIMARY KEY,
    name text NOT NULL,
    email varchar(120) NOT NULL UNIQUE,
    city text NOT NULL,
    joined date NOT NULL,
    preferences jsonb
);

CREATE TABLE products (
    id serial PRIMARY KEY,
    name text NOT NULL,
    origin text NOT NULL,
    price numeric(8,2) NOT NULL CHECK (price > 0),
    stock integer NOT NULL DEFAULT 0,
    tags text[]
);

CREATE TABLE orders (
    id bigserial PRIMARY KEY,
    customer_id integer NOT NULL REFERENCES customers,
    status text NOT NULL,
    placed_at timestamptz NOT NULL,
    note text
);

CREATE TABLE order_items (
    order_id bigint REFERENCES orders ON DELETE CASCADE,
    product_id integer REFERENCES products,
    quantity integer NOT NULL,
    unit_price numeric(8,2) NOT NULL,
    PRIMARY KEY (order_id, product_id)
);

INSERT INTO products (name, origin, price, stock, tags) VALUES
    ('Green cardamom', 'Idukki', 420, 85, '{whole,sweet}'),
    ('Tellicherry pepper', 'Kannur', 310, 140, '{whole,hot}'),
    ('Kashmiri saffron', 'Pampore', 690, 12, '{premium}'),
    ('Lakadong turmeric', 'Jaintia Hills', 180, 220, '{ground}'),
    ('Byadgi chilli', 'Haveri', 150, 310, '{whole,hot}'),
    ('Guntur chilli', 'Guntur', 130, 290, '{whole,hot}'),
    ('Ceylon cinnamon', 'Galle', 260, 64, '{whole,sweet}'),
    ('Malabar cloves', 'Wayanad', 340, 71, '{whole}'),
    ('Nutmeg', 'Thrissur', 295, 58, '{whole,sweet}'),
    ('Unjha cumin', 'Unjha', 120, 400, '{whole}'),
    ('Coriander seed', 'Kota', 80, 510, '{whole}'),
    ('Star anise', 'Arunachal', 275, 0, NULL);

INSERT INTO customers (name, email, city, joined, preferences)
SELECT f || ' ' || l, lower(f || '.' || l) || '@example.com',
       (ARRAY['Mumbai','Pune','Bengaluru','Delhi','Kochi','Chennai','Jaipur','Kolkata'])[1 + (n * 5) % 8],
       date '2025-01-01' + (n * 37) % 700,
       CASE WHEN n % 4 = 0 THEN NULL ELSE jsonb_build_object('newsletter', n % 3 = 0, 'heat', (ARRAY['mild','medium','hot'])[1 + n % 3]) END
FROM (SELECT f, l, (row_number() OVER (ORDER BY fo * 7 % 12, lo))::int AS n
      FROM unnest(ARRAY['Asha','Rohan','Meera','Kabir','Leela','Arjun','Nisha','Dev','Tara','Vikram','Isha','Farhan']) WITH ORDINALITY a(f, fo),
           unnest(ARRAY['Rao','Patil','Menon','Shah','Iyer','Khan','Das','Gill','Bose','Nair']) WITH ORDINALITY b(l, lo)) people;

INSERT INTO orders (customer_id, status, placed_at, note)
SELECT 1 + (n * 47) % 120,
       (ARRAY['delivered','delivered','delivered','shipped','packing','cancelled'])[1 + (n * 7) % 6],
       timestamptz '2026-01-02 09:15+05:30' + n * interval '6 hours 47 minutes',
       CASE WHEN n % 9 = 0 THEN 'Gift wrap, please' END
FROM generate_series(1, 1200) n;

INSERT INTO order_items
SELECT o.id, p.id, 1 + (hashint8(o.id * 31 + p.id) & 65535) % 4, p.price
FROM orders o JOIN products p ON p.id = 1 + o.id % 12 OR (hashint8(o.id * 100 + p.id) & 65535) % (4 + p.id % 5) = 0;

CREATE SCHEMA reports;
CREATE VIEW reports.monthly_sales AS
SELECT date_trunc('month', o.placed_at)::date AS month,
       count(DISTINCT o.id) AS orders,
       sum(i.quantity * i.unit_price) AS revenue
FROM public.orders o JOIN public.order_items i ON i.order_id = o.id
WHERE o.status <> 'cancelled'
GROUP BY 1 ORDER BY 1;

CREATE VIEW reports.low_stock AS SELECT name, stock FROM public.products WHERE stock < 60 ORDER BY stock;
