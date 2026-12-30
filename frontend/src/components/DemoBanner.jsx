import React, { useEffect, useState } from "react";
import { Box } from "@mui/material";
import apiUrl from "../config.js";

const STORAGE_KEY = "demoBanner";
const CHANGE_EVENT = "demo-banner-change";

// מעדכן את השורה מיד אחרי שהמנהל שינה את ההגדרה
export const updateDemoBanner = (isOn) => {
  localStorage.setItem(STORAGE_KEY, isOn ? "on" : "off");
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: isOn }));
};

const DemoBanner = () => {
  // הערך האחרון נשמר בדפדפן, כדי שהשורה לא תהבהב עד שהשרת עונה
  const [isOn, setIsOn] = useState(() => localStorage.getItem(STORAGE_KEY) !== "off");

  useEffect(() => {
    const handleChange = (event) => setIsOn(event.detail);
    window.addEventListener(CHANGE_EVENT, handleChange);

    const load = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/settings`);
        const data = await response.json();
        if (typeof data.demoBanner === "boolean") updateDemoBanner(data.demoBanner);
      } catch {
        // אין תשובה מהשרת: נשארים עם הערך הקיים
      }
    };
    load();

    return () => window.removeEventListener(CHANGE_EVENT, handleChange);
  }, []);

  if (!isOn) return null;

  return (
    <Box
      role="note"
      sx={{ backgroundColor: "#fff3cd", color: "#664d03", textAlign: "center", padding: "8px 16px", fontSize: "14px" }}
    >
      <strong>אתר הדגמה לפרויקט לימודים.</strong> לא נמכרים מוצרים ולא מתבצע חיוב. אין להזין פרטים אמיתיים.
    </Box>
  );
};

export default DemoBanner;
