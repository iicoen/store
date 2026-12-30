import React, { useState, useEffect } from "react";
import ProductManagement from "./ProductManagement";
import CustomerManagement from "./CustomerManagement";
import OrderManagement from "./OrderManagement";
import Reports from "./Reports";
import CategoryManagement from "./CategoryManagement";
import SiteSettings from "./SiteSettings";
import { Box, Button, ButtonGroup, Paper, Typography } from "@mui/material";
import { useNavigate } from "react-router-dom";
import apiUrl from '../config.js';
import axios from "axios";
import { saveSiteCode } from "../siteAccess";

const AdminPanel = () => {
  const [selectedSection, setSelectedSection] = useState("products");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const verifyToken = async () => {
      const token = localStorage.getItem("adminToken");
      if (!token) {
        setIsAuthenticated(false);
        navigate("/login");
        return;
      }
      try {
        await axios.get(`${apiUrl}/api/admin/verify`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        // מנהל נכנס גם לאתר סגור בלי להקליד את קוד המבקרים
        const { data } = await axios.get(`${apiUrl}/api/admin/settings`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        saveSiteCode(data.siteCode);
        setIsAuthenticated(true);
      } catch (error) {
        console.error("Token verification failed:", error.response?.data);
        localStorage.removeItem("adminToken");
        setIsAuthenticated(false);
        navigate("/login");
      }
    };

    const handleStorageChange = (event) => {
      if (event.key === "adminToken" && !event.newValue) {
        setIsAuthenticated(false);
        navigate("/login");
      }
    };

    verifyToken();
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [navigate]);

  const logoutAdmin = async () => {
    const token = localStorage.getItem("adminToken");
    try {
      if (token) {
        await axios.post(
          `${apiUrl}/api/admin/logout`,
          {},
          { headers: { Authorization: `Bearer ${token}` } }
        );
      }
    } catch (error) {
      console.error("Logout failed:", error.response?.data);
    } finally {
      localStorage.removeItem("adminToken"); // מחיקת הטוקן מקומית
      setIsAuthenticated(false);
      navigate("/login");
    }
  };

  const renderSection = () => {
    switch (selectedSection) {
      case "products":
        return <ProductManagement />;
      case "customers":
        return <CustomerManagement />;
      case "orders":
        return <OrderManagement />;
      case "reports":
        return <Reports />;
      case "categories":
        return <CategoryManagement />;
      case "settings":
        return <SiteSettings />;
      default:
        return <ProductManagement />;
    }
  };

  if (!isAuthenticated) {
    return null;
  }

  return (
    <Box
      sx={{
        minHeight: "100vh",
        backgroundColor: "#f5f5f5",
        padding: "20px",
      }}
    >
      {/* כותרת */}
      <Typography
        variant="h4"
        align="center"
        sx={{
          color: "#333",
          fontWeight: "bold",
          marginBottom: "20px",
        }}
      >
        ברוכים הבאים לממשק מנהל
      </Typography>

      {/* כפתור יציאה */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          marginBottom: "20px", // מרווח אחרי הכפתור
        }}
      >
        <Button
          variant="contained"
          sx={{
            backgroundColor: "#ff5722", // כתום מותאם אישית
            color: "#fff", // צבע הטקסט
            "&:hover": {
              backgroundColor: "#e64a19", // צבע בעת ריחוף
            },
            fontWeight: "bold",
            padding: "10px 20px",
            fontSize: "16px",
          }}
          onClick={logoutAdmin}
        >
          יציאה
        </Button>
      </Box>

      {/* תפריט ניווט */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          marginBottom: "20px",
        }}
      >
        <ButtonGroup
          variant="contained"
          aria-label="Admin Panel Navigation"
          sx={{ boxShadow: "0px 2px 4px rgba(0,0,0,0.2)", flexWrap: "wrap", justifyContent: "center" }}
        >
          <Button
            color={selectedSection === "products" ? "primary" : "secondary"}
            onClick={() => setSelectedSection("products")}
          >
            ניהול מוצרים
          </Button>
          <Button
            color={selectedSection === "customers" ? "primary" : "secondary"}
            onClick={() => setSelectedSection("customers")}
          >
            ניהול לקוחות
          </Button>
          <Button
            color={selectedSection === "orders" ? "primary" : "secondary"}
            onClick={() => setSelectedSection("orders")}
          >
            ניהול הזמנות
          </Button>
          <Button
            color={selectedSection === "reports" ? "primary" : "secondary"}
            onClick={() => setSelectedSection("reports")}
          >
            דוחות
          </Button>
          <Button
            color={selectedSection === "categories" ? "primary" : "secondary"}
            onClick={() => setSelectedSection("categories")}
          >
            ניהול קטגוריות
          </Button>
          <Button
            color={selectedSection === "settings" ? "primary" : "secondary"}
            onClick={() => setSelectedSection("settings")}
          >
            הגדרות אתר
          </Button>
        </ButtonGroup>
      </Box>

      {/* תוכן */}
      <Paper
        elevation={3}
        sx={{
          maxWidth: "1200px",
          margin: "0 auto",
          padding: "20px",
          backgroundColor: "#fff",
        }}
      >
        {renderSection()}
      </Paper>
    </Box>
  );
};

export default AdminPanel;
