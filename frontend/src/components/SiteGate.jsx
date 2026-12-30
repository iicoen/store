import React, { useEffect, useState } from "react";
import { Box, Button, Paper, TextField, Typography } from "@mui/material";
import { Link, useLocation } from "react-router-dom";
import { LOCKED_EVENT, checkSiteAccess, saveSiteCode } from "../siteAccess";

// כשהמנהל סגר את האתר, מוצג כאן מסך קוד במקום הדפים. החסימה עצמה נעשית בשרת
const SiteGate = ({ children }) => {
  const location = useLocation();
  const [isLocked, setIsLocked] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const handleLocked = () => setIsLocked(true);
    window.addEventListener(LOCKED_EVENT, handleLocked);
    checkSiteAccess().catch(() => {}); // אם האתר סגור, האירוע יופעל
    return () => window.removeEventListener(LOCKED_EVENT, handleLocked);
  }, []);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    saveSiteCode(code.trim());
    try {
      const status = await checkSiteAccess();
      if (status === 200) setIsLocked(false);
      else setError(status === 429 ? "יותר מדי ניסיונות. נסו שוב בעוד 15 דקות." : "הקוד שגוי");
    } catch {
      setError("אין תשובה מהשרת. נסו שוב בעוד דקה.");
    }
  };

  const isAdminPage =
    /^\/(adminPanel|admin-verify)/i.test(location.pathname) ||
    (location.pathname === "/login" && location.search === "?admin");
  if (!isLocked || isAdminPage) return children;

  return (
    <Box sx={{ minHeight: "80vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
      <Paper component="form" onSubmit={handleSubmit} elevation={3} sx={{ padding: "30px", width: "100%", maxWidth: "360px", textAlign: "center" }}>
        <Typography variant="h5" gutterBottom>האתר פתוח למוזמנים בלבד</Typography>
        <TextField
          label="קוד כניסה"
          fullWidth
          margin="normal"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          error={error !== ""}
          helperText={error}
          inputProps={{ dir: "ltr", autoCapitalize: "none", autoComplete: "off" }}
        />
        <Button type="submit" variant="contained" fullWidth disabled={code.trim() === ""}>כניסה</Button>
        <Button component={Link} to="/login?admin" sx={{ marginTop: "10px" }}>כניסת מנהל</Button>
      </Paper>
    </Box>
  );
};

export default SiteGate;
