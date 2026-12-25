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

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'קומקום חשמלי', category_id, 'נפח 1.7 ליטר, כיבוי אוטומטי', 149.00, 8, 10
FROM categories WHERE category_name = 'מוצרי חשמל'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'קומקום חשמלי');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'מטען מהיר', category_id, 'שתי יציאות USB-C', 79.00, 40, 10
FROM categories WHERE category_name = 'מוצרי חשמל'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'מטען מהיר');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'רמקול נייד', category_id, 'עד 12 שעות ניגון', 179.00, 15, 10
FROM categories WHERE category_name = 'מוצרי חשמל'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'רמקול נייד');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'סט מגבות', category_id, 'ארבע מגבות כותנה', 89.00, 35, 10
FROM categories WHERE category_name = 'לבית'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'סט מגבות');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'שעון קיר', category_id, 'מנגנון שקט, קוטר 30 ס״מ', 69.00, 6, 10
FROM categories WHERE category_name = 'לבית'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'שעון קיר');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'מזרן יוגה', category_id, 'עובי 8 מ״מ', 99.00, 18, 10
FROM categories WHERE category_name = 'ספורט'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'מזרן יוגה');

INSERT INTO products (product_name, category_id, description, price, quantity_in_stock, recommended_quantity)
SELECT 'חבל קפיצה', category_id, 'אורך מתכוונן', 35.00, 45, 10
FROM categories WHERE category_name = 'ספורט'
  AND NOT EXISTS (SELECT 1 FROM products WHERE product_name = 'חבל קפיצה');
