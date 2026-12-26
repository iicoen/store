import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

// מחזיר כמה זמן נשאר לטוקן (באלפיות שנייה), או 0 אם הוא חסר, פגום או פג
const getTimeUntilExpiration = (token) => {
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64));
    return Math.max(0, payload.exp * 1000 - Date.now()) || 0;
  } catch {
    return 0;
  }
};

const useTokenExpirationWatcher = () => {
  const token = localStorage.getItem("token");
  const navigate = useNavigate();

  useEffect(() => {
    const timeUntilExpiration = getTimeUntilExpiration(token);
    if (timeUntilExpiration === 0) {
      navigate("/login");
      return;
    }
    const timeoutId = setTimeout(() => navigate("/login"), timeUntilExpiration);
    return () => clearTimeout(timeoutId);
  }, [token, navigate]);

  return null;
};

export default useTokenExpirationWatcher;
