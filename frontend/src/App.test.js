import { render, screen } from '@testing-library/react';
import App from './App';

test('דף הבית מציג כותרת וכפתור התחלת קנייה', () => {
  render(<App />);
  expect(screen.getByText('ברוכים הבאים לחווית קניות חדשה')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'התחילו לקנות עכשיו' })).toBeInTheDocument();
});

test('השורה "אתר הדגמה" מוצגת כברירת מחדל, ומוסתרת אחרי שהמנהל כיבה אותה', () => {
  const { unmount } = render(<App />);
  expect(screen.getByRole('note')).toHaveTextContent('לא מתבצע חיוב');
  unmount();
  localStorage.setItem('demoBanner', 'off');
  render(<App />);
  expect(screen.queryByRole('note')).toBeNull();
  localStorage.removeItem('demoBanner');
});
