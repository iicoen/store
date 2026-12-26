import React, { useState, useEffect } from "react";
import axios from "axios";
import apiUrl from "../config.js";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";

const formatMoney = (value) => `₪${Number(value).toFixed(2)}`;

const ReportTable = ({ title, columns, rows, emptyText }) => (
  <>
    <Typography variant="h6" sx={{ marginTop: "25px" }}>
      {title}
    </Typography>
    {rows.length === 0 ? (
      <Typography>{emptyText}</Typography>
    ) : (
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              {columns.map((column) => (
                <TableCell key={column} align="right" sx={{ fontWeight: "bold" }}>
                  {column}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.key}>
                {row.cells.map((cell, index) => (
                  <TableCell key={columns[index]} align="right">
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    )}
  </>
);

const Reports = () => {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const fetchReport = async () => {
      try {
        const response = await axios.get(`${apiUrl}/api/admin/reports`, {
          headers: { Authorization: `Bearer ${localStorage.getItem("adminToken")}` },
        });
        setReport(response.data);
      } catch (err) {
        setError(err.response?.data?.message || "שגיאה בטעינת הדוחות");
      }
    };
    fetchReport();
  }, []);

  if (error) return <Typography color="error">{error}</Typography>;
  if (!report) return <Typography>טוען נתונים...</Typography>;

  const { summary, topProducts, lowStock } = report;

  return (
    <div style={{ padding: "10px", fontSize: "0.9rem" }}>
      <Typography variant="h5" gutterBottom>
        דוחות
      </Typography>
      <Typography>הזמנות פעילות: {summary.orders_count}</Typography>
      <Typography>סכום הזמנות ששולמו: {formatMoney(summary.paid_total)}</Typography>
      <Typography>סכום הזמנות שממתינות לתשלום: {formatMoney(summary.pending_total)}</Typography>
      <Typography>הזמנות שבוטלו: {summary.canceled_count}</Typography>

      <ReportTable
        title="המוצרים הנמכרים ביותר"
        columns={["מוצר", "יחידות", "סכום"]}
        rows={topProducts.map((p) => ({
          key: p.product_id,
          cells: [p.product_name, p.units_sold, formatMoney(p.sales_total)],
        }))}
        emptyText="עדיין אין מכירות."
      />
      <ReportTable
        title="מוצרים מתחת לכמות המומלצת"
        columns={["מוצר", "במלאי", "כמות מומלצת"]}
        rows={lowStock.map((p) => ({
          key: p.product_id,
          cells: [p.product_name, p.quantity_in_stock, p.recommended_quantity],
        }))}
        emptyText="כל המוצרים במלאי מספיק."
      />
    </div>
  );
};

export default Reports;
