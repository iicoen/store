import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  Button,
  TextField,
  Typography,
  Box,
} from "@mui/material";
import { useNavigate } from "react-router-dom";
import "../css/Online.css";
import apiUrl from "../config.js";
import MessagePopup from "./MessagePopup";
import useTokenExpirationWatcher from "../hooks/useTokenExpirationWatcher";

const Online = () => {
  const [cart, setCart] = useState([]);
  const [products, setProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null); // null = כל המוצרים
  const [loadError, setLoadError] = useState("");
  const [quantities, setQuantities] = useState({});
  const navigate = useNavigate();
  const [userName, setUserName] = useState(null);
  const [message, setMessage] = useState("");
  const token = localStorage.getItem("token");
  const [categories, setCategories] = useState([]);
  // state לניהול מצב טעינה
  const [isLoading, setIsLoading] = useState(false);


  const [searchTerm, setSearchTerm] = useState(""); // ניהול מונח החיפוש
  // קריאה ל-Hook
  useTokenExpirationWatcher(); 

  // החיפוש והקטגוריה פועלים יחד על רשימת המוצרים המלאה
  const visibleProducts = products.filter(
    (product) =>
      (selectedCategory === null || product.category_id === selectedCategory) &&
      product.product_name.toLowerCase().includes(searchTerm.trim().toLowerCase())
  );

  useEffect(() => {
    if (!token) {
      navigate("/login");
    } else {
      fetch(`${apiUrl}/verify-token`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.valid) {
            setUserName(data.userName);
            fetchCart(); // טוען את העגלה מהשרת
          } else {

            navigate("/login");
          }
        })
        .catch(() => navigate("/login"));
    }
  }, [navigate]);

  useEffect(() => {
    const fetchProducts = async () => {
      setIsLoading(true); // התחלת טעינה
      try {
        const response = await fetch(`${apiUrl}/api/products`);
        if (!response.ok) throw response;
        setProducts(await response.json());
      } catch (err) {
        console.error("Error loading products:", err);
        setLoadError("שגיאה בטעינת המוצרים. רענן את הדף ונסה שוב.");
      } finally {
        setIsLoading(false); // סיום טעינה
      }
    };

    const fetchcategories = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/categories`);
        if (!response.ok) throw response;
        setCategories(await response.json());
      } catch (err) {
        console.error("Error loading categories:", err);
      }
    };

    fetchProducts();
    fetchcategories();
  }, []);

  // פונקציה לטעינת נתוני העגלה מהשרת
  const fetchCart = async () => {
    try {
      const response = await fetch(`${apiUrl}/api/cart`, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (Array.isArray(data.cartItems)) {
        setCart(data.cartItems);
      }
    } catch (err) {
      console.error("Error loading cart:", err);
    }
  };

  const handleQuantityChange = async (e, productId) => {
    const quantity = Math.max(1, parseInt(e.target.value, 10) || 1);
    setQuantities((prev) => ({ ...prev, [productId]: quantity }));
  };
  const handleQuantityChange2 = (productId, newQuantity) => {
    setCart((prevCart) =>
      prevCart.map((item) =>
        item.product_id === productId
          ? { ...item, quantity: newQuantity }
          : item
      )
    );
  };

  const addToCart = async (product) => {
    const quantity = quantities[product.product_id] || 1; 
    try {
      const res = await fetch(`${apiUrl}/updateCart`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          product_id: product.product_id,
          quantity: quantity,
        }),
      });

      if (!res.ok) throw res;
    } catch (err) {
      await handleResponseError(err);
    }

    fetchCart(); // טוען מחדש את העגלה לאחר עדכון
  };

  const errorMessages = {
    OUT_OF_STOCK: "המוצר כבר לא קיים במלאי",
    INVALID_QUANTITY: "הכמות חייבת להיות מספר שלם וחיובי.",
  };

  const showMessage = (text) => {
    setMessage(text);
    setTimeout(() => setMessage(""), 3000);
  };

  const handleResponseError = async (err) => {
    let code;
    let available;
    if (err instanceof Response) {
      ({ code, available } = await err.json().catch(() => ({})));
    } else {
      console.error("Unexpected error:", err);
    }
    if (code === "INSUFFICIENT_STOCK") {
      showMessage(available > 0 ? `במלאי יש ${available} יחידות בלבד.` : "המוצר אזל מהמלאי.");
      return;
    }
    showMessage(errorMessages[code] || "שגיאה בלתי צפויה.");
  };

  // פונקציה לעדכון כמות מוצר בעגלה
  const updateCartItem = async (productId, newQuantity) => {
    try {
      const res = await fetch(`${apiUrl}/api/updateCartItem`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          product_id: productId,
          quantity: Number(newQuantity),
        }),
      });
      if (!res.ok) throw res;
    } catch (err) {
      await handleResponseError(err);
    }
    fetchCart();
  };

  const clearCart = async () => {
    try {
      const res = await fetch(`${apiUrl}/api/clearCart`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw res;
      setCart([]); // מרוקן את הסל מקומית
    } catch (err) {
      console.error("Error clearing cart:", err);
      showMessage("שגיאה בעת מחיקת הסל.");
    }
  };

  // פונקציה למחיקת מוצר מהעגלה
  const removeCartItem = async (productId) => {
    try {
      const res = await fetch(`${apiUrl}/api/removeCartItem?productId=${productId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw res;
    } catch (err) {
      await handleResponseError(err);
    }
    fetchCart();
  };

  const calculateTotal = () => {
    return cart
      .reduce((total, item) => total + item.price * item.quantity, 0)
      .toFixed(2);
  };

  // פונקציה לביצוע הזמנה
  const handleOrderSubmit = () => {
    navigate("/orderPage");
  };
  return (
    <div className="shopping-page">
      <div className="header">
      <Typography variant="h4" className="page-title">
        ברוכים הבאים לחנות שלנו!
      </Typography>
      <div>
        <h4>ברוך הבא {userName}</h4>
      </div>
      <Button
        variant="contained"
        color="secondary"
        onClick={() => {
          localStorage.removeItem("token");
          navigate("/login");
        }}
      >
        יציאה
      </Button>
      </div>

      <div className="shopping-page-container">
      <div className="main-content">
      <div className="categories-list">
  <Button
    variant="outlined"
    color="primary"
    onClick={() => setSelectedCategory(null)}
  >
    כל המוצרים
  </Button>
  {categories.map((category) => (
    <Button
      key={category.category_id}
      variant="outlined"
      color="secondary"
      onClick={() => setSelectedCategory(category.category_id)}
    >
      {category.category_name}
    </Button>
  ))}
</div>

<div className="search-container">
  <TextField
    label="חיפוש מוצרים"
    variant="outlined"
    value={searchTerm}
    onChange={(e) => setSearchTerm(e.target.value)}
    className="search-input"
  />
  {searchTerm && (
    <Button
      variant="text"
      color="secondary"
      onClick={() => setSearchTerm("")}
      className="clear-search-button"
    >
      X
    </Button>
  )}
</div>

      <div className="products-list">
      {loadError && <p>{loadError}</p>}
      {!isLoading && !loadError && visibleProducts.length === 0 && <p>לא נמצאו מוצרים.</p>}
      {isLoading ? (
            <p>טוען נתונים...</p> // חיווי למשתמש
        ) : (
     
        visibleProducts.map((product) => (
          <motion.div
            className="product-card"
            key={product.product_id}
            whileHover={{ scale: 1.05 }}
            transition={{ type: "spring", stiffness: 300 }}
          >
            {product.image_url && (
              <img className="product-image" src={product.image_url} alt={product.product_name} loading="lazy" />
            )}
            <Typography variant="h6">{product.product_name}</Typography>
            <Typography variant="body2">{product.description}</Typography>
            <Typography variant="body1">₪{product.price}</Typography>
            <TextField
              type="number"
              defaultValue={1}
              className="quantity-input"
              label="כמות"
              onChange={(e) => {
                handleQuantityChange(e, product.product_id);
              }}
              inputProps={{
                min: 1, // הגדרת מינימום
              }}
            />
            <Button
              variant="contained"
              color="primary"
              disabled={product.quantity_in_stock < 1}
              onClick={() => {
                addToCart(product);
              }}
            >
              {product.quantity_in_stock < 1 ? "אזל מהמלאי" : "הוסף לסל"}
            </Button>
          </motion.div>
        ))
       
      )}
      </div>

      <div className="shopping-page">
        <MessagePopup message={message} />
        {/* שאר התוכן */}
      </div>
      </div>
      
      <Box className="cart-section">

      <Button
        variant="outlined"
        color="primary"
        onClick={() => navigate("/previousInvoices")}
        className="view-orders-button"
      >
        הזמנות קודמות
      </Button>

        <Typography variant="h5">סל הקניות</Typography>
        <Button
        className="buttonDeleteCart"
  variant="outlined"
  color="secondary"
  onClick={clearCart}
>
  מחק את כל הסל
</Button>

        {cart.map((item) => (
          <div key={item.product_id}>
            <Typography>
              {item.product_name} - ({item.quantity} יחי') ₪
              {(item.price * item.quantity).toFixed(2)}
            </Typography>
            <TextField
              type="number"
              value={item.quantity}
              label="עדכן כמות"
              // onChange={(e) => updateCartItem(item.product_id, e.target.value)}
              onChange={(e) =>
                handleQuantityChange2(item.product_id, e.target.value)
              }
              inputProps={{
                min: 1, // הגדרת מינימום
              }}
              onBlur={(e) => updateCartItem(item.product_id, e.target.value)}
            />
            <Button
              variant="outlined"
              color="secondary"
              onClick={() => removeCartItem(item.product_id)}
          
            >
              מחק
            </Button>
          </div>
        ))}
        <Typography variant="h6">סה"כ: ₪{calculateTotal()}</Typography>
        <Button
          variant="contained"
          color="secondary"
          onClick={handleOrderSubmit}
          disabled={cart.length === 0}
        >
          בצע הזמנה
        </Button>
      </Box>

      </div>

    </div>
  );
};

export default Online;
