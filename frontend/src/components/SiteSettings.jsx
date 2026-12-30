import React, { useEffect, useState } from "react";
import { FormControlLabel, Switch, Typography } from "@mui/material";
import axios from "axios";
import apiUrl from "../config.js";
import { updateDemoBanner } from "./DemoBanner";

const SiteSettings = () => {
  const [demoBanner, setDemoBanner] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    axios
      .get(`${apiUrl}/api/settings`)
      .then((response) => setDemoBanner(response.data.demoBanner))
      .catch(() => setMessage("שגיאה בטעינת ההגדרות"));
  }, []);

  const handleChange = async (event) => {
    const isOn = event.target.checked;
    setIsSaving(true);
    setMessage("");
    try {
      await axios.put(
        `${apiUrl}/api/admin/settings`,
        { demoBanner: isOn },
        { headers: { Authorization: `Bearer ${localStorage.getItem("adminToken")}` } }
      );
      setDemoBanner(isOn);
      updateDemoBanner(isOn);
      setMessage(isOn ? "השורה מוצגת באתר" : "השורה הוסתרה מהאתר");
    } catch (error) {
      setMessage(error.response?.data?.message || "ההגדרה לא נשמרה");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div>
      <h2>הגדרות אתר</h2>
      <FormControlLabel
        control={<Switch checked={demoBanner === true} disabled={demoBanner === null || isSaving} onChange={handleChange} />}
        label='הצגת השורה "אתר הדגמה" בראש האתר'
      />
      <Typography variant="body2" color="text.secondary">
        השורה מבהירה למבקרים שלא נמכרים מוצרים ושאין להזין פרטים אמיתיים. מומלץ להשאיר אותה כשהאתר פתוח לציבור.
      </Typography>
      <Typography role="status" sx={{ marginTop: "10px" }}>{message}</Typography>
    </div>
  );
};

export default SiteSettings;
