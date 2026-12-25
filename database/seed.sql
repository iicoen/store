-- Optional demo data. Safe to run more than once.
-- No customers, users, passwords, or orders are inserted.

-- Keeps Hebrew readable when importing from a Windows terminal.
SET NAMES utf8mb4;

INSERT INTO categories (category_name) VALUES
  ('מוצרי חשמל'),
  ('לבית'),
  ('ספורט')
ON DUPLICATE KEY UPDATE category_name = VALUES(category_name);

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'אוזניות אלחוטיות', category_id, 'אוזניות דוגמה להדגמת החנות', 199.00, 25, 10
FROM categories WHERE category_name = 'מוצרי חשמל'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'אוזניות אלחוטיות');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'מנורת שולחן', category_id, 'מנורת דוגמה להדגמת החנות', 129.00, 30, 10
FROM categories WHERE category_name = 'לבית'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'מנורת שולחן');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'בקבוק ספורט', category_id, 'בקבוק דוגמה להדגמת החנות', 49.00, 50, 10
FROM categories WHERE category_name = 'ספורט'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'בקבוק ספורט');
