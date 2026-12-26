import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import apiUrl from "../config.js";

const getErrorMessage = (error) => {
  const message = error.response?.data?.message;
  if (message === "Invalid or expired token") return "הקישור לא תקין או שפג תוקפו. בקש קישור חדש.";
  // הודעות בעברית מהשרת מוצגות כמו שהן
  return /[א-ת]/.test(message || "") ? message : "שגיאה במהלך איפוס הסיסמה";
};

const ResetPassword = () => {
  const { token } = useParams(); // שליפת הטוקן מהנתיב
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handleResetPassword = async (e) => {
    e.preventDefault();

    if (isSubmitting || isSuccess) {
      return;
    }

    if (password !== confirmPassword) {
      setMessage("הסיסמאות אינן תואמות");
      return;
    }

    setIsSubmitting(true);
    setMessage("");

    try {
      const response = await axios.post(`${apiUrl}/api/reset-password/${token}`, {
        password,
      });

      if (response.data.message === "Password updated successfully") {
        setIsSuccess(true);
        setMessage("הסיסמה עודכנה בהצלחה. מעבירים אותך לדף הכניסה...");
        redirectTimerRef.current = setTimeout(() => {
          navigate("/login", { replace: true });
        }, 3000);
      } else {
        setMessage(response.data.message);
        setIsSubmitting(false);
      }
    } catch (error) {
      setMessage(getErrorMessage(error));
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ textAlign: "center", direction: "rtl" }}>
      <h1>איפוס סיסמה</h1>
      <form onSubmit={handleResetPassword}>
        <input
          type="password"
          placeholder="סיסמה חדשה"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isSubmitting || isSuccess}
          style={{
            padding: "10px",
            fontSize: "16px",
            margin: "10px 0",
            borderRadius: "5px",
            border: "1px solid #ccc",
          }}
        />
        <br />
        <input
          type="password"
          placeholder="אשר סיסמה חדשה"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          disabled={isSubmitting || isSuccess}
          style={{
            padding: "10px",
            fontSize: "16px",
            margin: "10px 0",
            borderRadius: "5px",
            border: "1px solid #ccc",
          }}
        />
        <br />
        <button
          type="submit"
          disabled={isSubmitting || isSuccess}
          style={{
            padding: "10px 20px",
            backgroundColor: "#007bff",
            color: "white",
            border: "none",
            borderRadius: "5px",
            cursor: isSubmitting || isSuccess ? "not-allowed" : "pointer",
            opacity: isSubmitting || isSuccess ? 0.6 : 1,
          }}
        >
          {isSuccess ? "הסיסמה עודכנה" : isSubmitting ? "מאפס סיסמה..." : "אפס סיסמה"}
        </button>
      </form>
      {message && <p style={{ marginTop: "10px", color: isSuccess ? "green" : "red" }}>{message}</p>}
    </div>
  );
};

export default ResetPassword;
