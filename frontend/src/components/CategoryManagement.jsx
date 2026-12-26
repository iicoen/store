import React, { useState } from 'react';
import axios from 'axios';
import apiUrl from '../config.js';
const CategoryManagement = () => {
    const [categoryName, setCategoryName] = useState('');

    const handleAddCategory = async () => {
        const token = localStorage.getItem('adminToken');
        try {
            await axios.post(`${apiUrl}/api/admin/categories`, { category_name: categoryName }, {
                headers: { Authorization: `Bearer ${token}` },
            });
            alert('קטגוריה נוספה בהצלחה!');
            setCategoryName('');
        } catch (error) {
            console.error('שגיאה בהוספת קטגוריה:', error);
            alert(error.response?.data?.message || 'שגיאה בהוספת קטגוריה.');
        }
    };

    return (
        <div>
            <h2>הוספת קטגוריה חדשה</h2>
            <input
                type="text"
                value={categoryName}
                onChange={(e) => setCategoryName(e.target.value)}
                placeholder="שם קטגוריה"
            />
            <button onClick={handleAddCategory}>הוסף קטגוריה</button>
        </div>
    );
};

export default CategoryManagement;
