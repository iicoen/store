import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import apiUrl from "../config.js";
import {
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Typography,
} from "@mui/material";

const statusLabels = {
  Pending: "ממתינה לתשלום",
  Paid: "שולמה",
  Canceled: "בוטלה",
};

const authHeaders = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("adminToken")}` },
});

const OrderManagement = () => {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [openOrderId, setOpenOrderId] = useState(null);
  const [items, setItems] = useState([]);

  const fetchOrders = useCallback(async () => {
    try {
      const response = await axios.get(`${apiUrl}/api/admin/orders`, authHeaders());
      setOrders(response.data);
      setError("");
    } catch (err) {
      setError(err.response?.data?.message || "שגיאה בטעינת ההזמנות");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  const toggleItems = async (orderId) => {
    if (openOrderId === orderId) {
      setOpenOrderId(null);
      return;
    }
    try {
      const response = await axios.get(`${apiUrl}/api/admin/orders/${orderId}/items`, authHeaders());
      setItems(response.data);
      setOpenOrderId(orderId);
    } catch (err) {
      alert(err.response?.data?.message || "שגיאה בטעינת פריטי ההזמנה");
    }
  };

  const updateStatus = async (orderId, status) => {
    if (status === "Canceled" && !window.confirm("לבטל את ההזמנה? הפריטים יחזרו למלאי ואי אפשר לשחזר את ההזמנה.")) {
      return;
    }
    try {
      await axios.put(`${apiUrl}/api/admin/orders/${orderId}/status`, { status }, authHeaders());
    } catch (err) {
      alert(err.response?.data?.message || "שגיאה בעדכון ההזמנה");
    }
    fetchOrders();
  };

  return (
    <div style={{ padding: "10px", fontSize: "0.9rem" }}>
      <Typography variant="h5" gutterBottom>
        ניהול הזמנות
      </Typography>

      {isLoading && <Typography>טוען נתונים...</Typography>}
      {error && <Typography color="error">{error}</Typography>}
      {!isLoading && !error && orders.length === 0 && <Typography>עדיין אין הזמנות.</Typography>}

      {orders.map((order) => (
        <Card key={order.invoice_id} sx={{ marginTop: "15px" }}>
          <CardContent>
            <Typography variant="h6">
              הזמנה #{order.invoice_id} - ₪{order.total_amount}
            </Typography>
            <Typography>
              לקוח: {order.first_name} {order.last_name}
            </Typography>
            <Typography>טלפון: {order.phone || "לא נמסר"}</Typography>
            <Typography>כתובת למשלוח: {order.shipping_address || order.address || "לא נמסרה"}</Typography>
            <Typography>תאריך: {new Date(order.created_at).toLocaleString("he-IL")}</Typography>
            <Typography>סטטוס: {statusLabels[order.payment_status] || order.payment_status}</Typography>

            {openOrderId === order.invoice_id && (
              <Box sx={{ marginTop: "10px", padding: "10px", backgroundColor: "#f5f5f5", borderRadius: "5px" }}>
                {items.map((item) => (
                  <Typography key={item.item_id}>
                    {item.product_name} - {item.quantity} יחידות, ₪{item.unit_price} ליחידה
                  </Typography>
                ))}
              </Box>
            )}
          </CardContent>
          <CardActions sx={{ gap: "8px", flexWrap: "wrap" }}>
            <Button variant="outlined" onClick={() => toggleItems(order.invoice_id)}>
              {openOrderId === order.invoice_id ? "הסתר פריטים" : "הצג פריטים"}
            </Button>
            {order.payment_status === "Pending" && (
              <Button variant="contained" onClick={() => updateStatus(order.invoice_id, "Paid")}>
                סמן כשולמה
              </Button>
            )}
            {order.payment_status !== "Canceled" && (
              <Button variant="outlined" color="error" onClick={() => updateStatus(order.invoice_id, "Canceled")}>
                בטל הזמנה
              </Button>
            )}
          </CardActions>
        </Card>
      ))}
    </div>
  );
};

export default OrderManagement;
