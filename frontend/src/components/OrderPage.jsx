import React, { useEffect, useState } from "react";
import "../css/OrderPage.css";
import apiUrl from "../config.js";

import { useNavigate } from "react-router-dom";
import useTokenExpirationWatcher from "../hooks/useTokenExpirationWatcher";

export default function OrderPage() {
  const [paymentMethod, setPaymentMethod] = useState("paypal");
  const [isProcessing, setIsProcessing] = useState(false);
  const [cartItems, setCartItems] = useState([]);
  const [creditCardNumber, setCreditCardNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [cardOwnerId, setCardOwnerId] = useState("");

  const navigate = useNavigate();
  const token = localStorage.getItem("token");
  // קריאה ל-Hook
  useTokenExpirationWatcher();

  useEffect(() => {
    if (!token) {
      navigate("/login");
    }
  });

  // סיכום ההזמנה, כדי שהלקוח יראה מה הוא מזמין לפני האישור
  useEffect(() => {
    if (!token) return;
    fetch(`${apiUrl}/api/cart`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => response.json())
      .then((data) => setCartItems(data.cartItems || []))
      .catch((error) => console.error("Error loading cart:", error));
  }, [token]);

  const total = cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const handleOrder = async () => {
    setIsProcessing(true);

    try {
      // בדיקת פרטי הכרטיס נעשית בשרת, כדי שהכללים יהיו כתובים במקום אחד
      if (paymentMethod === "card") {
        const paymentResponse = await fetch(`${apiUrl}/api/validatePayment`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ creditCardNumber, expiryDate, cardOwnerId }),
        });
        const validationResult = await paymentResponse.json();
        if (!validationResult.success) {
          alert(validationResult.message || "פרטי התשלום אינם תקינים");
          return;
        }
      }

      const response = await fetch(`${apiUrl}/api/checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (result.success) {
        alert(result.message);
        navigate("/online");
      } else {
        alert(result.message || "שגיאה בביצוע ההזמנה");
      }
    } catch (error) {
      console.error("Error processing order:", error);
      alert("שגיאה בביצוע ההזמנה");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="order-page">
      <h2>ביצוע הזמנה</h2>
      {cartItems.length > 0 && (
        <div className="order-summary">
          {cartItems.map((item) => (
            <div key={item.product_id}>
              {item.product_name} - {item.quantity} יח', ₪{(item.price * item.quantity).toFixed(2)}
            </div>
          ))}
          <strong>סה"כ לתשלום: ₪{total.toFixed(2)}</strong>
        </div>
      )}
      <p className="payment-note">
        תשלום הדגמה: לא מתבצע חיוב. אל תזינו פרטי כרטיס אמיתיים.
      </p>
      <div>
        <label>
          <input
            type="radio"
            value="card"
            checked={paymentMethod === "card"}
            onChange={() => setPaymentMethod("card")}
          />
          כרטיס אשראי (הדגמה)
        </label>
        <label>
          <input
            type="radio"
            value="paypal"
            checked={paymentMethod === "paypal"}
            onChange={() => setPaymentMethod("paypal")}
          />
          PayPal (הדגמה)
        </label>
      </div>
      <div>
        {paymentMethod === "card" && (
          <div className="credit-card-form">
            <h3>פרטי כרטיס אשראי</h3>
            <label>
              מספר כרטיס אשראי:
              <input
                type="text"
                maxLength="16"
                placeholder="1234123412341234"
                onChange={(e) => setCreditCardNumber(e.target.value)}
              />
            </label>
            <label>
              תוקף (MM/YY):
              <input
                type="text"
                maxLength="5"
                placeholder="MM/YY"
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </label>
            <label>
              מספר זהות בעל הכרטיס:
              <input
                type="text"
                maxLength="9"
                placeholder="123456789"
                onChange={(e) => setCardOwnerId(e.target.value)}
              />
            </label>
          </div>
        )}
      </div>
      <button onClick={handleOrder} disabled={isProcessing}>
        {isProcessing ? "מעבד..." : "בצע הזמנה"}
      </button>
    </div>
  );
}
