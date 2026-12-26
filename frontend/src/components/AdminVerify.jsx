import React, { useState } from "react";
import axios from "axios";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Button, Typography } from "@mui/material";
import apiUrl from "../config.js";

// הדף שנפתח מהקישור במייל. הכניסה בלחיצה, כדי שתוכנה שסורקת קישורים לא תנצל אותו
const AdminVerify = () => {
  const { code } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const confirmLogin = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await axios.post(`${apiUrl}/api/admin/verify-link`, { code });
      localStorage.setItem("adminToken", response.data.token);
      localStorage.setItem("adminDevice", response.data.deviceToken);
      navigate("/adminPanel", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "שגיאה באישור הכניסה. נסה שוב.");
      setIsLoading(false);
    }
  };

  return (
    <Box sx={{ textAlign: "center", padding: "40px 20px" }}>
      <Typography variant="h5" gutterBottom>
        אישור כניסת מנהל
      </Typography>
      <Typography sx={{ marginBottom: "20px" }}>
        אחרי האישור, הדפדפן הזה יזוהה למשך 30 יום ותספיק בו הסיסמה.
      </Typography>
      <Button variant="contained" onClick={confirmLogin} disabled={isLoading}>
        כניסה לממשק הניהול
      </Button>
      {error && (
        <Typography color="error" sx={{ marginTop: "20px" }}>
          {error}
        </Typography>
      )}
    </Box>
  );
};

export default AdminVerify;
