import React, { useEffect, useState } from "react";
import { Box, Button, FormControlLabel, Switch, TextField, Typography } from "@mui/material";
import axios from "axios";
import apiUrl from "../config.js";
import { saveSiteCode } from "../siteAccess";
import { updateDemoBanner } from "./DemoBanner";

const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem("adminToken")}` } });

const SiteSettings = () => {
  const [settings, setSettings] = useState(null);
  const [code, setCode] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    axios
      .get(`${apiUrl}/api/admin/settings`, authHeaders())
      .then(({ data }) => {
        setSettings(data);
        setCode(data.siteCode);
      })
      .catch(() => setMessage("שגיאה בטעינת ההגדרות"));
  }, []);

  const save = async (changes, successMessage) => {
    setIsSaving(true);
    setMessage("");
    try {
      const { data } = await axios.put(`${apiUrl}/api/admin/settings`, changes, authHeaders());
      setSettings(data);
      setCode(data.siteCode);
      saveSiteCode(data.siteCode);
      updateDemoBanner(data.demoBanner);
      setMessage(successMessage);
    } catch (error) {
      setMessage(error.response?.data?.message || "ההגדרה לא נשמרה");
    } finally {
      setIsSaving(false);
    }
  };

  const isDisabled = settings === null || isSaving;

  return (
    <div>
      <h2>הגדרות אתר</h2>
      <FormControlLabel
        control={
          <Switch
            checked={settings?.demoBanner === true}
            disabled={isDisabled}
            onChange={(e) => save({ demoBanner: e.target.checked }, e.target.checked ? "השורה מוצגת באתר" : "השורה הוסתרה מהאתר")}
          />
        }
        label='הצגת השורה "אתר הדגמה" בראש האתר'
      />
      <Typography variant="body2" color="text.secondary">
        השורה מבהירה למבקרים שלא נמכרים מוצרים ושאין להזין פרטים אמיתיים. מומלץ להשאיר אותה כשהאתר פתוח לציבור.
      </Typography>

      <FormControlLabel
        sx={{ marginTop: "20px" }}
        control={
          <Switch
            checked={settings?.siteLocked === true}
            disabled={isDisabled}
            onChange={(e) =>
              save({ siteLocked: e.target.checked, siteCode: code.trim() }, e.target.checked ? "האתר סגור. נכנסים אליו עם הקוד" : "האתר פתוח לכולם")
            }
          />
        }
        label="אתר סגור: כניסה עם קוד בלבד"
      />
      <Typography variant="body2" color="text.secondary">
        את הקוד נותנים למוזמנים. הוא לא נותן גישה לניהול, ומנהל לא צריך אותו. שינוי הקוד חוסם את מי שנכנס עם הקוד הקודם.
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", marginTop: "10px" }}>
        <TextField
          label="קוד כניסה למבקרים"
          size="small"
          value={code}
          disabled={isDisabled}
          onChange={(e) => setCode(e.target.value)}
          inputProps={{ dir: "ltr", autoComplete: "off" }}
        />
        <Button
          variant="contained"
          disabled={isDisabled || code.trim() === settings?.siteCode}
          onClick={() => save({ siteCode: code.trim() }, "הקוד נשמר")}
        >
          שמירת הקוד
        </Button>
      </Box>
      <Typography role="status" sx={{ marginTop: "10px" }}>{message}</Typography>
    </div>
  );
};

export default SiteSettings;
